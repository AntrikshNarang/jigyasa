import { getServerAuthSession } from '../../../server/auth/supabase.ts'
import { UpdateProfileInputSchema } from '../../../server/db/helpers.ts'
import { getProfileDashboardData, updateLearnerProfile } from '../../../server/db/profiles.ts'
import { logApiRequest } from '../../../server/observability/dev-log.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../server/policy/rate-limit.ts'

export const runtime = 'nodejs'

function jsonReply(body: object, status: number): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })
}

export async function GET(): Promise<Response> {
  const started = Date.now()
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: '/api/profile',
      method: 'GET',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const data = await getProfileDashboardData(session)
  logApiRequest({
    route: '/api/profile',
    method: 'GET',
    session,
    hasAuthCookie: true,
    statusCode: 200,
    outcomeCode: 'ok',
    ms: Date.now() - started,
  })
  return jsonReply({ ok: true, dashboard: data }, 200)
}

export async function PATCH(request: Request): Promise<Response> {
  const started = Date.now()
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: '/api/profile',
      method: 'PATCH',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const burst = enforceApiBurstLimit(request, 'db:profile:patch', RATE_LIMIT_TIERS.dbWrite, session)
  if (!burst.ok) return rateLimitedResponse(burst.retryAfterSec)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return jsonReply({ ok: false, code: 'INVALID_JSON' }, 400)
  }

  const parsed = UpdateProfileInputSchema.safeParse(body)
  if (!parsed.success) {
    return jsonReply({ ok: false, code: 'INVALID_PROFILE_PATCH' }, 400)
  }

  const result = await updateLearnerProfile(session, parsed.data)
  const status = result.ok ? 200 : result.code === 'AUTH_REQUIRED' ? 401 : 503
  logApiRequest({
    route: '/api/profile',
    method: 'PATCH',
    session,
    hasAuthCookie: true,
    statusCode: status,
    outcomeCode: result.ok ? 'updated' : result.code,
    ms: Date.now() - started,
  })
  return jsonReply(result, status)
}
