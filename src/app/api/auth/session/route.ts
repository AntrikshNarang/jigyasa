import { cookies } from 'next/headers'
import { isSupabaseConfigured } from '../../../../server/auth/config.ts'
import { getServerAuthSession, hasSupabaseAuthCookie } from '../../../../server/auth/supabase.ts'
import { logAuthEvent } from '../../../../server/observability/dev-log.ts'

export const runtime = 'nodejs'

export async function GET(): Promise<Response> {
  const started = Date.now()
  let hasAuthCookie = false
  try {
    hasAuthCookie = hasSupabaseAuthCookie((await cookies()).getAll().map(c => c.name))
  } catch {
    hasAuthCookie = false
  }
  const session = await getServerAuthSession()
  logAuthEvent({
    route: '/api/auth/session',
    outcome: session.status,
    session,
    hasAuthCookie,
    ms: Date.now() - started,
  })
  return Response.json(
    {
      session,
      signInAvailable: isSupabaseConfigured(),
    },
    {
      status: 200,
      headers: { 'cache-control': 'private, no-store' },
    },
  )
}
