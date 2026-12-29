'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { SpeakCaptionPayload } from '../../learning/contracts/speech'
import { deviceVoice, playAiVoice, playDeviceVoice, type Playback } from '../planner/voice'

export type VoiceEngine = 'ai' | 'device'
export type ReadAloudNotice = 'switchedVoice' | 'noVoice' | null

/** Reads a reply only when asked. Guests always use a device voice, so they never cause a paid call. */
export function useReadAloud({ lessonId, signedIn, visible }: { lessonId: string, signedIn: boolean, visible: boolean }) {
  const [speaking, setSpeaking] = useState<{ text: string, state: 'loading' | 'speaking', engine: VoiceEngine } | null>(null)
  const [choice, setChoice] = useState<VoiceEngine>('ai')
  const [notice, setNotice] = useState<ReadAloudNotice>(null)
  const playback = useRef<Playback | null>(null)
  const engine = signedIn ? choice : 'device'

  const stop = useCallback(() => {
    playback.current?.stop()
    playback.current = null
    setSpeaking(null)
  }, [])

  // Sound must not continue where the learner can’t see how to stop it.
  useEffect(() => { if (!visible) stop() }, [visible, stop])
  useEffect(() => () => playback.current?.stop(), [])

  const speak = useCallback(async ({ text, locale: spoken, scriptRevision, voice: requestedVoice }: SpeakCaptionPayload) => {
    stop()
    setNotice(null)
    const voice = deviceVoice(spoken)
    if (engine === 'device' && !voice) return setNotice('noVoice')
    const current = engine === 'ai'
      ? playAiVoice(text, spoken, () => setSpeaking({ text, state: 'speaking', engine }), {
          lessonId,
          scriptRevision: scriptRevision.slice(0, 64),
          ...(requestedVoice ? { voice: requestedVoice } : {}),
        })
      : playDeviceVoice(text, voice!)
    playback.current = current
    setSpeaking({ text, state: engine === 'ai' ? 'loading' : 'speaking', engine })
    const worked = await current.finished
    if (playback.current !== current) return
    playback.current = null
    setSpeaking(null)
    if (worked) return
    if (engine === 'ai' && voice) {
      setChoice('device')
      setNotice('switchedVoice')
    } else setNotice('noVoice')
  }, [engine, lessonId, stop])

  const chooseEngine = useCallback((next: VoiceEngine) => { stop(); setNotice(null); setChoice(next) }, [stop])
  return { speaking, engine, notice, speak, stop, chooseEngine }
}
