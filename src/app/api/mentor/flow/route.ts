import {
  FlowMentorRequestSchema,
  type FlowMentorResponse,
} from '../../../../learning/contracts/flow-mentor.ts'
import { resolveApiRequestPolicy } from '../../../../server/auth/supabase.ts'
import { recordActivityEvent } from '../../../../server/db/activity.ts'
import { logApiRequest } from '../../../../server/observability/dev-log.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../server/policy/rate-limit.ts'
import { createFlowMentorHandler } from '../../../../server/sarvam/flow-mentor.ts'
import { createSarvamTransport } from '../../../../server/sarvam/transport.ts'

export const runtime = 'nodejs'

const MAX_REQUEST_BYTES = 24 * 1024

type FailureCode = Extract<FlowMentorResponse, { ok: false }>['code']

const STATUS_BY_CODE: Record<FailureCode, number> = {
  AUTH_REQUIRED: 401,
  PAID_DISABLED: 503,
  QUOTA_EXCEEDED: 429,
  STALE_REVISION: 409,
  INVALID_MODEL_OUTPUT: 422,
  UNAVAILABLE: 503,
}

const flowMentorHandler = createFlowMentorHandler({
  transport: createSarvamTransport({ timeoutMs: 25_000 }),
})

function flowMentorReply(body: FlowMentorResponse, status?: number): Response {
  return Response.json(body, {
    status: status ?? (body.ok ? 200 : STATUS_BY_CODE[body.code]),
    headers: { 'cache-control': 'private, no-store' },
  })
}

export async function POST(request: Request): Promise<Response> {
  const started = Date.now()
  const contentLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return flowMentorReply(
      { ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' },
      413,
    )
  }

  let rawText: string
  try {
    rawText = await request.text()
  } catch {
    return flowMentorReply(
      { ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' },
      400,
    )
  }
  if (Buffer.byteLength(rawText, 'utf8') > MAX_REQUEST_BYTES) {
    return flowMentorReply(
      { ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' },
      413,
    )
  }

  let json: unknown
  try {
    json = JSON.parse(rawText)
  } catch {
    return flowMentorReply(
      { ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' },
      400,
    )
  }

  const parsed = FlowMentorRequestSchema.safeParse(json)
  if (!parsed.success) {
    const turnId =
      json &&
      typeof json === 'object' &&
      'turnId' in json &&
      typeof json.turnId === 'string' &&
      json.turnId.trim()
        ? json.turnId.trim().slice(0, 64)
        : 'invalid'
    return flowMentorReply(
      { ok: false, turnId, code: 'UNAVAILABLE', fallback: 'guided' },
      400,
    )
  }

  const { policy, session, hasAuthCookie } = await resolveApiRequestPolicy()
  const burst = enforceApiBurstLimit(request, 'mentor:flow', RATE_LIMIT_TIERS.paidAi, session)
  if (!burst.ok) {
    return rateLimitedResponse(burst.retryAfterSec, {
      turnId: parsed.data.turnId,
      fallback: 'guided',
    })
  }
  const { response } = await flowMentorHandler(parsed.data, { policy })
  const status = response.ok ? 200 : STATUS_BY_CODE[response.code]
  logApiRequest({
    route: '/api/mentor/flow',
    session,
    hasAuthCookie,
    statusCode: status,
    outcomeCode: response.ok ? response.decision : response.code,
    ms: Date.now() - started,
  })
  if (response.ok && session.status === 'authenticated') {
    void recordActivityEvent(session, {
      eventType: 'sandbox_flow_turn',
      surface: 'sandbox',
      refId: (parsed.data.domainTitle ?? 'sandbox').slice(0, 80),
      meta: { decision: response.decision, locale: parsed.data.locale },
    })
  }
  return flowMentorReply(response, status)
}
