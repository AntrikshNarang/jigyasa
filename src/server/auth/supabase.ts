// Server-only Supabase Auth helpers for Next.js 16 App Router (`await cookies()`).
// Always verifies identity cryptographically via `supabase.auth.getUser()`, NEVER trusting
// client-supplied userIds or unverified cookie payloads.

import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { AuthSessionSchema, type AuthSession } from '../../learning/contracts/auth.ts'
import { devServerSession, resolveUnifiedDevPolicy } from '../dev-access.ts'
import { failClosedPolicy, type PaidGatePolicy } from '../policy/gateway.ts'
import {
  createSupabaseBudgetPolicy,
  createTrackedDevPolicy,
  hasServiceRoleKey,
} from '../policy/supabase-budget.ts'
import { getSupabasePublicConfig, type EnvMap } from './config.ts'

export interface MinimalSupabaseUser {
  id: string
  email?: string | null
  user_metadata?: Record<string, unknown> | null
}

/** Pure mapper from a server-verified Supabase user into Jigyasa's strict `AuthSession` contract. */
export function mapSupabaseUserToSession(user: MinimalSupabaseUser | null | undefined): AuthSession {
  if (!user?.id || typeof user.id !== 'string' || !user.id.trim()) {
    return { status: 'guest' }
  }
  const meta = user.user_metadata ?? {}
  const candidateName =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (typeof user.email === 'string' && user.email.includes('@') ? user.email.split('@')[0].trim() : '') ||
    'Learner'

  const rawAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    ''
  const avatarUrl =
    rawAvatar.startsWith('https://') && rawAvatar.length <= 500 ? rawAvatar : undefined

  return AuthSessionSchema.parse({
    status: 'authenticated',
    userId: user.id.trim().slice(0, 64),
    displayName: candidateName.slice(0, 120),
    provider: 'google',
    ...(avatarUrl ? { avatarUrl } : {}),
  })
}

export function hasSupabaseAuthCookie(cookieNames: readonly string[]): boolean {
  return cookieNames.some(name => name.startsWith('sb-') && name.includes('-auth-token'))
}

/**
 * 1-env-var emergency kill switch (#14).
 * Setting `PAID_FEATURES_ENABLED=0` or `false` on Vercel/Netlify immediately puts all paid
 * Sarvam routes into `PAID_DISABLED` guided-only fallback without touching Postgres or redeploying code.
 */
export function isPaidFeaturesDisabled(env: EnvMap = process.env): boolean {
  const raw = env.PAID_FEATURES_ENABLED?.trim().toLowerCase()
  return raw === '0' || raw === 'false' || raw === 'off'
}

export function createPaidDisabledPolicy(session: AuthSession): PaidGatePolicy {
  return {
    async verifySession() {
      return session
    },
    async reserveBudget() {
      return { ok: false, code: 'PAID_DISABLED' }
    },
    async reconcile() {
      // No-op while paid features are disabled.
    },
  }
}

export interface CookieWrite {
  name: string
  value: string
  options?: CookieOptions
}

/**
 * Creates a request-scoped Supabase server client wired to Next.js 16 async `cookies()`.
 * Pass `pendingCookies` inside Route Handlers when returning a `NextResponse.redirect(...)`
 * so PKCE verifier / session cookies are explicitly written onto the redirect response.
 */
export async function createSupabaseServerClient(
  pendingCookies?: CookieWrite[],
  env: EnvMap = process.env,
) {
  const config = getSupabasePublicConfig(env)
  if (!config) return null
  const cookieStore = await cookies()

  return createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        for (const item of cookiesToSet) {
          pendingCookies?.push(item)
          try {
            cookieStore.set(item.name, item.value, item.options)
          } catch {
            // Read-only Server Component render; session refresh runs in src/proxy.ts.
          }
        }
      },
    },
  })
}

/**
 * Verifies the active learner session with Supabase Auth (`getUser()`).
 * Fail-closed and secret-free: returns `{ status: 'guest' }` when Supabase is not configured
 * or when invoked during static prerendering.
 */
