import { MentorRequestSchema, type MentorResponse } from '../../../../learning/contracts/mentor.ts'
import { resolveUnifiedDevPolicy } from '../../../../server/dev-access.ts'
import { createMentorHandler } from '../../../../server/sarvam/mentor.ts'
import { createSarvamTransport } from '../../../../server/sarvam/transport.ts'

export const runtime = 'nodejs'

const MAX_REQUEST_BYTES = 16 * 1024

type FailureCode = Extract<MentorResponse, { ok: false }>['code']

const STATUS_BY_CODE: Record<FailureCode, number> = {
  AUTH_REQUIRED: 401,
  PAID_DISABLED: 503,
  QUOTA_EXCEEDED: 429,
  STALE_REVISION: 409,
  INVALID_MODEL_OUTPUT: 422,
  UNAVAILABLE: 503,
}

const mentorHandler = createMentorHandler({
  transport: createSarvamTransport({ timeoutMs: 25_000 }),
})

function mentorReply(body: MentorResponse, status?: number): Response {
  return Response.json(body, {
    status: status ?? (body.ok ? 200 : STATUS_BY_CODE[body.code]),
    headers: { 'cache-control': 'private, no-store' },
  })
}

export async function POST(request: Request): Promise<Response> {
  const contentLength = Number(request.headers.get('content-length'))
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return mentorReply({ ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' }, 413)
  }

  let rawText: string
  try {
    rawText = await request.text()
  } catch {
    return mentorReply({ ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' }, 400)
  }
  if (Buffer.byteLength(rawText, 'utf8') > MAX_REQUEST_BYTES) {
    return mentorReply({ ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' }, 413)
  }

  let json: unknown
  try {
    json = JSON.parse(rawText)
  } catch {
    return mentorReply({ ok: false, turnId: 'invalid', code: 'UNAVAILABLE', fallback: 'guided' }, 400)
  }

  const parsed = MentorRequestSchema.safeParse(json)
  if (!parsed.success) {
    const turnId =
      json && typeof json === 'object' && 'turnId' in json && typeof json.turnId === 'string' && json.turnId.trim()
        ? json.turnId.trim().slice(0, 64)
        : 'invalid'
    return mentorReply({ ok: false, turnId, code: 'UNAVAILABLE', fallback: 'guided' }, 400)
  }

  const { response } = await mentorHandler(parsed.data, {
    policy: resolveUnifiedDevPolicy(),
  })
  return mentorReply(response)
}
