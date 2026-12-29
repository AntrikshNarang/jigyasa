import { API_ROUTES } from '../../learning/contracts/registry'
import { SpeechTranscribeResponseSchema, type SpeechLanguageInput, type VoiceDraft } from '../../learning/contracts/speech'
import { newId } from '../planner/storage'
import type { VoiceProblem } from './copy'

const PROBLEMS: Partial<Record<string, VoiceProblem>> = {
  AUTH_REQUIRED: 'signed_out',
  PAID_DISABLED: 'paused',
  QUOTA_EXCEEDED: 'limit',
  EMPTY_TRANSCRIPT: 'silent',
}

/** Sends one recording once. It never retries by itself, because each attempt is paid. */
export async function requestTranscript(
  audio: Blob, language: SpeechLanguageInput, lessonId: string, signal: AbortSignal,
): Promise<VoiceDraft | VoiceProblem> {
  const turnId = newId()
  const form = new FormData()
  form.set('file', audio, 'question')
  form.set('language', language)
  form.set('lessonId', lessonId)
  form.set('idempotencyKey', turnId)
  try {
    const response = await fetch(API_ROUTES.speechTranscribe, {
      method: 'POST', body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
    })
    if (response.status === 429) return 'limit'
    const { data } = SpeechTranscribeResponseSchema.safeParse(await response.json())
    if (!data) return 'unavailable'
    if (!data.ok) return PROBLEMS[data.code] ?? 'unavailable'
    return { turnId, text: data.transcript, uncertain: data.uncertain, language: language === 'unknown' ? data.detectedLanguage : null }
  } catch {
    return 'unavailable'
  }
}
