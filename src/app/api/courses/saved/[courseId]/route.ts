import { getServerAuthSession } from '../../../../../server/auth/supabase.ts'
import {
  getCourseWithEnrollment,
  patchCourseOrEnrollment,
} from '../../../../../server/db/courses.ts'
import { PatchCourseInputSchema } from '../../../../../server/db/helpers.ts'
import { logApiRequest } from '../../../../../server/observability/dev-log.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../../server/policy/rate-limit.ts'

export const runtime = 'nodejs'

const MAX_BYTES = 256 * 1024

function jsonReply(body: object, status: number): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ courseId: string }> },
): Promise<Response> {
  const started = Date.now()
  const { courseId } = await context.params
  const session = await getServerAuthSession()
  const res = await getCourseWithEnrollment(courseId, session)
  if (!res.course) {
    logApiRequest({
      route: `/api/courses/saved/${courseId}`,
      method: 'GET',
      session,
      hasAuthCookie: session.status !== 'guest',
      statusCode: 404,
      outcomeCode: 'NOT_FOUND',
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code: 'NOT_FOUND' }, 404)
  }
  logApiRequest({
    route: `/api/courses/saved/${courseId}`,
    method: 'GET',
    session,
    hasAuthCookie: session.status !== 'guest',
    statusCode: 200,
    outcomeCode: 'ok',
    ms: Date.now() - started,
  })
  return jsonReply({ ok: true, ...res }, 200)
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
): Promise<Response> {
  const started = Date.now()
  const { courseId } = await context.params
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: `/api/courses/saved/${courseId}`,
      method: 'PATCH',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const burst = enforceApiBurstLimit(request, 'db:courses:patch', RATE_LIMIT_TIERS.dbWrite, session)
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

  const parsed = PatchCourseInputSchema.safeParse(body)
  if (!parsed.success) {
    return jsonReply({ ok: false, code: 'INVALID_PATCH' }, 400)
  }

  const result = await patchCourseOrEnrollment(session, courseId, parsed.data)
  const status = result.ok
    ? 200
    : result.code === 'FORBIDDEN_OWNER'
      ? 403
      : result.code === 'NOT_FOUND'
        ? 404
        : result.code === 'COURSE_IMMUTABLE'
          ? 409
          : result.code === 'COURSE_INCOMPLETE'
            ? 422
            : result.code === 'AUTH_REQUIRED'
              ? 401
              : 503

  logApiRequest({
    route: `/api/courses/saved/${courseId}`,
    method: 'PATCH',
    session,
    hasAuthCookie: true,
    statusCode: status,
    outcomeCode: result.ok ? 'updated' : result.code,
    ms: Date.now() - started,
  })
  return jsonReply(result, status)
}
