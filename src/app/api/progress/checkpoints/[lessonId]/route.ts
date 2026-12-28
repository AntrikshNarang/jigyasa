import { getServerAuthSession } from '../../../../../server/auth/supabase.ts'
import { getLessonCheckpoint, saveLessonCheckpoint } from '../../../../../server/db/checkpoints.ts'
import { SaveCheckpointInputSchema } from '../../../../../server/db/helpers.ts'
import { logApiRequest } from '../../../../../server/observability/dev-log.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../../server/policy/rate-limit.ts'

export const runtime = 'nodejs'

const MAX_BYTES = 64 * 1024

function jsonReply(body: object, status: number): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ lessonId: string }> },
): Promise<Response> {
  const started = Date.now()
  const { lessonId } = await context.params
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: `/api/progress/checkpoints/${lessonId}`,
      method: 'GET',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const { checkpoint, dbReady } = await getLessonCheckpoint(session, lessonId)
  logApiRequest({
    route: `/api/progress/checkpoints/${lessonId}`,
    method: 'GET',
    session,
    hasAuthCookie: true,
    statusCode: 200,
    outcomeCode: checkpoint ? 'found' : 'empty',
    ms: Date.now() - started,
  })
  return jsonReply({ ok: true, checkpoint, dbReady }, 200)
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ lessonId: string }> },
): Promise<Response> {
  const started = Date.now()
  const { lessonId } = await context.params
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: `/api/progress/checkpoints/${lessonId}`,
      method: 'PUT',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const burst = enforceApiBurstLimit(request, 'db:checkpoints:put', RATE_LIMIT_TIERS.dbWrite, session)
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

  const parsed = SaveCheckpointInputSchema.safeParse(body)
  if (!parsed.success || parsed.data.checkpoint.lessonId !== lessonId) {
    return jsonReply({ ok: false, code: 'INVALID_CHECKPOINT' }, 400)
  }

  const result = await saveLessonCheckpoint(session, parsed.data)
  const status = result.ok
    ? 200
    : result.code === 'STALE_VERSION'
      ? 409
      : result.code === 'AUTH_REQUIRED'
        ? 401
        : 503
  logApiRequest({
    route: `/api/progress/checkpoints/${lessonId}`,
    method: 'PUT',
    session,
    hasAuthCookie: true,
    statusCode: status,
    outcomeCode: result.ok ? 'saved' : result.code,
    ms: Date.now() - started,
  })
  return jsonReply(result, status)
}
