import { NextResponse } from 'next/server'
import {
  isSupabaseConfigured,
  resolveRequestOrigin,
  safeReturnTo,
} from '../../../server/auth/config.ts'
import { createSupabaseServerClient, mapSupabaseUserToSession, type CookieWrite } from '../../../server/auth/supabase.ts'
import { upsertLearnerProfile } from '../../../server/db/profiles.ts'
import { logAuthEvent } from '../../../server/observability/dev-log.ts'

export const runtime = 'nodejs'

export async function GET(request: Request): Promise<Response> {
  const started = Date.now()
  const url = new URL(request.url)
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'), '/')
  const origin = resolveRequestOrigin(request)
  const destination = new URL(returnTo, origin)

  // Handle user cancelling Google OAuth cleanly without losing guest progress/drafts
  const oauthError = url.searchParams.get('error')
  if (oauthError) {
    logAuthEvent({ route: '/auth/callback', outcome: oauthError === 'access_denied' ? 'cancelled' : 'oauth_error', returnTo, ms: Date.now() - started })
    destination.searchParams.set('auth', oauthError === 'access_denied' ? 'cancelled' : 'error')
    return NextResponse.redirect(destination, 302)
  }

  const code = url.searchParams.get('code')
  if (!code || !isSupabaseConfigured()) {
    logAuthEvent({ route: '/auth/callback', outcome: 'missing_code', returnTo, ms: Date.now() - started })
    destination.searchParams.set('auth', 'cancelled')
    return NextResponse.redirect(destination, 302)
  }

  const pendingCookies: CookieWrite[] = []
  const supabase = await createSupabaseServerClient(pendingCookies)
  if (!supabase) {
    destination.searchParams.set('auth', 'unconfigured')
    return NextResponse.redirect(destination, 302)
  }

  const { data, error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) {
    console.error('auth callback exchange failed:', error.name ?? 'exchange_error')
    logAuthEvent({ route: '/auth/callback', outcome: 'exchange_error', returnTo, ms: Date.now() - started })
    destination.searchParams.set('auth', 'error')
    return NextResponse.redirect(destination, 302)
  }

  const verifiedSession = mapSupabaseUserToSession(data?.user)
  if (verifiedSession.status === 'authenticated') {
    await upsertLearnerProfile(supabase, verifiedSession)
  }

  logAuthEvent({
    route: '/auth/callback',
    outcome: 'authenticated',
    session: verifiedSession,
    hasAuthCookie: true,
    returnTo,
    ms: Date.now() - started,
  })
  const response = NextResponse.redirect(destination, 302)
  response.headers.set('cache-control', 'private, no-store')
  for (const item of pendingCookies) {
    response.cookies.set(item.name, item.value, item.options)
  }
  return response
}
