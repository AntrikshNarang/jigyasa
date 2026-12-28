import type { AuthSession } from '../../learning/contracts/auth.ts'
import { createDevEvalPolicy, failClosedPolicy, type DevEvalPolicy, type PaidGatePolicy } from '../policy/gateway.ts'

type Env = Record<string, string | undefined>

/**
 * Local development only, until sign-in (#10) and quotas (#12) land. Tests, builds and deployments are always 'closed'.
 * - course-json: the default. Supported topics use free local lessons.
 * - live: PLANNER_DEV_LIVE=1. Real AI with a spending cap.
 * - closed: PLANNER_DEV_LIVE=0. What a guest sees in production.
 */
export function plannerMode(env: Env = process.env): 'course-json' | 'live' | 'closed' {
  if (env.NODE_ENV !== 'development' || env.PLANNER_DEV_LIVE === '0') return 'closed'
  return env.PLANNER_DEV_LIVE === '1' ? 'live' : 'course-json'
}

/** Development cookie that shows signed-in screens. It never opens the paid routes. */
export const DEV_LEARNER_COOKIE = 'jigyasa-dev-learner'

export function plannerSession(hasDevCookie: boolean, env: Env = process.env): AuthSession {
  return plannerMode(env) !== 'closed' || (env.NODE_ENV === 'development' && hasDevCookie)
    ? { status: 'authenticated', userId: 'local-developer', displayName: 'Developer', provider: 'google' }
    : { status: 'guest' }
}

// Kept on globalThis so a hot reload cannot reset the spending cap.
const shared = globalThis as { jigyasaPlannerDevPolicy?: DevEvalPolicy }

export function plannerPolicy(env: Env = process.env): PaidGatePolicy {
  if (plannerMode(env) !== 'live') return failClosedPolicy
  return shared.jigyasaPlannerDevPolicy ??= createDevEvalPolicy({
    maxCalls: 40, maxInr: 5, userId: 'local-developer', nodeEnv: env.NODE_ENV,
  })
}
