// Strictly local-development helper for testing against local Docker Supabase (`127.0.0.1:54321`)
// without needing Google Cloud Console redirect edits (Option A1).
// Returns 404 in production OR whenever Supabase points to any non-localhost URL.

import { NextResponse } from 'next/server'
import {
  getSupabasePublicConfig,
  resolveRequestOrigin,
  safeReturnTo,
} from '../../../server/auth/config.ts'
import {
  createSupabaseServerClient,
  mapSupabaseUserToSession,
  type CookieWrite,
} from '../../../server/auth/supabase.ts'
import { upsertLearnerProfile } from '../../../server/db/profiles.ts'
import { logAuthEvent } from '../../../server/observability/dev-log.ts'

export const runtime = 'nodejs'

const LOCAL_URL_RE = /^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i

export async function GET(request: Request): Promise<Response> {
  const cfg = getSupabasePublicConfig()
  if (process.env.NODE_ENV !== 'development' || !cfg || !LOCAL_URL_RE.test(cfg.url)) {
    return NextResponse.json({ ok: false, code: 'NOT_FOUND' }, { status: 404 })
  }

  const started = Date.now()
  const url = new URL(request.url)
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'), '/profile')
  const rawUser = (url.searchParams.get('user') ?? 'antriksh').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'antriksh'
  const email = `${rawUser}@local.jigyasa.test`
  const password = `LocalTestPass!${rawUser}2026`
  const displayName = rawUser.charAt(0).toUpperCase() + rawUser.slice(1) + ' (Local Test)'

  const pendingCookies: CookieWrite[] = []
  const supabase = await createSupabaseServerClient(pendingCookies)
  if (!supabase) {
    return NextResponse.json({ ok: false, code: 'UNCONFIGURED' }, { status: 503 })
  }

  let authData = await supabase.auth.signInWithPassword({ email, password })
  if (authData.error) {
    const signUpRes = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: displayName } },
    })
    if (signUpRes.error) {
      return NextResponse.json(
        { ok: false, code: 'LOCAL_AUTH_FAILED', message: signUpRes.error.message },
        { status: 500 },
      )
    }
    authData = await supabase.auth.signInWithPassword({ email, password })
  }

  if (authData.error || !authData.data?.user) {
    return NextResponse.json(
      { ok: false, code: 'LOCAL_AUTH_FAILED', message: authData.error?.message ?? 'sign-in failed' },
      { status: 500 },
    )
  }

  const session = mapSupabaseUserToSession(authData.data.user)
  if (session.status === 'authenticated') {
    await upsertLearnerProfile(supabase, session)
  }

  logAuthEvent({
    route: '/auth/dev-local',
    outcome: 'authenticated_local',
    session,
    hasAuthCookie: true,
    returnTo,
    ms: Date.now() - started,
  })

  const origin = resolveRequestOrigin(request)
  const response = NextResponse.redirect(new URL(returnTo, origin), 302)
  response.headers.set('cache-control', 'private, no-store')
  for (const item of pendingCookies) {
    response.cookies.set(item.name, item.value, item.options)
  }
  return response
}
