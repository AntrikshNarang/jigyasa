// Plays lesson text with an AI voice or a voice installed on the device.
import type { Locale } from '../../learning/contracts/common'
import { API_ROUTES } from '../../learning/contracts/registry'
import { MAX_TTS_CHARS, SpeechSynthesizeResponseSchema } from '../../learning/contracts/speech'
import { speechParts } from '../../learning/planner'
import { newId } from './storage'

// Browsers only allow sound that starts from a click. Playing silence at once keeps that permission during the request.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='
const clips = new Map<string, Promise<string | null>>()

/** Which script is read. Lessons with a reviewed glossary use their own pronunciations. */
export interface Script { lessonId: string, scriptRevision: string }
const COURSE_SCRIPT: Script = { lessonId: 'custom-course', scriptRevision: 'section-1' }

async function fetchClip(text: string, locale: Locale, script: Script): Promise<string | null> {
  try {
    const response = await fetch(API_ROUTES.speechSynthesize, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text, locale: `${locale}-IN`, ...script, idempotencyKey: newId(),
      }),
      signal: AbortSignal.timeout(60_000),
    })
    const { data } = SpeechSynthesizeResponseSchema.safeParse(await response.json())
    if (!data?.ok) return null
    return data.audio.delivery === 'url' ? data.audio.audioUrl : `data:${data.audio.mimeType};base64,${data.audio.audioBase64}`
  } catch {
    return null
  }
}

/** Replays from memory, so listening again never spends again. */
function clip(text: string, locale: Locale, script: Script) {
  const id = `${script.lessonId}:${locale}:${text}`
  const saved = clips.get(id)
  if (saved) return saved
  const request = fetchClip(text, locale, script).then(source => {
    if (!source) clips.delete(id)
    return source
  })
  clips.set(id, request)
  return request
}

export interface Playback { stop: () => void, finished: Promise<boolean> }

/** `finished` is false when the voice could not be created or played. */
export function playAiVoice(text: string, locale: Locale, onSound: () => void, script: Script = COURSE_SCRIPT): Playback {
  const player = new Audio(SILENCE)
  void player.play().catch(() => {})
  let stopped = false
  let release = () => {}
  const parts = speechParts(text, MAX_TTS_CHARS)

  async function run() {
    for (const [index, part] of parts.entries()) {
      const source = await clip(part, locale, script)
      if (stopped) return true
      if (!source) return false
      // Fetch the next part while this one plays, to avoid a long pause.
      if (parts[index + 1]) void clip(parts[index + 1], locale, script)
      const played = await new Promise<boolean>(resolve => {
        release = () => resolve(true)
        player.onended = () => resolve(true)
        player.onerror = () => resolve(false)
        player.src = source
        player.play().then(onSound, () => resolve(stopped))
      })
      if (!played || stopped) return played
    }
    return true
  }
  return { finished: run(), stop: () => { stopped = true; player.pause(); release() } }
}

/** Only voices installed on the device count. Remote ones would send the text to another company. */
export function deviceVoice(locale: Locale): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null
  const voices = speechSynthesis.getVoices().filter(voice => voice.localService && voice.lang.toLowerCase().startsWith(locale))
  return voices.find(voice => /[-_]IN$/i.test(voice.lang)) ?? voices.find(voice => voice.default) ?? voices[0] ?? null
}

export function playDeviceVoice(text: string, voice: SpeechSynthesisVoice): Playback {
  speechSynthesis.cancel()
  let release = () => {}
  const finished = new Promise<boolean>(resolve => {
    release = () => resolve(true)
    const parts = speechParts(text, MAX_TTS_CHARS)
    parts.forEach((part, index) => {
      const speech = new SpeechSynthesisUtterance(part)
      speech.voice = voice
      speech.lang = voice.lang
      if (index === parts.length - 1) speech.onend = () => resolve(true)
      speech.onerror = () => resolve(false)
      speechSynthesis.speak(speech)
    })
  })
  return { finished, stop: () => { release(); speechSynthesis.cancel() } }
}
