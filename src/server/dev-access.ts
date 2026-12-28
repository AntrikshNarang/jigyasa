// Unified local-development live-AI access gate (until #10 Google OAuth + #12 Postgres quotas land).
// Strictly closed in production builds (`NODE_ENV !== 'development'`) and test runs unless explicitly
// overridden via local dev flags:
//   - JIGYASA_DEV_LIVE=1    (unified flag enabling Mentor + Flow Mentor + Course Planner + Section Tutor + TTS)
//   - JIGYASA_DEV_MENTOR=1  (backward-compatible alias for Mentor / Flow Mentor / Section Tutor)
//   - PLANNER_DEV_LIVE=1    (backward-compatible alias for Course Planner + TTS)
//   - Setting JIGYASA_DEV_LIVE=0 or PLANNER_DEV_LIVE=0 forces strict guest/closed mode even in dev.

import type { AuthSession } from '../learning/contracts/auth.ts'
import {
  createDevEvalPolicy,
  failClosedPolicy,
  type DevEvalPolicy,
  type PaidGatePolicy,
} from './policy/gateway.ts'

export type EnvMap = Record<string, string | undefined>

export function isUnifiedDevLiveEnabled(env: EnvMap = process.env): boolean {
  if (env.NODE_ENV === 'production') return false
  if (env.JIGYASA_DEV_LIVE === '0' || env.PLANNER_DEV_LIVE === '0') return false
  if (env.JIGYASA_DEV_LIVE === '1') return true
  if (env.NODE_ENV === 'development' && (env.PLANNER_DEV_LIVE === '1' || env.JIGYASA_DEV_MENTOR === '1')) {
    return true
  }
  return false
}

export function isMentorDevLiveEnabled(env: EnvMap = process.env): boolean {
  if (env.NODE_ENV === 'production') return false
  if (env.JIGYASA_DEV_LIVE === '0') return false
  return (
    env.JIGYASA_DEV_LIVE === '1' ||
    env.JIGYASA_DEV_MENTOR === '1' ||
    (env.NODE_ENV === 'development' && env.PLANNER_DEV_LIVE === '1')
  )
}

export function devServerSession(env: EnvMap = process.env): AuthSession {
  return isUnifiedDevLiveEnabled(env)
    ? {
        status: 'authenticated',
        userId: 'local-developer',
        displayName: 'Local Dev Learner',
        provider: 'google',
      }
    : { status: 'guest' }
}

const shared = globalThis as { jigyasaUnifiedDevPolicy?: DevEvalPolicy }

/**
 * Shared local dev spending cap across Mentor, Flow Mentor, Course Planner, Section Tutor, and TTS.
 * Always returns `failClosedPolicy` in production builds or when live dev preview is not opted in.
 */
export function resolveUnifiedDevPolicy(env: EnvMap = process.env): PaidGatePolicy {
  if (!isMentorDevLiveEnabled(env)) return failClosedPolicy
  return (shared.jigyasaUnifiedDevPolicy ??= createDevEvalPolicy({
    maxCalls: 60,
    maxInr: 6,
    userId: 'local-developer',
    nodeEnv: 'development',
  }))
}
