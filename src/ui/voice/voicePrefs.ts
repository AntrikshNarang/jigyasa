'use client'

import { useEffect, useState } from 'react'
import { DEFAULT_VOICE_PRESET, type VoicePresetId } from '../../learning/contracts/speech'

const STORAGE_KEY = 'jigyasa.voice.preset.v1'
const EVENT_NAME = 'jigyasa:voice-preset-change'

function normalizePreset(raw: string | null | undefined): VoicePresetId {
  return raw === 'shubh' ? 'shubh' : DEFAULT_VOICE_PRESET
}

/** Synchronous reader for playAiVoice() and initial client renders. */
export function getPreferredVoice(): VoicePresetId {
  if (typeof window === 'undefined') return DEFAULT_VOICE_PRESET
  try {
    return normalizePreset(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    return DEFAULT_VOICE_PRESET
  }
}

/** Persists the chosen voice locally and notifies all open voice surfaces immediately. */
export function setPreferredVoice(preset: VoicePresetId): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, preset)
  } catch {
    // Ignore private-mode storage failures
  }
  window.dispatchEvent(new CustomEvent<VoicePresetId>(EVENT_NAME, { detail: preset }))
}

export function usePreferredVoice(): VoicePresetId {
  const [voice, setVoice] = useState<VoicePresetId>(DEFAULT_VOICE_PRESET)

  useEffect(() => {
    setVoice(getPreferredVoice())
    const onCustom = (e: Event) => {
      const next = (e as CustomEvent<VoicePresetId>).detail
      setVoice(normalizePreset(next))
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setVoice(normalizePreset(e.newValue))
    }
    window.addEventListener(EVENT_NAME, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(EVENT_NAME, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  return voice
}
