// Bounded-memory sliding-window burst rate limiter to prevent click-spam & API floods.
// Complements Postgres-level rolling-60s burst checks in `reserve_paid_budget()` (cross-instance)
// and daily ₹5/user + ₹250 global caps.

import type { AuthSession } from '../../learning/contracts/auth.ts'

export interface RateLimitRule {
  maxRequests: number
  windowMs: number
}

export interface RateLimitResult {
  ok: true
  remaining: number
}

export interface RateLimitBlocked {
  ok: false
  retryAfterSec: number
}

const MAX_BUCKETS = 4096

const store = (globalThis as { jigyasaRateBuckets?: Map<string, number[]> })

export const RATE_LIMIT_TIERS = {
  /** Paid AI routes (in addition to Postgres 8/min rolling burst cap + ₹5/day user cap). */
  paidAi: { maxRequests: 12, windowMs: 60_000 } satisfies RateLimitRule,
  /** Authenticated DB write endpoints (courses, checkpoints, threads, profile). */
  dbWrite: { maxRequests: 60, windowMs: 60_000 } satisfies RateLimitRule,
  /** Public read endpoints (/api/courses/community, /api/leaderboard). */
  publicRead: { maxRequests: 90, windowMs: 60_000 } satisfies RateLimitRule,
} as const

export function extractClientKey(request: Request, session?: AuthSession): string {
  if (session?.status === 'authenticated') {
    return `u:${session.userId}`
  }
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const realIp = request.headers.get('x-real-ip')?.trim()
  const ip = (forwarded || realIp || 'local').slice(0, 64)
  return `ip:${ip}`
}

export function checkSlidingWindowRateLimit(
  bucketKey: string,
  rule: RateLimitRule,
  nowMs: number = Date.now(),
): RateLimitResult | RateLimitBlocked {
  const buckets = (store.jigyasaRateBuckets ??= new Map<string, number[]>())
  const cutoff = nowMs - rule.windowMs
  const existing = buckets.get(bucketKey)
  const fresh = existing ? existing.filter(ts => ts > cutoff) : []

  if (fresh.length >= rule.maxRequests) {
    const oldest = fresh[0] ?? nowMs
    const retryAfterSec = Math.max(1, Math.ceil((oldest + rule.windowMs - nowMs) / 1000))
    buckets.set(bucketKey, fresh)
    return { ok: false, retryAfterSec }
  }

  fresh.push(nowMs)
  buckets.set(bucketKey, fresh)
  if (buckets.size > MAX_BUCKETS) {
    const firstKey = buckets.keys().next().value
    if (firstKey !== undefined) buckets.delete(firstKey)
  }
  return { ok: true, remaining: Math.max(0, rule.maxRequests - fresh.length) }
}

/**
 * Request-level burst guard for API route handlers.
 * Skipped automatically under Vitest unless callers test `checkSlidingWindowRateLimit` directly.
 */
export function enforceApiBurstLimit(
  request: Request,
  scope: string,
  rule: RateLimitRule,
  session?: AuthSession,
): RateLimitResult | RateLimitBlocked {
  if (process.env.VITEST) return { ok: true, remaining: rule.maxRequests }
  const key = `${scope}:${extractClientKey(request, session)}`
  return checkSlidingWindowRateLimit(key, rule)
}

export function rateLimitedResponse(retryAfterSec: number, extra?: Record<string, unknown>): Response {
  return Response.json(
    { ok: false, code: 'RATE_LIMITED', retryAfterSec, ...extra },
    {
      status: 429,
      headers: {
        'cache-control': 'private, no-store',
        'retry-after': String(retryAfterSec),
      },
    },
  )
}
