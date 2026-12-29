import type { PaidGateErrorCode } from '../../learning/contracts/auth.ts'
import {
  resolveTtsSpeaker,
  type AudioCacheKey,
  type SpeechAudioPayload,
  type SpeechSynthesizeRequest,
  type SpeechSynthesizeResponse,
} from '../../learning/contracts/speech.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import { estimateSynthesizeInr, synthesizeSpeech, TTS_MODEL, TTS_VOICE } from '../sarvam/speech.ts'
import type { SarvamTransport } from '../sarvam/transport.ts'
import { cacheId, createMemoryAudioCache, publishedClips, type PrivateAudioCache, type PublishedClip } from './cache.ts'
import { reportFailure } from './failure.ts'
import { glossaryForLesson } from './glossary.ts'

/** Learner-made courses & multi-domain guided lessons without custom pronunciation dictionaries. */
export const CUSTOM_COURSE = 'custom-course'
const OPEN_TTS_LESSONS = new Set([CUSTOM_COURSE, 'fractions-visual', 'motion-speed'])

type FailureCode = Extract<SpeechSynthesizeResponse, { ok: false }>['code']
const fail = (code: FailureCode): SpeechSynthesizeResponse => ({ ok: false, code, fallback: 'device_voice' })

const GATE_CODES: Record<PaidGateErrorCode, FailureCode> = {
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  SESSION_EXPIRED: 'AUTH_REQUIRED',
  FORBIDDEN_OWNER: 'AUTH_REQUIRED',
  PAID_DISABLED: 'PAID_DISABLED',
  VOICE_PAUSED_AT_80_CAP: 'VOICE_PAUSED_AT_80_CAP',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  RATE_LIMITED: 'QUOTA_EXCEEDED',
  IDEMPOTENCY_CONFLICT: 'UNAVAILABLE',
  BUDGET_STORE_UNAVAILABLE: 'UNAVAILABLE',
}

/** Lets a repeated click share the first request's outcome, including its failure. */
class SharedFailure extends Error {
  readonly response: SpeechSynthesizeResponse
  constructor(response: SpeechSynthesizeResponse) {
    super('Shared request failed')
    this.response = response
  }
}

export function createSynthesizer(deps: {
  transport: SarvamTransport
  policy?: PaidGatePolicy
  cache?: PrivateAudioCache
  published?: readonly PublishedClip[]
  /** Defaults to the reviewed voice. Set only when comparing voices. */
  voice?: string
  /** Optional Bulbul pronunciation dictionary. Raise the glossary's dictRevision whenever it changes. */
  dictId?: string
}) {
  const cache = deps.cache ?? createMemoryAudioCache()
  const published = new Map((deps.published ?? publishedClips).map(clip => [cacheId(clip.key), clip.audio]))
  const inFlight = new Map<string, Promise<SpeechSynthesizeResponse>>()

  return async function synthesize(
    request: SpeechSynthesizeRequest,
    options?: { policy?: PaidGatePolicy },
  ): Promise<SpeechSynthesizeResponse> {
    const activePolicy = options?.policy ?? deps.policy
    const glossary = glossaryForLesson(request.lessonId)
    if (!glossary && !OPEN_TTS_LESSONS.has(request.lessonId)) return fail('UNAVAILABLE')
    const dictRevision = glossary?.dictRevision ?? 'none'
    const voice = request.voice ? resolveTtsSpeaker(request.voice) : (deps.voice ?? TTS_VOICE)
    const key: AudioCacheKey = {
      text: request.text, model: TTS_MODEL, voice, locale: request.locale, dictRevision, scope: 'private',
    }
    const publicAudio = published.get(cacheId({ ...key, scope: 'public' })) ?? null
    let claimed: string | null = null
    let settle: (response: SpeechSynthesizeResponse) => void = () => {}

    const run = async (): Promise<SpeechSynthesizeResponse> => {
      try {
        const gate = await withPaidGate<SpeechAudioPayload | null>({
          operation: 'speech_synthesize',
          idempotencyKey: request.idempotencyKey,
          estimatedMaxInr: estimateSynthesizeInr(request.text),
          publicCacheLookup: async () => publicAudio,
          privateCacheLookup: async ({ userId }) => {
            const id = JSON.stringify([userId, cacheId(key)])
            const saved = await cache.get(userId, key)
            if (saved) return saved
            const running = inFlight.get(id)
            if (running) {
              const shared = await running
              if (!shared.ok) throw new SharedFailure(shared)
              return shared.audio
            }
            claimed = id
            inFlight.set(id, new Promise(resolve => { settle = resolve }))
            return null
          },
          execute: async ({ userId }) => {
            const spoken = await synthesizeSpeech(deps.transport, key, deps.dictId)
            if (spoken.result) await cache.set(userId, key, spoken.result)
            return spoken
          },
        }, activePolicy)
        if (!gate.ok) return fail(GATE_CODES[gate.code])
        if (!gate.data) return fail('UNAVAILABLE')
        return {
          ok: true, audio: gate.data, cacheHit: gate.cacheHit, paidCalls: gate.paidCalls,
          scope: publicAudio ? 'public' : 'private', dictRevision,
        }
      } catch (error) {
        if (error instanceof SharedFailure) return error.response
        reportFailure('synthesize', error)
        return fail('UNAVAILABLE')
      }
    }

    const response = await run()
    if (claimed) {
      inFlight.delete(claimed)
      settle(response)
    }
    return response
  }
}
