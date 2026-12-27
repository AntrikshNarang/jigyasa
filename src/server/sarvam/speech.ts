// Saaras and Bulbul request mapping. Call only from inside withPaidGate.
import {
  AudioCacheKeySchema,
  detectAudioContainer,
  type AudioCacheKey,
  type DetectedAudioContainer,
  type SpeechAudioPayload,
  type SpeechLanguageInput,
} from '../../learning/contracts/speech.ts'
import type { SarvamTransport, SarvamUsage } from './transport.ts'

export const TTS_MODEL = 'bulbul:v4-flash'
/** The voice used for both languages in the live synthetic run (docs/VERIFICATION.md). */
export const TTS_VOICE = 'simran_en_customer'

/** Published pay-as-you-go rates before tax, checked 27 December 2026. */
export const estimateTranscribeInr = (durationSec: number) => Math.ceil(durationSec) * 0.49 / 60
export const estimateSynthesizeInr = (text: string) => [...text].length * 2 / 1000

const MIME = { webm: 'audio/webm', mp4: 'audio/mp4', wav: 'audio/wav' } as const

export interface Transcription {
  /** Empty when the provider heard no speech. */
  transcript: string
  languageCode: string | null
  /** Reported only for Auto (`unknown`) input. */
  languageProbability: number | null
}

export async function transcribeAudio(transport: SarvamTransport, input: {
  bytes: Uint8Array
  container: Exclude<DetectedAudioContainer, null>
  durationSec: number
  language: SpeechLanguageInput
  keyterms: readonly string[]
}): Promise<{ result: Transcription | null; usage: SarvamUsage }> {
  const keyterms = [...new Set(input.keyterms.map(term => term.trim()))]
  if (keyterms.length > 50 || keyterms.some(term => !term || term.length > 64)) throw new Error('Invalid keyterms')
  const form = new FormData()
  form.set('model', 'saaras:v4')
  form.set('mode', 'codemix')
  form.set('language_code', input.language)
  if (keyterms.length) form.set('keyterms', JSON.stringify(keyterms))
  form.set('file', new Blob([new Uint8Array(input.bytes)], { type: MIME[input.container] }), 'question.' + input.container)

  const { data } = await transport.postMultipart('speech-to-text', form)
  const usage = { audioSeconds: input.durationSec }
  // A 200 with an unusable body was still billed, so report null instead of throwing.
  if (typeof data?.transcript !== 'string') return { result: null, usage }
  return {
    usage,
    result: {
      transcript: data.transcript.trim(),
      languageCode: typeof data.language_code === 'string' ? data.language_code : null,
      languageProbability: typeof data.language_probability === 'number' ? data.language_probability : null,
    },
  }
}

export async function synthesizeSpeech(
  transport: SarvamTransport,
  key: AudioCacheKey,
  dictId?: string,
): Promise<{ result: SpeechAudioPayload | null; usage: SarvamUsage }> {
  const { text, model, voice, locale } = AudioCacheKeySchema.parse(key)
  if (dictId !== undefined && !/^p_[0-9a-f]{8}$/.test(dictId)) throw new Error('Invalid pronunciation dictionary ID')
  const { data } = await transport.postJson('text-to-speech', {
    model, text, speaker: voice, language_code: locale, output_audio_codec: 'wav',
    ...(dictId ? { dict_id: dictId } : {}),
  })
  const usage = { characters: [...text].length }
  const audios = data?.audios
  if (!Array.isArray(audios) || audios.length !== 1 || typeof audios[0] !== 'string') return { result: null, usage }
  const audioBase64 = audios[0]
  if (detectAudioContainer(Buffer.from(audioBase64, 'base64')) !== 'wav') return { result: null, usage }
  return { result: { delivery: 'inline', audioBase64, mimeType: 'audio/wav' }, usage }
}
