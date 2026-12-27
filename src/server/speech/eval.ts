import { MAX_AUDIO_DURATION_SEC, validateAudioPayload, type SpeechLanguageInput } from '../../learning/contracts/speech.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import { estimateTranscribeInr, transcribeAudio } from '../sarvam/speech.ts'
import type { SarvamTransport } from '../sarvam/transport.ts'
import { measureDurationSec } from './duration.ts'
import { reportFailure } from './failure.ts'
import { findTerms, glossaryForLesson, selectKeyterms } from './glossary.ts'

export interface EvalClip {
  id: string
  bytes: Uint8Array
  /** Glossary terms actually spoken. Leave empty for the negative control. */
  expectedTerms: string[]
  negated: boolean
}

/** Holds measurements only. Transcripts are scored in memory and never returned. */
export interface EvalRow {
  clip: string
  variant: string
  termsFound: string
  falseInsertions: number | null
  entitiesExact: boolean | null
  container: string
  negationKept: boolean | null
  seconds: number
  ms: number
}

const VARIANTS: { name: string; language: SpeechLanguageInput; keyterms: boolean }[] = [
  { name: 'hi-IN with keyterms', language: 'hi-IN', keyterms: true },
  { name: 'hi-IN without keyterms', language: 'hi-IN', keyterms: false },
  { name: 'Auto with keyterms', language: 'unknown', keyterms: true },
  { name: 'Auto without keyterms', language: 'unknown', keyterms: false },
]
// A full factorial comparison is opt-in so existing manifests keep their original cost.
export const EVAL_CALLS_PER_CLIP = VARIANTS.length - 1
export const FULL_EVAL_CALLS_PER_CLIP = VARIANTS.length

const NEGATION = /(?<![\p{L}\p{M}])(mat|nahi|nahin|not|don['’]t|मत|नहीं|ना|न)(?![\p{L}\p{M}])/iu

export async function runSpeechEval(
  clips: readonly EvalClip[],
  deps: { transport: SarvamTransport; policy: PaidGatePolicy; lessonId?: string; fullMatrix?: boolean },
): Promise<EvalRow[]> {
  const lessonId = deps.lessonId ?? 'lb-health'
  const glossary = glossaryForLesson(lessonId)
  if (!glossary) throw new Error('No glossary for lesson')
  // Check every clip before spending on any of them.
  if (new Set(clips.map(c => c.id)).size !== clips.length) throw new Error('Duplicate clip IDs')
  const ready = clips.map(clip => {
    const valid = validateAudioPayload(clip.bytes)
    const durationSec = valid.ok ? measureDurationSec(clip.bytes, valid.container) : null
    if (!valid.ok || durationSec === null || durationSec > MAX_AUDIO_DURATION_SEC) throw new Error(`Clip ${clip.id} is not a supported recording up to 15 seconds`)
    const unknown = clip.expectedTerms.filter(term => !glossary.terms.some(t => t.canonical === term))
    if (unknown.length) throw new Error(`Clip ${clip.id} expects terms missing from the glossary`)
    return { ...clip, container: valid.container, durationSec }
  })

  const rows: EvalRow[] = []
  const variants = deps.fullMatrix ? VARIANTS : VARIANTS.slice(0, EVAL_CALLS_PER_CLIP)
  for (const clip of ready) {
    for (const variant of variants) {
      const started = Date.now()
      try {
        const gate = await withPaidGate({
          operation: 'speech_transcribe',
          idempotencyKey: `${clip.id}:${variant.name}`,
          estimatedMaxInr: estimateTranscribeInr(clip.durationSec),
          execute: () => transcribeAudio(deps.transport, {
            ...clip, language: variant.language, keyterms: variant.keyterms ? selectKeyterms(glossary, lessonId) : [],
          }),
        }, deps.policy)
        if (!gate.ok) throw new Error(gate.code)
        const transcript = gate.data?.transcript
        if (!transcript) throw new Error('Empty transcript')
        const found = findTerms(glossary, transcript)
        rows.push({
          clip: clip.id, container: clip.container,
          variant: variant.name,
          entitiesExact: found.length === clip.expectedTerms.length && found.every(term => clip.expectedTerms.includes(term)),
          termsFound: `${clip.expectedTerms.filter(term => found.includes(term)).length}/${clip.expectedTerms.length}`,
          falseInsertions: found.filter(term => !clip.expectedTerms.includes(term)).length,
          negationKept: clip.negated ? NEGATION.test(transcript) : null,
          seconds: Number(clip.durationSec.toFixed(2)),
          ms: Date.now() - started,
        })
      } catch (error) {
        reportFailure(`eval ${clip.id} (${variant.name})`, error)
        rows.push({
          clip: clip.id, container: clip.container, variant: variant.name, termsFound: 'failed', falseInsertions: null, entitiesExact: null, negationKept: null,
          seconds: Number(clip.durationSec.toFixed(2)), ms: Date.now() - started,
        })
      }
    }
  }
  return rows
}
