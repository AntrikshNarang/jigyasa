'use client'

import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Square, Volume2 } from 'lucide-react'
import type { Locale } from '../../learning/contracts/common'
import type { PlannerCopy } from './copy'
import { deviceVoice, playAiVoice, playDeviceVoice, type Playback } from './voice'

/** Reads the lesson aloud when asked. The written lesson stays on screen as the caption. */
export function Listen({ text, locale, aiVoice, t }: { text: string, locale: Locale, aiVoice: boolean, t: PlannerCopy }) {
  const [state, setState] = useState<'idle' | 'loading' | 'speaking'>('idle')
  const [aiFailed, setAiFailed] = useState(false)
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null)
  const playback = useRef<Playback | null>(null)
  const useAi = aiVoice && !aiFailed

  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return
    // Some browsers load their voices a moment after the page.
    const update = () => setVoice(deviceVoice(locale))
    update()
    speechSynthesis.addEventListener?.('voiceschanged', update)
    return () => speechSynthesis.removeEventListener?.('voiceschanged', update)
  }, [locale])

  useEffect(() => () => playback.current?.stop(), [])

  async function toggle() {
    if (playback.current) {
      playback.current.stop()
      playback.current = null
      return setState('idle')
    }
    if (!useAi && !voice) return
    setState(useAi ? 'loading' : 'speaking')
    const current = useAi ? playAiVoice(text, locale, () => setState('speaking')) : playDeviceVoice(text, voice!)
    playback.current = current
    const worked = await current.finished
    if (playback.current !== current) return
    playback.current = null
    setState('idle')
    if (!worked && useAi) setAiFailed(true)
  }

  if (!useAi && !voice) return <p role="status" className="mt-3 text-sm text-ink-muted">{aiFailed ? t.voiceFailed : t.noVoice}</p>
  const Icon = state === 'idle' ? Volume2 : state === 'loading' ? LoaderCircle : Square
  return <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
    <button type="button" onClick={() => void toggle()}
      className="inline-flex min-h-11 items-center gap-2 rounded-control border border-[#8c8279] px-4 font-semibold hover:bg-surface-muted">
      <Icon size={18} aria-hidden="true" className={state === 'loading' ? 'motion-safe:animate-spin' : undefined} />
      {state === 'idle' ? t.listen : t.stop}
    </button>
    <span role="status" className="text-sm text-ink-muted">
      {state === 'loading' ? t.voiceLoading : aiFailed ? t.useDeviceVoice : useAi ? t.aiVoice : t.deviceVoice}
    </span>
  </div>
}
