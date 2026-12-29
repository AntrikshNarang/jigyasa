'use client'

import { useEffect, useState } from 'react'
import type { Locale } from '../../learning/contracts/common'
import type { VoiceDraft } from '../../learning/contracts/speech'
import type { MentorVoiceProps } from '../../learning/contracts/ui'
import { VOICE_COPY } from './copy'
import { useReadAloud } from './useReadAloud'
import { VoiceInput } from './VoiceInput'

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
    voiceInput: <VoiceInput lessonId={lessonId} locale={locale} signedIn={signedIn} visible={visible}
      onStart={audio.stop} onTranscript={setVoiceDraft} onRequireAuth={onRequireAuth} />,
    voiceOutput: <div className={signedIn || status ? 'flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted' : undefined}>
      {signedIn && <label className="inline-flex items-center gap-2">
        {t.readWith}
        <select value={audio.engine} onChange={event => audio.chooseEngine(event.target.value === 'device' ? 'device' : 'ai')}
          className="min-h-11 rounded-control border border-border bg-surface px-2 text-xs text-ink">
          <option value="ai">{t.aiVoice}</option>
          <option value="device">{t.deviceVoice}</option>
        </select>
      </label>}
      <p role="status" data-testid="read-aloud-status">{status}</p>
    </div>,
  }
}
