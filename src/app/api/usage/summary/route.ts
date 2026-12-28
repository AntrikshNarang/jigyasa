import { getServerAuthSession } from '../../../../server/auth/supabase.ts'
import { getUserDailyAllowance } from '../../../../server/db/usage.ts'
import { logApiRequest } from '../../../../server/observability/dev-log.ts'

export const runtime = 'nodejs'

export async function GET(): Promise<Response> {
  const started = Date.now()
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: '/api/usage/summary',
      method: 'GET',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return Response.json(
      { ok: false, code },
      { status: 401, headers: { 'cache-control': 'private, no-store' } },
    )
  }

  const detail = await getUserDailyAllowance(session)
  logApiRequest({
    route: '/api/usage/summary',
    method: 'GET',
    session,
    hasAuthCookie: true,
    statusCode: 200,
    outcomeCode: 'ok',
    ms: Date.now() - started,
  })
  return Response.json(
    { ok: true, ...detail },
    { status: 200, headers: { 'cache-control': 'private, no-store' } },
  )
}
