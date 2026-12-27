import type { SpeechSynthesizeResponse, SpeechTranscribeResponse } from '../../learning/contracts/speech.ts'

type FailureCode = Extract<SpeechTranscribeResponse | SpeechSynthesizeResponse, { ok: false }>['code']

const STATUS: Record<FailureCode, number> = {
  AUTH_REQUIRED: 401,
  PAID_DISABLED: 503,
  VOICE_PAUSED_AT_80_CAP: 429,
  QUOTA_EXCEEDED: 429,
  UNSUPPORTED_MEDIA: 415,
  AUDIO_TOO_LONG: 413,
  AUDIO_TOO_LARGE: 413,
  SCRIPT_TOO_LONG: 413,
  EMPTY_TRANSCRIPT: 422,
  UNAVAILABLE: 503,
}

/** Replies are never stored by shared caches because they may belong to one learner. */
export function speechReply(body: SpeechTranscribeResponse | SpeechSynthesizeResponse, status?: number): Response {
  return Response.json(body, {
    status: status ?? (body.ok ? 200 : STATUS[body.code]),
    headers: { 'cache-control': 'private, no-store' },
  })
}

/** Reads a request body, stopping as soon as it passes the limit. Returns null when it does. */
export async function readBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get('content-length')) > maxBytes) return null
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = request.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const body = new Uint8Array(total)
  let at = 0
  for (const chunk of chunks) {
    body.set(chunk, at)
    at += chunk.byteLength
  }
  return body
}
