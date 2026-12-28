import { MAX_TTS_CHARS, SpeechSynthesizeRequestSchema } from '../../../../learning/contracts/speech'
import { resolveApiRequestPolicy } from '../../../../server/auth/supabase'
import { logApiRequest } from '../../../../server/observability/dev-log'
import { plannerPolicy } from '../../../../server/planner/access'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../server/policy/rate-limit'
import { createSarvamTransport } from '../../../../server/sarvam/transport'
import { readBody, speechReply } from '../../../../server/speech/http'
import { createSynthesizer } from '../../../../server/speech/synthesize'

const MAX_REQUEST_BYTES = 16 * 1024
const sharedTransport = createSarvamTransport()
const sharedSynthesize = createSynthesizer({ transport: sharedTransport, policy: plannerPolicy() })

export async function POST(request: Request) {
  const started = Date.now()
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

  const { policy, session, hasAuthCookie } = await resolveApiRequestPolicy()
  const burst = enforceApiBurstLimit(request, 'speech:synthesize', RATE_LIMIT_TIERS.paidAi, session)
  if (!burst.ok) {
    return rateLimitedResponse(burst.retryAfterSec, { fallback: 'device_voice' })
  }
  const result = await sharedSynthesize(parsed.data, { policy })
  const res = speechReply(result)
  logApiRequest({
    route: '/api/speech/synthesize',
    session,
    hasAuthCookie,
    statusCode: res.status,
    outcomeCode: result.ok ? 'ok' : result.code,
    cacheHit: result.ok ? result.cacheHit : false,
    paidCalls: result.ok ? result.paidCalls : 0,
    ms: Date.now() - started,
  })
  return res
}
