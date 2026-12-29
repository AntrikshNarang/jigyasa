'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Volume2 } from 'lucide-react'
import type { Locale } from '../../learning/contracts/common'
import { VOICE_PRESETS, type VoiceDraft } from '../../learning/contracts/speech'
import type { MentorVoiceProps } from '../../learning/contracts/ui'
import { VOICE_COPY } from './copy'
import { useReadAloud } from './useReadAloud'
import { VoiceInput } from './VoiceInput'
import { usePreferredVoice } from './voicePrefs'

/** Everything the mentor panel needs for spoken questions and replies (#11). */
export function useLessonVoice({ lessonId, locale, signedIn, visible, onRequireAuth }: {
  lessonId: string
  locale: Locale
  signedIn: boolean
  visible: boolean
  onRequireAuth: (reason: string) => void
}): MentorVoiceProps {
  const t = VOICE_COPY[locale]
  const [voiceDraft, setVoiceDraft] = useState<VoiceDraft | null>(null)
  const audio = useReadAloud({ lessonId, signedIn, visible })
  const preferredVoice = usePreferredVoice()
  const activePreset = VOICE_PRESETS.find(v => v.id === preferredVoice) ?? VOICE_PRESETS[0]

  // The panel may be rebuilt after it was hidden. An old transcript must not be added again.
  useEffect(() => { if (!visible) setVoiceDraft(null) }, [visible])
  const status = audio.speaking
    ? audio.speaking.state === 'loading' ? t.loadingVoice
      : `${t.speaking} · ${audio.speaking.engine === 'ai' ? t.aiVoice : t.deviceVoice}`
    : audio.notice ? t[audio.notice] : ''

  return {
    voiceDraft,
    speakingText: audio.speaking?.text ?? null,
    onSpeakCaption: caption => void audio.speak(caption),
    onStopSpeaking: audio.stop,
    voiceInput: (
      <VoiceInput
        lessonId={lessonId}
        locale={locale}
        signedIn={signedIn}
        visible={visible}
        onStart={audio.stop}
        onTranscript={setVoiceDraft}
        onRequireAuth={onRequireAuth}
      />
    ),
    voiceOutput: (
      <div className={signedIn || status ? 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5 text-xs text-ink-muted' : undefined}>
        {signedIn && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <label className="inline-flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5 shrink-0 text-mentor" aria-hidden="true" />
              <span className="sr-only">{t.readWith}</span>
              <select
                aria-label={t.readWith}
                value={audio.engine}
                onChange={event => audio.chooseEngine(event.target.value === 'device' ? 'device' : 'ai')}
                className="min-h-11 rounded-full bg-transparent px-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                <option value="ai">{t.aiVoice}</option>
                <option value="device">{t.deviceVoice}</option>
              </select>
            </label>
            {audio.engine === 'ai' && (
              <Link
                href="/profile"
                className="inline-flex min-h-11 items-center rounded-full px-2 text-xs text-ink-muted hover:bg-surface-muted hover:text-ink"
                title={locale === 'hi' ? 'प्रोफ़ाइल में आवाज़ बदलें' : 'Change AI tutor voice in Profile'}
              >
                {activePreset.label}
              </Link>
            )}
          </div>
        )}
        <p role="status" data-testid="read-aloud-status" className={status ? 'text-xs font-medium text-ink' : 'sr-only'}>
          {status}
        </p>
      </div>
    ),
  }
}
