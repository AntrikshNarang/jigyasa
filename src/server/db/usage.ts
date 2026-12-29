// Daily AI allowance & spend reader backed by `budget_config` + RLS-scoped `usage_ledger`.
// Learners can read ONLY their own rows. Atomic writes land in #12 once SUPABASE_SERVICE_ROLE_KEY is added.

import {
  AllowanceSummarySchema,
  type AllowanceSummary,
  type AuthSession,
  type PaidOperation,
} from '../../learning/contracts/auth.ts'
import { createSupabaseServerClient, isPaidFeaturesDisabled } from '../auth/supabase.ts'
import { getDevMemoryAllowance } from '../policy/supabase-budget.ts'
import { currentIstDateString, isMissingSchemaError, nextMidnightIstIso } from './helpers.ts'

export interface DailyAllowanceDetail {
  summary: AllowanceSummary
  operationCounts: Record<PaidOperation, number>
  operationLimits: {
    course_plan: number
    section_expand: number
    mentor_turn: number
    speech_synthesize_chars: number
    speech_transcribe_seconds: number
  }
  dayIst: string
  dbReady: boolean
  enforcementActive: boolean
  trackingSource: 'postgres' | 'dev_memory'
}

const DEFAULT_DAILY_CAP_INR = 15
const DEFAULT_LIMITS = {
  course_plan: 8,
  section_expand: 30,
  mentor_turn: 60,
  speech_synthesize_chars: 6000,
  speech_transcribe_seconds: 240,
}

function emptyCounts(): Record<PaidOperation, number> {
  return {
    course_plan: 0,
    section_expand: 0,
    mentor_turn: 0,
    course_translate: 0,
    section_translate: 0,
    speech_synthesize: 0,
    speech_transcribe: 0,
  }
}

export async function getUserDailyAllowance(
  session: AuthSession,
  env: Record<string, string | undefined> = process.env,
): Promise<DailyAllowanceDetail> {
  const dayIst = currentIstDateString()
  const resetsAt = nextMidnightIstIso()
  const enforcementActive = Boolean(env.SUPABASE_SERVICE_ROLE_KEY?.trim())
  const envKillSwitchOff = isPaidFeaturesDisabled(env)

  const fallback = (dbReady: boolean): DailyAllowanceDetail => {
    const devMem =
      !enforcementActive && env.NODE_ENV === 'development' && session.status === 'authenticated'
        ? getDevMemoryAllowance(session.userId, dayIst)
        : null
    const spent = devMem?.spentInr ?? 0
    const remaining = Number(Math.max(0, DEFAULT_DAILY_CAP_INR - spent).toFixed(4))
    return {
      summary: AllowanceSummarySchema.parse({
        signedIn: session.status === 'authenticated',
        dailyCapInr: DEFAULT_DAILY_CAP_INR,
        spentInr: spent,
        remainingInr: remaining,
        resetsAt,
        mode: envKillSwitchOff || remaining <= 0 ? 'guided_only' : 'normal',
        guestFreePath: true,
      }),
      operationCounts: devMem?.counts ?? emptyCounts(),
      operationLimits: { ...DEFAULT_LIMITS },
      dayIst,
      dbReady,
      enforcementActive,
      trackingSource: devMem ? 'dev_memory' : 'postgres',
    }
  }

  if (session.status !== 'authenticated') {
    return fallback(false)
  }

  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return fallback(false)

    const [{ data: cfg, error: cfgErr }, { data: rows, error: rowsErr }] = await Promise.all([
      supabase.from('budget_config').select('*').eq('id', 1).maybeSingle(),
      supabase
        .from('usage_ledger')
        .select('idempotency_key, operation, status, reserved_inr, actual_inr')
        .eq('owner_id', session.userId)
        .eq('day_ist', dayIst)
        .in('status', ['reserved', 'settled', 'unknown_timeout']),
    ])

    if (cfgErr || rowsErr) {
      if (isMissingSchemaError(cfgErr) || isMissingSchemaError(rowsErr)) {
        return fallback(false)
      }
      return fallback(false)
    }

    const dailyCapInr = Number(cfg?.daily_user_cap_inr ?? DEFAULT_DAILY_CAP_INR)
    const paidEnabled = cfg?.paid_enabled ?? true
    const counts = emptyCounts()
    let spentInr = 0

    const isInternalSubStep = (key: unknown) =>
      typeof key === 'string' && /-(?:check|rewrite|rewrite-check|repair-\d+|repair-check-\d+)$/.test(key)

    for (const row of rows ?? []) {
      const amount = Number(row.actual_inr ?? row.reserved_inr ?? 0)
      if (Number.isFinite(amount) && amount > 0) spentInr += amount
      const op = row.operation as PaidOperation
      if (op in counts && !isInternalSubStep(row.idempotency_key)) counts[op] += 1
    }

    let trackingSource: 'postgres' | 'dev_memory' = 'postgres'
    if (
      (rows ?? []).length === 0 &&
      !enforcementActive &&
      env.NODE_ENV === 'development'
    ) {
      const devMem = getDevMemoryAllowance(session.userId, dayIst)
      if (devMem) {
        spentInr = devMem.spentInr
        for (const k of Object.keys(counts) as PaidOperation[]) {
          counts[k] = devMem.counts[k] ?? 0
        }
        trackingSource = 'dev_memory'
      }
    }

    spentInr = Number(spentInr.toFixed(4))
    const remainingInr = Number(Math.max(0, dailyCapInr - spentInr).toFixed(4))
    const mode = envKillSwitchOff || !paidEnabled || remainingInr <= 0 ? 'guided_only' : 'normal'

    return {
      summary: AllowanceSummarySchema.parse({
        signedIn: true,
        dailyCapInr,
        spentInr,
        remainingInr,
        resetsAt,
        mode,
        guestFreePath: true,
      }),
      operationCounts: counts,
      operationLimits: {
        course_plan: Number(cfg?.max_outlines_per_day ?? DEFAULT_LIMITS.course_plan),
        section_expand: Number(cfg?.max_sections_per_day ?? DEFAULT_LIMITS.section_expand),
        mentor_turn: Number(cfg?.max_mentor_turns_per_day ?? DEFAULT_LIMITS.mentor_turn),
        speech_synthesize_chars: Number(
          cfg?.max_tts_chars_per_day ?? DEFAULT_LIMITS.speech_synthesize_chars,
        ),
        speech_transcribe_seconds: Number(
          cfg?.max_stt_seconds_per_day ?? DEFAULT_LIMITS.speech_transcribe_seconds,
        ),
      },
      dayIst,
      dbReady: true,
      enforcementActive,
      trackingSource,
    }
  } catch {
    return fallback(false)
  }
}
