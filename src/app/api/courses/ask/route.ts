import { SectionAskRequestSchema, type SectionAskResponse } from '../../../../learning/contracts/course.ts'
import { resolveUnifiedDevPolicy } from '../../../../server/dev-access.ts'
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

  const { response } = await sectionMentor(parsed.data, {
    policy: resolveUnifiedDevPolicy(),
  })
  return reply(response)
}
