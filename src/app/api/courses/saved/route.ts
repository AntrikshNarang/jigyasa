import { getServerAuthSession } from '../../../../server/auth/supabase.ts'
import {
  createOrSaveUserCourse,
  listUserCoursesAndEnrollments,
} from '../../../../server/db/courses.ts'
import { SaveCourseInputSchema } from '../../../../server/db/helpers.ts'
import { logApiRequest } from '../../../../server/observability/dev-log.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../server/policy/rate-limit.ts'

export const runtime = 'nodejs'

const MAX_BYTES = 256 * 1024

function jsonReply(body: object, status: number): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })
}

export async function GET(): Promise<Response> {
  const started = Date.now()
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: '/api/courses/saved',
      method: 'GET',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const bundle = await listUserCoursesAndEnrollments(session)
  logApiRequest({
    route: '/api/courses/saved',
    method: 'GET',
    session,
    hasAuthCookie: true,
    statusCode: 200,
    outcomeCode: 'ok',
    ms: Date.now() - started,
  })
  return jsonReply({ ok: true, ...bundle }, 200)
}

export async function POST(request: Request): Promise<Response> {
  const started = Date.now()
  const session = await getServerAuthSession()
  if (session.status !== 'authenticated') {
    const code = session.status === 'expired' ? 'SESSION_EXPIRED' : 'AUTH_REQUIRED'
    logApiRequest({
      route: '/api/courses/saved',
      method: 'POST',
      session,
      hasAuthCookie: session.status === 'expired',
      statusCode: 401,
      outcomeCode: code,
      ms: Date.now() - started,
    })
    return jsonReply({ ok: false, code }, 401)
  }

  const burst = enforceApiBurstLimit(request, 'db:courses:post', RATE_LIMIT_TIERS.dbWrite, session)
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

  const parsed = SaveCourseInputSchema.safeParse(body)
  if (!parsed.success) {
    return jsonReply({ ok: false, code: 'INVALID_COURSE' }, 400)
  }

  const result = await createOrSaveUserCourse(session, parsed.data)
  const status = result.ok ? 200 : result.code === 'AUTH_REQUIRED' ? 401 : result.code === 'COURSE_INCOMPLETE' ? 422 : 503
  logApiRequest({
    route: '/api/courses/saved',
    method: 'POST',
    session,
    hasAuthCookie: true,
    statusCode: status,
    outcomeCode: result.ok ? 'saved' : result.code,
    ms: Date.now() - started,
  })
  return jsonReply(result, status)
}
