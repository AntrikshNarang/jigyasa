import { SectionAskRequestSchema, type SectionAskResponse } from '../../../../learning/contracts/course.ts'
import { resolveApiRequestPolicy } from '../../../../server/auth/supabase.ts'
import { recordActivityEvent } from '../../../../server/db/activity.ts'
import { logApiRequest } from '../../../../server/observability/dev-log.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../server/policy/rate-limit.ts'
import { createSectionMentorHandler } from '../../../../server/sarvam/section-mentor.ts'
import { createSarvamTransport } from '../../../../server/sarvam/transport.ts'

export const runtime = 'nodejs'

const MAX_REQUEST_BYTES = 16 * 1024

const STATUS_BY_CODE: Record<Extract<SectionAskResponse, { ok: false }>['code'], number> = {
  AUTH_REQUIRED: 401,
  PAID_DISABLED: 503,
  QUOTA_EXCEEDED: 429,
  INVALID_MODEL_OUTPUT: 422,
  UNAVAILABLE: 503,
}

const sectionMentor = createSectionMentorHandler({
  transport: createSarvamTransport({ timeoutMs: 25_000 }),
})

function reply(body: SectionAskResponse, status?: number): Response {
  return Response.json(body, {
    status: status ?? (body.ok ? 200 : STATUS_BY_CODE[body.code]),
    headers: { 'cache-control': 'private, no-store' },
  })
}

export async function POST(request: Request): Promise<Response> {
  const started = Date.now()
  const contentLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return reply({ ok: false, code: 'UNAVAILABLE' }, 413)
  }

  let rawText: string
  try {
    rawText = await request.text()
  } catch {
    return reply({ ok: false, code: 'UNAVAILABLE' }, 400)
  }
  if (Buffer.byteLength(rawText, 'utf8') > MAX_REQUEST_BYTES) {
    return reply({ ok: false, code: 'UNAVAILABLE' }, 413)
  }

  let json: unknown
  try {
    json = JSON.parse(rawText)
  } catch {
    return reply({ ok: false, code: 'UNAVAILABLE' }, 400)
  }

  const parsed = SectionAskRequestSchema.safeParse(json)
  if (!parsed.success) {
    return reply({ ok: false, code: 'UNAVAILABLE' }, 400)
  }

  const { policy, session, hasAuthCookie } = await resolveApiRequestPolicy()
  const burst = enforceApiBurstLimit(request, 'courses:ask', RATE_LIMIT_TIERS.paidAi, session)
  if (!burst.ok) {
    return rateLimitedResponse(burst.retryAfterSec)
  }
  const { response } = await sectionMentor(parsed.data, { policy })
  const status = response.ok ? 200 : STATUS_BY_CODE[response.code]
  logApiRequest({
    route: '/api/courses/ask',
    session,
    hasAuthCookie,
    statusCode: status,
    outcomeCode: response.ok ? (response.isHint ? 'hint' : 'ok') : response.code,
    ms: Date.now() - started,
  })
  if (response.ok && session.status === 'authenticated') {
    void recordActivityEvent(session, {
      eventType: 'section_tutor_turn',
      surface: 'planner',
      refId: parsed.data.sectionTitle.slice(0, 80),
      meta: { isHint: response.isHint, locale: parsed.data.locale },
    })
  }
  return reply(response, status)
}
