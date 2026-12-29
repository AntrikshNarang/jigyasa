// #12 Atomic Postgres Budget Ledger Policy (server-only, powered by `SUPABASE_SERVICE_ROLE_KEY`)
// + Local Development Fallback Meter when service role key is not yet configured.
// NEVER import or expose `SUPABASE_SERVICE_ROLE_KEY` in client components!

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type {
  AuthSession,
  PaidGateErrorCode,
  PaidOperation,
} from '../../learning/contracts/auth.ts'
import { getSupabasePublicConfig, type EnvMap } from '../auth/config.ts'
import { currentIstDateString } from '../db/helpers.ts'
import type { SarvamUsage } from '../sarvam/transport.ts'
import { computeSarvamOperationInr } from './cost.ts'
import type { PaidGatePolicy } from './gateway.ts'

let cachedAdminKey = ''
let cachedAdminUrl = ''
let cachedAdminClient: SupabaseClient | null = null

export function hasServiceRoleKey(env: EnvMap = process.env): boolean {
  return Boolean(env.SUPABASE_SERVICE_ROLE_KEY?.trim() && getSupabasePublicConfig(env))
}

export function getSupabaseServiceClient(env: EnvMap = process.env): SupabaseClient | null {
  const pub = getSupabasePublicConfig(env)
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!pub || !serviceKey) return null

  if (cachedAdminClient && cachedAdminUrl === pub.url && cachedAdminKey === serviceKey) {
    return cachedAdminClient
  }
  cachedAdminUrl = pub.url
  cachedAdminKey = serviceKey
  cachedAdminClient = createClient(pub.url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cachedAdminClient
}

const KNOWN_ERROR_CODES = new Set<PaidGateErrorCode>([
  'AUTH_REQUIRED',
  'SESSION_EXPIRED',
  'FORBIDDEN_OWNER',
  'PAID_DISABLED',
  'VOICE_PAUSED_AT_80_CAP',
  'QUOTA_EXCEEDED',
  'RATE_LIMITED',
  'IDEMPOTENCY_CONFLICT',
  'BUDGET_STORE_UNAVAILABLE',
])

/**
 * Atomic Postgres budget policy (#12).
 * Every reservation executes `public.reserve_paid_budget(...)` in a single locked transaction
 * checking global cap (₹250), 80% voice pause, per-user daily cap (₹15 IST), per-operation daily
 * caps, per-user 60s burst limit, and idempotency key deduplication before Sarvam is ever called.
 */
export function createSupabaseBudgetPolicy(
  session: AuthSession,
  env: EnvMap = process.env,
): PaidGatePolicy | null {
  const admin = getSupabaseServiceClient(env)
  if (!admin) return null

  const reservationOps = new Map<string, PaidOperation>()

  return {
    async verifySession() {
      return session
    },
    async reserveBudget(input) {
      try {
        const { data, error } = await admin.rpc('reserve_paid_budget', {
          p_owner_id: input.userId,
          p_operation: input.operation,
          p_idempotency_key: input.idempotencyKey,
          p_estimated_inr: input.estimatedMaxInr,
          p_internal: input.internalStep ?? false,
          p_model:
            input.operation === 'speech_synthesize'
              ? 'bulbul:v4-flash'
              : input.operation === 'speech_transcribe'
                ? 'saaras:v4'
                : input.operation === 'course_translate' || input.operation === 'section_translate'
                  ? 'sarvam-translate:v1'
                  : 'sarvam-105b',
        })
        if (error || !data || typeof data !== 'object') {
          console.error(
            '[jigyasa:budget] reserve_paid_budget failed:',
            error?.code ?? 'no_data',
            error?.message ?? 'unexpected RPC response',
          )
          return { ok: false, code: 'BUDGET_STORE_UNAVAILABLE' }
        }
        const payload = data as { ok?: boolean; reservationId?: string; code?: string }
        if (payload.ok && payload.reservationId) {
          reservationOps.set(payload.reservationId, input.operation)
          return { ok: true, reservationId: payload.reservationId }
        }
        const code =
          payload.code && KNOWN_ERROR_CODES.has(payload.code as PaidGateErrorCode)
            ? (payload.code as PaidGateErrorCode)
            : 'QUOTA_EXCEEDED'
        return { ok: false, code }
      } catch (err) {
        console.error(
          '[jigyasa:budget] reserve_paid_budget threw:',
          err instanceof Error ? err.message : 'unknown error',
        )
        return { ok: false, code: 'BUDGET_STORE_UNAVAILABLE' }
      }
    },
    async reconcile(input) {
      const op = reservationOps.get(input.reservationId) ?? 'mentor_turn'
      reservationOps.delete(input.reservationId)
      const pgStatus = input.status === 'failed' ? 'released' : input.status
      const actualInr =
        pgStatus === 'released'
          ? 0
          : input.usage
            ? computeSarvamOperationInr(op, input.usage)
            : null
      try {
        const { error } = await admin.rpc('settle_paid_budget', {
          p_reservation_id: input.reservationId,
          p_status: pgStatus,
          p_actual_inr: actualInr,
          p_input_tokens: input.usage?.inputTokens ?? 0,
          p_cached_input_tokens: input.usage?.cachedInputTokens ?? 0,
          p_output_tokens: input.usage?.outputTokens ?? 0,
          p_characters: input.usage?.characters ?? 0,
          p_audio_seconds: input.usage?.audioSeconds ?? 0,
        })
        if (error) {
          console.error(
            '[jigyasa:budget] settle_paid_budget failed:',
            error.code ?? 'rpc_error',
            error.message ?? 'unknown error',
          )
        }
      } catch (err) {
        console.error(
          '[jigyasa:budget] settle_paid_budget threw:',
          err instanceof Error ? err.message : 'unknown error',
        )
        // Reservation remains in `reserved` state (conservative fail-safe: never under-counts spend).
      }
    },
  }
}

