import type { PaidGateErrorCode } from '../../learning/contracts/auth.ts'
import { SARVAM_SPEECH_LANGUAGE_CODES, type SarvamSpeechLanguageCode } from '../../learning/contracts/languages.ts'
import {
  MAX_AUDIO_DURATION_SEC,
  SpeechTranscribeResponseSchema,
  validateAudioPayload,
  type SpeechLanguageInput,
  type SpeechTranscribeResponse,
} from '../../learning/contracts/speech.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import { estimateTranscribeInr, transcribeAudio, type Transcription } from '../sarvam/speech.ts'
import type { SarvamTransport } from '../sarvam/transport.ts'
import { measureDurationSec } from './duration.ts'
import { reportFailure } from './failure.ts'
import { findTerms, glossaryForLesson, selectKeyterms } from './glossary.ts'

const MIN_LANGUAGE_PROBABILITY = 0.6
const OPEN_VOICE_SURFACES = new Set(['custom-course', 'sandbox-flow', 'fractions-visual', 'motion-speed'])
const SUPPORTED_SPEECH_CODES = new Set<string>(SARVAM_SPEECH_LANGUAGE_CODES)

type FailureCode = Extract<SpeechTranscribeResponse, { ok: false }>['code']
const fail = (code: FailureCode): SpeechTranscribeResponse => ({ ok: false, code, fallback: 'typed_input' })

const GATE_CODES: Record<PaidGateErrorCode, FailureCode> = {
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  SESSION_EXPIRED: 'AUTH_REQUIRED',
  FORBIDDEN_OWNER: 'AUTH_REQUIRED',
  PAID_DISABLED: 'PAID_DISABLED',
  VOICE_PAUSED_AT_80_CAP: 'QUOTA_EXCEEDED',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  RATE_LIMITED: 'QUOTA_EXCEEDED',
  IDEMPOTENCY_CONFLICT: 'UNAVAILABLE',
  BUDGET_STORE_UNAVAILABLE: 'UNAVAILABLE',
}

export async function transcribe(
  input: {
    bytes: Uint8Array
    language: SpeechLanguageInput
    lessonId: string
    focus?: readonly string[]
    idempotencyKey: string
  },
  deps: { transport: SarvamTransport; policy?: PaidGatePolicy },
): Promise<SpeechTranscribeResponse> {
  const valid = validateAudioPayload(input.bytes)
  if (!valid.ok) return fail(valid.code)
  const { container } = valid
  const durationSec = measureDurationSec(input.bytes, container)
  if (durationSec === null) return fail('UNSUPPORTED_MEDIA')
  if (durationSec > MAX_AUDIO_DURATION_SEC) return fail('AUDIO_TOO_LONG')
  const glossary = glossaryForLesson(input.lessonId)
  if (!glossary && !OPEN_VOICE_SURFACES.has(input.lessonId)) return fail('UNAVAILABLE')

  try {
    const gate = await withPaidGate({
      operation: 'speech_transcribe',
      idempotencyKey: input.idempotencyKey,
      estimatedMaxInr: estimateTranscribeInr(durationSec),
      execute: () => transcribeAudio(deps.transport, {
        bytes: input.bytes, container, durationSec, language: input.language,
        keyterms: glossary ? selectKeyterms(glossary, input.lessonId, input.focus) : [],
      }),
    }, deps.policy)
    if (!gate.ok) return fail(GATE_CODES[gate.code])
    if (!gate.data) return fail('UNAVAILABLE')
    if (!gate.data.transcript) return fail('EMPTY_TRANSCRIPT')
    return SpeechTranscribeResponseSchema.parse({
      ok: true,
      transcript: gate.data.transcript,
      detectedLanguage: describeLanguage(gate.data),
      uncertain: isUncertain(gate.data),
      matchedTerms: glossary ? findTerms(glossary, gate.data.transcript) : [],
      durationSec,
    })
  } catch (error) {
    reportFailure('transcribe', error)
    return fail('UNAVAILABLE')
  }
}

function describeLanguage({ transcript, languageCode }: Transcription): SarvamSpeechLanguageCode | 'codemix' | 'unknown' {
  if (/\p{Script=Devanagari}/u.test(transcript) && /[a-z]/i.test(transcript)) return 'codemix'
  return languageCode && SUPPORTED_SPEECH_CODES.has(languageCode)
    ? (languageCode as SarvamSpeechLanguageCode)
    : 'unknown'
}

/** Flags an unclear language or an either/or target. The learner always confirms the text regardless. */
export function isUncertain({ transcript, languageCode, languageProbability }: Transcription): boolean {
  if (!languageCode || !SUPPORTED_SPEECH_CODES.has(languageCode)) return true
  if (languageProbability !== null && languageProbability < MIN_LANGUAGE_PROBABILITY) return true
  return /(?<![\p{L}\p{M}])(a|ए)\s+(ya|or|या)\s+((server|सर्वर)\s+)?(b|बी)(?![\p{L}\p{M}])/iu.test(transcript) ||
    /(?<![\p{L}\p{M}])(b|बी)\s+(ya|or|या)\s+((server|सर्वर)\s+)?(a|ए)(?![\p{L}\p{M}])/iu.test(transcript)
}
