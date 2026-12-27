import { MAX_TTS_CHARS, SpeechSynthesizeRequestSchema } from '../../../../learning/contracts/speech'
import { createSarvamTransport } from '../../../../server/sarvam/transport'
import { readBody, speechReply } from '../../../../server/speech/http'
import { createSynthesizer } from '../../../../server/speech/synthesize'

const MAX_REQUEST_BYTES = 16 * 1024
// One instance per server process, so repeated clips can replay from memory.
const synthesize = createSynthesizer({ transport: createSarvamTransport() })

export async function POST(request: Request) {
  const body = await readBody(request, MAX_REQUEST_BYTES)
  if (!body) return speechReply({ ok: false, code: 'SCRIPT_TOO_LONG', fallback: 'captions_only' })
  let json: unknown = null
  try {
    json = JSON.parse(new TextDecoder().decode(body))
  } catch {
    // Handled as an invalid request below.
  }
  const text = json && typeof json === 'object' && 'text' in json ? json.text : null
  if (typeof text === 'string' && text.trim().length > MAX_TTS_CHARS) {
    return speechReply({ ok: false, code: 'SCRIPT_TOO_LONG', fallback: 'captions_only' })
  }
  const parsed = SpeechSynthesizeRequestSchema.safeParse(json)
  if (!parsed.success) return speechReply({ ok: false, code: 'UNAVAILABLE', fallback: 'captions_only' }, 400)
  return speechReply(await synthesize(parsed.data))
}
