'use client'

import { useEffect, useRef, useState } from 'react'
import { Globe, Loader2, Mic, Square, X } from 'lucide-react'
import type { Locale } from '../../learning/contracts/common'
import type { SpeechLanguageInput, VoiceDraft } from '../../learning/contracts/speech'
import { SPOKEN_LANGUAGE_OPTIONS, VOICE_COPY, type VoiceProblem } from './copy'
import { RECORDING_LIMIT_MS, startRecording, type Recording } from './recorder'
import { requestTranscript } from './transcribe'

type State = 'idle' | 'permission' | 'listening' | 'transcribing'

/** Turns speech into an editable question. It never sends the question itself. */
export function VoiceInput({
  lessonId,
  locale,
  signedIn,
  visible,
  defaultLanguage = 'unknown',
  onStart,
  onTranscript,
  onRequireAuth,
}: {
  lessonId: string
  locale: Locale
  signedIn: boolean
  /** Recording stops when the learner can no longer see it. */
  visible: boolean
  defaultLanguage?: SpeechLanguageInput
  onStart: () => void
  onTranscript: (draft: VoiceDraft) => void
  onRequireAuth: (reason: string) => void
}) {
  const t = VOICE_COPY[locale]
  const [state, setState] = useState<State>('idle')
  const [problem, setProblem] = useState<VoiceProblem | null>(null)
  const [language, setLanguage] = useState<SpeechLanguageInput>(defaultLanguage)
  const [seconds, setSeconds] = useState(0)
  // Each recording has its own token, so a cancelled one can never deliver text later.
  const turn = useRef<AbortController | null>(null)
  const recording = useRef<Recording | null>(null)
  const micButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setLanguage(defaultLanguage)
  }, [defaultLanguage])

  function cancel() {
    turn.current?.abort()
    turn.current = null
    recording.current?.cancel()
    recording.current = null
    setState('idle')
  }

  useEffect(() => { if (!visible) cancel() }, [visible])
  useEffect(() => () => {
    turn.current?.abort()
    recording.current?.cancel()
  }, [])

  useEffect(() => {
    if (state !== 'listening') return
    const started = Date.now()
    setSeconds(0)
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 250)
    return () => clearInterval(timer)
  }, [state])

  async function start() {
    if (!signedIn) return onRequireAuth(t.signIn)
    if (turn.current) return
    const current = new AbortController()
    turn.current = current
    const finish = (next: VoiceProblem | null) => {
      turn.current = null
      recording.current = null
      setProblem(next)
      setState('idle')
    }
    onStart()
    setProblem(null)
    setState('permission')
    const started = await startRecording(() => current.signal.aborted)
    if (current.signal.aborted) {
      if (typeof started !== 'string') started.cancel()
      return
    }
    if (typeof started === 'string') return finish(started)
    recording.current = started
    setState('listening')
    const recorded = await started.result
    if (current.signal.aborted) return
    if (!recorded.ok) return finish(recorded.error)
    recording.current = null
    setState('transcribing')
    const draft = await requestTranscript(recorded.audio, language, lessonId, current.signal)
    if (current.signal.aborted) return
    if (typeof draft === 'string') return finish(draft)
    finish(null)
    onTranscript(draft)
  }

  const clock = (value: number) => `0:${String(value).padStart(2, '0')}`
  const busy = state !== 'idle'
  const statusText =
    state === 'permission'
      ? t.permission
      : state === 'listening'
        ? t.listening
        : state === 'transcribing'
          ? t.transcribing
          : problem
            ? t.problems[problem]
            : ''

  return (
    <div
      data-testid="voice-input"
      data-state={state}
      className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
    >
      {!busy && (
        <>
          <button
            ref={micButton}
            type="button"
            onClick={() => void start()}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-muted px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-selected"
          >
            <Mic className="h-4 w-4 text-mentor" aria-hidden="true" />
            <span>{t.speak}</span>
          </button>
          <span className="relative inline-flex w-[92px] shrink-0 items-center">
            <Globe
              className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-ink-muted"
              aria-hidden="true"
            />
            <select
              aria-label={t.spokenLanguage}
              title={t.spokenLanguage}
              value={language}
              onChange={event => setLanguage(event.target.value as SpeechLanguageInput)}
              className="min-h-11 w-full truncate rounded-full border border-transparent bg-transparent pl-6 pr-1 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <option value="unknown">{t.auto}</option>
              {SPOKEN_LANGUAGE_OPTIONS.map(opt => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>
          </span>
        </>
      )}

      {busy && (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 rounded-control bg-surface-selected/70 px-2.5 py-1">
          {state === 'listening' ? (
            <span className="voice-wave shrink-0 text-mentor" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
            </span>
          ) : (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-mentor" aria-hidden="true" />
          )}

          <p role="status" className="min-w-0 text-xs font-semibold text-ink">
            {statusText}
          </p>

          {state === 'listening' && (
            <span aria-hidden="true" className="font-mono text-xs tabular-nums text-ink-muted">
              {clock(seconds)} / {clock(Math.ceil(RECORDING_LIMIT_MS / 1000))}
            </span>
          )}

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {state === 'listening' && (
              <button
                type="button"
                autoFocus
                onClick={() => recording.current?.stop()}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                {t.finish}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                cancel()
                requestAnimationFrame(() => micButton.current?.focus())
              }}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {t.cancel}
            </button>
          </div>
        </div>
      )}

      {!busy && (
        <p role="status" className={problem ? 'w-full px-1 pt-0.5 text-xs text-offline' : 'sr-only'}>
          {statusText}
        </p>
      )}
    </div>
  )
}
