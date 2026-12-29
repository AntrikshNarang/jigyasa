import { NextResponse } from 'next/server'
import {
  getSupabasePublicConfig,
  isSupabaseConfigured,
  resolveRequestOrigin,
  safeReturnTo,
} from '../../../server/auth/config.ts'
import { createSupabaseServerClient, type CookieWrite } from '../../../server/auth/supabase.ts'
import { logAuthEvent } from '../../../server/observability/dev-log.ts'

export const runtime = 'nodejs'

const LOCAL_SUPABASE_RE = /^http:\/\/(127\.0\.0\.1|localhost)(?::\d+)?$/i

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

  // In local development pointed at local Docker Supabase (`127.0.0.1:54321`), check whether
  // Google OAuth is enabled in local GoTrue; if not, seamlessly route to `/auth/dev-local`
  // so local testing signs into local Postgres with a real JWT instead of hitting a 400 error.
  const cfg = getSupabasePublicConfig()
  if (process.env.NODE_ENV === 'development' && cfg && LOCAL_SUPABASE_RE.test(cfg.url)) {
    try {
      const settingsRes = await fetch(`${cfg.url}/auth/v1/settings`, {
        headers: { apikey: cfg.anonKey },
        signal: AbortSignal.timeout(2000),
      })
      if (settingsRes.ok) {
        const settings = (await settingsRes.json()) as { external?: { google?: boolean } }
        if (!settings?.external?.google) {
          const localAuth = new URL('/auth/dev-local', origin)
          localAuth.searchParams.set('returnTo', returnTo)
          return NextResponse.redirect(localAuth, 302)
        }
      }
    } catch {
      // Fall through to standard OAuth flow
    }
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