export async function getServerAuthSession(env: EnvMap = process.env): Promise<AuthSession> {
  const config = getSupabasePublicConfig(env)
  if (!config) return { status: 'guest' }

  let hadAuthCookie = false
  try {
    const cookieStore = await cookies()
    hadAuthCookie = hasSupabaseAuthCookie(cookieStore.getAll().map(c => c.name))
    // Skip any network call to Supabase when the browser has no auth cookies at all!
    if (!hadAuthCookie) return { status: 'guest' }

    const supabase = await createSupabaseServerClient(undefined, env)
    if (!supabase) return { status: 'guest' }
    const { data, error } = await supabase.auth.getUser()
    if (error || !data?.user) {
      return { status: 'expired', reason: 'session_expired' }
    }
    return mapSupabaseUserToSession(data.user)
  } catch {
    return hadAuthCookie ? { status: 'expired', reason: 'session_expired' } : { status: 'guest' }
  }
}

/**
 * Resolves the effective session for App Router pages:
 * 1) Real server-verified Supabase Google session (always takes precedence!),
 * 2) Local development opt-in (`JIGYASA_DEV_LIVE=1`) only when guest in dev mode.
 */
export async function resolveEffectivePageSession(env: EnvMap = process.env): Promise<AuthSession> {
  const real = await getServerAuthSession(env)
  if (real.status !== 'guest') return real
  return devServerSession(env)
}

const trackedDevPoliciesByUser = (globalThis as {
  jigyasaTrackedDevPolicies?: Map<string, PaidGatePolicy>
})

/**
 * Resolves the paid-route policy for the current request:
 * 1) Real atomic Postgres ledger (`createSupabaseBudgetPolicy`) whenever a server-verified
 *    Supabase user is signed in AND `SUPABASE_SERVICE_ROLE_KEY` is configured (works in both
 *    local Docker Supabase AND hosted production!).
 * 2) In `production` without `SUPABASE_SERVICE_ROLE_KEY`: strictly fail-closed (`failClosedPolicy`).
 * 3) In `development` without `SUPABASE_SERVICE_ROLE_KEY`: tracked per-user daily dev meter
 *    (`createTrackedDevPolicy`: ₹5/day, 3 outlines, 12 sections, 25 mentor turns, 8/min burst)
 *    so `/profile` allowance stays live and accurate locally; falls back to opt-in dev env or fail-closed for guests.
 */
export async function resolveApiRequestPolicy(
  env: EnvMap = process.env,
): Promise<{ policy: PaidGatePolicy; session: AuthSession; hasAuthCookie: boolean }> {
  let hasAuthCookie = false
  try {
    const cookieStore = await cookies()
    hasAuthCookie = hasSupabaseAuthCookie(cookieStore.getAll().map(c => c.name))
  } catch {
    hasAuthCookie = false
  }

  const session = await getServerAuthSession(env)

  if (isPaidFeaturesDisabled(env)) {
    return { policy: createPaidDisabledPolicy(session), session, hasAuthCookie }
  }

  if (env.JIGYASA_DEV_LIVE === '0' || env.PLANNER_DEV_LIVE === '0') {
    return { policy: failClosedPolicy, session, hasAuthCookie }
  }

  // Tier 1: Real atomic Postgres budget ledger (both local Docker Supabase and hosted production!)
  if (session.status === 'authenticated' && hasServiceRoleKey(env)) {
    const pgPolicy = createSupabaseBudgetPolicy(session, env)
    if (pgPolicy) {
      return { policy: pgPolicy, session, hasAuthCookie }
    }
  }

  if (env.NODE_ENV !== 'development') {
    return { policy: failClosedPolicy, session, hasAuthCookie }
  }

  // Tier 2 (local dev only when SUPABASE_SERVICE_ROLE_KEY is unset): tracked in-memory daily meter
  if (session.status === 'authenticated') {
    const map = (trackedDevPoliciesByUser.jigyasaTrackedDevPolicies ??= new Map())
    let userPolicy = map.get(session.userId)
    if (!userPolicy) {
      userPolicy = createTrackedDevPolicy(session)
      map.set(session.userId, userPolicy)
    }
    return { policy: userPolicy, session, hasAuthCookie }
  }
  return { policy: resolveUnifiedDevPolicy(env), session, hasAuthCookie }
}
