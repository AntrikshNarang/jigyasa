import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { resolveRequestOrigin, safeReturnTo } from '../../../server/auth/config.ts'
import { createSupabaseServerClient, type CookieWrite } from '../../../server/auth/supabase.ts'
import { logAuthEvent } from '../../../server/observability/dev-log.ts'

export const runtime = 'nodejs'

export async function POST(request: Request): Promise<Response> {
  const started = Date.now()
  const url = new URL(request.url)
  let rawReturnTo = url.searchParams.get('returnTo')
  if (!rawReturnTo) {
    try {
      const form = await request.formData()
      const field = form.get('returnTo')
      if (typeof field === 'string') rawReturnTo = field
    } catch {
      // Optional form body
    }
  }
  const returnTo = safeReturnTo(rawReturnTo, '/')
  const origin = resolveRequestOrigin(request)

  const pendingCookies: CookieWrite[] = []
  try {
    const supabase = await createSupabaseServerClient(pendingCookies)
    if (supabase) {
      await supabase.auth.signOut()
    }
  } catch (error) {
    console.error('auth signout error:', error instanceof Error ? error.name : 'UnknownError')
  }

  const response = NextResponse.redirect(new URL(returnTo, origin), 303)
  response.headers.set('cache-control', 'private, no-store')
  for (const item of pendingCookies) {
    response.cookies.set(item.name, item.value, item.options)
  }
  // Belt-and-suspenders: expire any remaining Supabase auth cookies explicitly
  try {
    const cookieStore = await cookies()
    for (const c of cookieStore.getAll()) {
      if (c.name.startsWith('sb-') && c.name.includes('-auth-token')) {
        response.cookies.set(c.name, '', { path: '/', maxAge: 0 })
      }
    }
  } catch {
    // Ignore outside request context
  }
  logAuthEvent({ route: '/auth/signout', outcome: 'signed_out', returnTo, ms: Date.now() - started })
  return response
}
