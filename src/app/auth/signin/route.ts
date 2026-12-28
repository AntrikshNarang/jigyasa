import { NextResponse } from 'next/server'
import {
  isSupabaseConfigured,
  resolveRequestOrigin,
  safeReturnTo,
} from '../../../server/auth/config.ts'
import { createSupabaseServerClient, type CookieWrite } from '../../../server/auth/supabase.ts'
import { logAuthEvent } from '../../../server/observability/dev-log.ts'

export const runtime = 'nodejs'

export async function GET(request: Request): Promise<Response> {
  const started = Date.now()
  const url = new URL(request.url)
  const returnTo = safeReturnTo(url.searchParams.get('returnTo'), '/')
  const origin = resolveRequestOrigin(request)

  if (!isSupabaseConfigured()) {
    logAuthEvent({ route: '/auth/signin', outcome: 'unconfigured', returnTo, ms: Date.now() - started })
    const fallback = new URL(returnTo, origin)
    fallback.searchParams.set('auth', 'unconfigured')
    return NextResponse.redirect(fallback, 302)
  }

  const pendingCookies: CookieWrite[] = []
  const supabase = await createSupabaseServerClient(pendingCookies)
  if (!supabase) {
    return NextResponse.redirect(new URL(returnTo, origin), 302)
  }

  const callbackUrl = new URL('/auth/callback', origin)
  callbackUrl.searchParams.set('returnTo', returnTo)

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callbackUrl.toString(),
      queryParams: {
        prompt: 'select_account',
      },
    },
  })

  if (error || !data?.url) {
    console.error('auth signin start failed:', error?.name ?? 'missing_url')
    logAuthEvent({ route: '/auth/signin', outcome: 'oauth_init_error', returnTo, ms: Date.now() - started })
    const back = new URL(returnTo, origin)
    back.searchParams.set('auth', 'error')
    return NextResponse.redirect(back, 302)
  }

  logAuthEvent({ route: '/auth/signin', outcome: 'redirect_google_pkce', returnTo, ms: Date.now() - started })
  const response = NextResponse.redirect(data.url, 302)
  response.headers.set('cache-control', 'private, no-store')
  for (const item of pendingCookies) {
    response.cookies.set(item.name, item.value, item.options)
  }
  return response
}