// ============================================================================
// Local Development In-Memory Meter (ONLY when NODE_ENV === 'development' and
// SUPABASE_SERVICE_ROLE_KEY is unset; keeps /profile Daily Allowance accurate locally!)
// ============================================================================

interface DevMeterBucket {
  spentInr: number
  counts: Record<PaidOperation, number>
  seenKeys: Set<string>
  recentTimestamps: number[]
}

const devMeterGlobal = (globalThis as { jigyasaDevMeter?: Map<string, DevMeterBucket> })

function getDevBucket(userId: string, dayIst: string): DevMeterBucket {
  const map = (devMeterGlobal.jigyasaDevMeter ??= new Map())
  const key = `${userId}:${dayIst}`
  let bucket = map.get(key)
  if (!bucket) {
    bucket = {
      spentInr: 0,
      counts: {
        course_plan: 0,
        section_expand: 0,
        mentor_turn: 0,
        course_translate: 0,
        section_translate: 0,
        speech_synthesize: 0,
        speech_transcribe: 0,
      },
      seenKeys: new Set(),
      recentTimestamps: [],
    }
    map.set(key, bucket)
  }
  return bucket
}

export function getDevMemoryAllowance(
  userId: string,
  dayIst: string = currentIstDateString(),
): { spentInr: number; counts: Record<PaidOperation, number> } | null {
  const bucket = devMeterGlobal.jigyasaDevMeter?.get(`${userId}:${dayIst}`)
  if (!bucket) return null
  return {
    spentInr: Number(bucket.spentInr.toFixed(4)),
    counts: { ...bucket.counts },
  }
}

export function createTrackedDevPolicy(
  session: Extract<AuthSession, { status: 'authenticated' }>,
  limits = { dailyCapInr: 15, maxOutlines: 8, maxSections: 30, maxMentorTurns: 60, maxPerMinute: 8 },
): PaidGatePolicy {
  const inflight = new Map<string, { op: PaidOperation; est: number; dayIst: string; counted: boolean }>()

  return {
    async verifySession() {
      return session
    },
    async reserveBudget(input) {
      const dayIst = currentIstDateString()
      const bucket = getDevBucket(input.userId, dayIst)
      const isSubStep = input.internalStep ?? false
      if (bucket.seenKeys.has(input.idempotencyKey)) {
        return { ok: false, code: 'IDEMPOTENCY_CONFLICT' }
      }
      const now = Date.now()
      bucket.recentTimestamps = bucket.recentTimestamps.filter(ts => ts > now - 60_000)
      if (!isSubStep && bucket.recentTimestamps.length >= limits.maxPerMinute) {
        return { ok: false, code: 'RATE_LIMITED' }
      }
      if (bucket.spentInr + input.estimatedMaxInr > limits.dailyCapInr) {
        return { ok: false, code: 'QUOTA_EXCEEDED' }
      }
      if (
        !isSubStep &&
        ((input.operation === 'course_plan' && bucket.counts.course_plan >= limits.maxOutlines) ||
          (input.operation === 'section_expand' && bucket.counts.section_expand >= limits.maxSections) ||
          (input.operation === 'mentor_turn' && bucket.counts.mentor_turn >= limits.maxMentorTurns))
      ) {
        return { ok: false, code: 'QUOTA_EXCEEDED' }
      }

      bucket.seenKeys.add(input.idempotencyKey)
      if (!isSubStep) {
        bucket.recentTimestamps.push(now)
        bucket.counts[input.operation] += 1
      }
      bucket.spentInr = Number((bucket.spentInr + input.estimatedMaxInr).toFixed(6))
      const reservationId = `dev-${dayIst}-${bucket.seenKeys.size}`
      inflight.set(reservationId, { op: input.operation, est: input.estimatedMaxInr, dayIst, counted: !isSubStep })
      return { ok: true, reservationId }
    },
    async reconcile(input) {
      const entry = inflight.get(input.reservationId)
      if (!entry) return
      inflight.delete(input.reservationId)
      const bucket = getDevBucket(session.userId, entry.dayIst)
      if (input.status === 'failed') {
        bucket.spentInr = Math.max(0, Number((bucket.spentInr - entry.est).toFixed(6)))
        if (entry.counted) bucket.counts[entry.op] = Math.max(0, bucket.counts[entry.op] - 1)
      } else if (input.usage) {
        const actual = computeSarvamOperationInr(entry.op, input.usage)
        bucket.spentInr = Math.max(0, Number((bucket.spentInr - entry.est + actual).toFixed(6)))
      }
    },
  }
}
