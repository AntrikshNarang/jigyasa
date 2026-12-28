import { getServerAuthSession } from '../../../../server/auth/supabase.ts'
import {
  MentorSurfaceSchema,
  SaveMentorThreadInputSchema,
} from '../../../../server/db/helpers.ts'
import { getMentorThread, saveMentorThread } from '../../../../server/db/threads.ts'
import { logApiRequest } from '../../../../server/observability/dev-log.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../server/policy/rate-limit.ts'

export const runtime = 'nodejs'

const MAX_BYTES = 128 * 1024

function jsonReply(body: object, status: number): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })
}

export async function GET(request: Request): Promise<Response> {
  const started = Date.now()
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: '/api/mentor/threads',
      method: 'GET',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const url = new URL(request.url)
  const parsedSurface = MentorSurfaceSchema.safeParse(url.searchParams.get('surface'))
  const refId = url.searchParams.get('refId')?.trim() ?? ''
  if (!parsedSurface.success || !refId || refId.length > 128) {
    return jsonReply({ ok: false, code: 'INVALID_QUERY' }, 400)
  }

  const result = await getMentorThread(session, parsedSurface.data, refId)
  logApiRequest({
    route: '/api/mentor/threads',
    method: 'GET',
    session,
    hasAuthCookie: true,
    statusCode: 200,
    outcomeCode: result.thread ? 'found' : 'empty',
    ms: Date.now() - started,
  })
  return jsonReply({ ok: true, ...result }, 200)
}

export async function PUT(request: Request): Promise<Response> {
  const started = Date.now()
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: '/api/mentor/threads',
      method: 'PUT',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const burst = enforceApiBurstLimit(request, 'db:threads:put', RATE_LIMIT_TIERS.dbWrite, session)
  if (!burst.ok) return rateLimitedResponse(burst.retryAfterSec)

  let raw = ''
  try {
    raw = await request.text()
  } catch {
    return jsonReply({ ok: false, code: 'INVALID_BODY' }, 400)
  }
  if (Buffer.byteLength(raw, 'utf8') > MAX_BYTES) {
    return jsonReply({ ok: false, code: 'PAYLOAD_TOO_LARGE' }, 413)
  }

  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return jsonReply({ ok: false, code: 'INVALID_JSON' }, 400)
  }

  const parsed = SaveMentorThreadInputSchema.safeParse(body)
  if (!parsed.success) {
    return jsonReply({ ok: false, code: 'INVALID_THREAD' }, 400)
  }

  const result = await saveMentorThread(session, parsed.data)
  const status = result.ok ? 200 : result.code === 'AUTH_REQUIRED' ? 401 : 503
  logApiRequest({
    route: '/api/mentor/threads',
    method: 'PUT',
    session,
    hasAuthCookie: true,
    statusCode: status,
    outcomeCode: result.ok ? 'saved' : result.code,
    ms: Date.now() - started,
  })
  return jsonReply(result, status)
}
