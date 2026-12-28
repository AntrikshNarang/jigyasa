// Next.js 16 session refresh proxy for Supabase Auth cookies (#10).
// No-ops cleanly when Supabase env vars are absent or no auth cookie is present,
// so guest browsing, offline builds, and CI tests pay 0 network overhead.

import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { getSupabasePublicConfig } from './server/auth/config'
import { hasSupabaseAuthCookie } from './server/auth/supabase'

export async function proxy(request: NextRequest) {
  const config = getSupabasePublicConfig()
  if (!config) return NextResponse.next()

  const cookieNames = request.cookies.getAll().map(c => c.name)
  if (!hasSupabaseAuthCookie(cookieNames)) {
    return NextResponse.next()
  }

  let response = NextResponse.next({ request })

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value)
        }
        response = NextResponse.next({ request })
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options)
        }
      },
    },
  })

  try {
    await supabase.auth.getUser()
  } catch {
    // Do not block guest navigation if Supabase Auth is temporarily unreachable.
  }

  return response
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)',
  ],
}
