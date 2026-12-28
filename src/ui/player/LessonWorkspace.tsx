'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Bot,
  Check,
  ChevronDown,
  ListChecks,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { AuthSession } from '../../learning/contracts/auth'
import type { NodeId } from '../../learning/contracts/common'
import type { BilingualLesson } from '../../learning/contracts/lesson'
import { guestStore, restore, snapshot } from '../../learning/checkpoints'
import { createLessonPlayerState } from '../../learning/player'
import { NetworkCanvas } from '../canvas/network/NetworkCanvas'
import { playSoundCue, setSoundEnabled } from '../canvas/sound'
import { MentorPanel } from '../mentor/MentorPanel'
import { deviceVoice, playDeviceVoice } from '../planner/voice'
import { allowed, stage, update, type Action, type Journey } from './journey'
import { Results, TaskPanel } from './TaskPanel'
import './player.css'

type Props = { lesson: BilingualLesson; courseRevision: number; session?: AuthSession }
function initial(lesson: BilingualLesson): Journey {
  return { state: createLessonPlayerState(lesson), version: 0, views: {}, summary: false }
}

export function LessonWorkspace({ lesson, courseRevision, session = { status: 'guest' } }: Props) {
  const [journey, setJourney] = useState(() => initial(lesson))
  const latest = useRef(journey)
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'incompatible' | 'unsaved' | 'conflict' | 'resumed'
  >('loading')
  const [collapsed, setCollapsed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [sound, setSound] = useState(false)
  const [rightTab, setRightTab] = useState<'task' | 'mentor'>('task')
  const [highlightedNode, setHighlightedNode] = useState<NodeId | null>(null)
  const [authNotice, setAuthNotice] = useState<string | null>(null)
  const restart = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const { state: s, summary } = journey
  const { locale, scene } = s
  const phase = stage(s)
  const steps = lesson.steps
  const index = steps.findIndex((t) => t.id === s.activeStepId)
  const step = steps[index]
  const text = (en: string, hi: string) => (locale === 'hi' ? hi : en)

  useEffect(() => {
    setSoundEnabled(false)
    try {
      const saved = guestStore(localStorage).read(lesson.id)
      if (!saved) setStatus('ready')
      else {
        const result = restore(lesson, courseRevision, saved)
        if (!result) {
          setJourney((j) => ({ ...j, state: { ...j.state, locale: saved.checkpoint.locale } }))
          setStatus('incompatible')
        } else {
          latest.current = result
          setJourney(result)
          setStatus('resumed')
        }
      }
    } catch (e) {
      setStatus(e instanceof DOMException ? 'unsaved' : 'incompatible')
    }
    return () => setSoundEnabled(false)
  }, [lesson, courseRevision])

  useEffect(() => {
    if (!expanded || !canvas.current) return
    const board = canvas.current
    const exit = board.querySelector<HTMLButtonElement>('.lp-expand')
    const header = document.querySelector<HTMLElement>('.topbar')
    const wasInert = header?.inert ?? false
    if (header) header.inert = true
    exit?.focus()
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExpanded(false)
        exit?.focus()
      }
    }
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('keydown', escape)
      if (header) header.inert = wasInert
    }
  }, [expanded])

  function act(action: Action) {
    const previous = latest.current
    const next = update(previous, action)
    if (previous === next) return
    latest.current = next
    setJourney(next)
    if (status === 'resumed') setStatus('ready')
    if (status !== 'conflict') {
      try {
        void guestStore(localStorage)
          .save(snapshot(next.state, courseRevision, next.version), {
            views: next.views,
            summary: next.summary,
          })
          .then((result) => {
            if (!result.ok) setStatus(result.code === 'STALE_VERSION' ? 'conflict' : 'unsaved')
          })
      } catch {
        setStatus('unsaved')
      }
    }
    if (sound && action.type !== 'requestHint') {
      const cue =
        action.type === 'submitPrediction'
          ? next.state.attempts.at(-1)?.correct
            ? 'correct'
            : 'error'
          : next.state.lastRejection
            ? 'error'
            : 'tick'
      playSoundCue(cue)
    }
    if (action.type === 'setLocale' || action.type === 'selectChoice') return
    const nextPhase = stage(next.state)
    if (next.summary || ['predict', 'feedback', 'verify'].includes(nextPhase)) setExpanded(false)
    focusAction.current = action
  }

  // Move focus in the same render as the new task, before another keystroke.
  const focusAction = useRef<Action | null>(null)
  useLayoutEffect(() => {
    const action = focusAction.current
    focusAction.current = null
    if (!action) return
    if (action.type === 'requestHint') {
      document.querySelector<HTMLElement>('.lp-note')?.focus()
      return
    }
    const next = journey
    const nextPhase = stage(next.state)
    const task = document.getElementById('task-title')
    if (next.summary || ['predict', 'feedback', 'verify'].includes(nextPhase)) {
      if (action.type !== 'failure') task?.focus()
    } else if (!next.state.lastRejection && action.type !== 'failure') {
      const target = canvas.current?.querySelector<HTMLElement>(
        '[draggable=true] + button, [data-testid=canvas-accessible-controls] button',
      )
      target?.focus()
      if (action.type === 'goToStep' || action.type === 'retryStep')
        canvas.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [journey])

  async function startOver() {
    restart.current?.close()
    try {
      await guestStore(localStorage).clear(lesson.id)
      setStatus('ready')
    } catch {
      setStatus('unsaved')
    }
    const fresh = initial(lesson)
    fresh.state.locale = locale
    fresh.state.scene = { ...fresh.state.scene, revision: scene.revision + 1 }
    fresh.version = journey.version
    latest.current = fresh
    setJourney(fresh)
    setExpanded(false)
  }

  if (status === 'loading')
    return (
      <main className="lp-message" role="status">
        Opening lesson…
      </main>
    )
  if (status === 'incompatible')
    return (
      <main className="lp-message" lang={locale}>
        <h1>{text('Saved lesson unavailable', 'सेव किया हुआ लेसन नहीं खुल रहा है')}</h1>
        <p>
          {text(
            'This saved version can’t be opened. Your progress is untouched. Starting fresh will replace it.',
            'इस लेसन का पुराना वर्ज़न अब नहीं खुलता। आपने जो किया था, वह अभी भी सेव है। दोबारा शुरू करने पर वह मिट जाएगा।',
          )}
        </p>
        <button className="lp-primary" onClick={startOver}>
          {text('Start fresh', 'शुरू से करें')}
        </button>
      </main>
    )

  return (
    <main className="lp" data-collapsed={collapsed} data-expanded={expanded}>
      <div className="lp-bar" inert={expanded}>
        <button
          className="lp-collapse"
          aria-label={collapsed ? 'Show lesson path' : 'Hide lesson path'}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed(!collapsed)}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </button>
        <h1 lang={locale}>{lesson.title[locale]}</h1>
        <button
          aria-label="Sound effects"
          aria-pressed={sound}
          title={sound ? 'Mute' : 'Enable sound'}
          onClick={() => {
            setSoundEnabled(!sound)
            setSound(!sound)
            if (!sound) playSoundCue('tick')
          }}
        >
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <label className="lp-language">
          <select
            aria-label="Lesson language"
            value={locale}
            onChange={(e) => act({ type: 'setLocale', locale: e.target.value === 'hi' ? 'hi' : 'en' })}
          >
            <option value="en">EN</option>
            <option value="hi">हिंदी</option>
          </select>
          <ChevronDown aria-hidden="true" />
        </label>
        <button aria-label="Start over" title="Start over" onClick={() => restart.current?.showModal()}>
          <RotateCcw />
        </button>
      </div>
      {status !== 'ready' && (
        <div className="lp-notice" lang={locale} role="status">
          {status === 'resumed'
            ? text('Resumed from this device.', 'आपने जहाँ छोड़ा था, वहीं से आगे बढ़ें।')
            : status === 'conflict'
              ? text(
                  'A newer save exists. This tab’s changes are not saved. Reload to open the latest version.',
                  'इस लेसन में नए बदलाव पहले ही सेव हो चुके हैं। इस टैब के बदलाव सेव नहीं हुए। नए बदलाव देखने के लिए पेज रीलोड करें।',
                )
              : text(
                  'Progress can’t be saved in this browser. You can continue in this tab.',
                  'इस ब्राउज़र में आपका काम सेव नहीं हो पा रहा है। आप इसी टैब में आगे बढ़ सकते हैं।',
                )}
        </div>
      )}
      <div className="lp-grid">
        <nav inert={expanded} className="lp-path" aria-label="Lesson path">
          <h2>Lesson path</h2>
          {steps.map((item, i) => {
            const done = s.completedStepIds.includes(item.id)
            const current = !summary && i === index
            return (
              <button
                key={item.id}
                aria-current={current ? 'step' : undefined}
                disabled={!steps.slice(0, i).every((t) => s.completedStepIds.includes(t.id))}
                onClick={() => act({ type: 'goToStep', stepId: item.id })}
              >
                <span className="lp-number">{done ? <Check size={15} aria-label="Completed" /> : i + 1}</span>
                <span>
                  {item.mode}
                  <small lang={locale}>{item.title[locale]}</small>
                </span>
              </button>
            )
          })}
          {s.completedStepIds.length === steps.length && !summary && (
            <button className="lp-link" onClick={() => act({ type: 'summary' })}>
              Results
            </button>
          )}
        </nav>
        {summary ? (
          <Results journey={journey} act={act} />
        ) : (
          <>
            <div ref={canvas} className="lp-board" lang={locale}>
              <button
                className="lp-expand"
                aria-label={expanded ? 'Exit fullscreen' : 'Expand canvas'}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>
              <NetworkCanvas
                key={step.id}
                mode={step.mode}
                scene={scene}
                locale={locale}
                nodeLabels={lesson.nodeLabels}
                allowedIntents={[...allowed(s), 'reset']}
                highlightedNode={highlightedNode}
                lastRejection={s.lastRejection}
                lastTrace={s.lastTrace}
                onIntent={(intent) => {
                  setHighlightedNode(null)
                  act({ type: 'intent', intent })
                }}
              />
            </div>
            <div inert={expanded} className="flex flex-col gap-3">
              <div
                role="tablist"
                aria-label={text('Lesson right panel', 'लेसन पैनल')}
                className="inline-flex w-full rounded-control border border-border bg-surface-muted p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'task'}
                  data-testid="lesson-tab-task"
                  onClick={() => setRightTab('task')}
                  className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold transition-colors ${
                    rightTab === 'task'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <ListChecks size={15} aria-hidden="true" />
                  {text('Lesson task', 'अभ्यास')}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'mentor'}
                  data-testid="lesson-tab-mentor"
                  onClick={() => setRightTab('mentor')}
                  className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold transition-colors ${
                    rightTab === 'mentor'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Bot size={15} aria-hidden="true" />
                  {text('AI Mentor', 'AI मेंटर')}
                </button>
              </div>

              {authNotice && (
                <p role="status" className="rounded-control border border-border bg-surface-selected px-3 py-2 text-xs text-ink">
                  {authNotice}
                </p>
              )}

              {rightTab === 'task' && (
                <TaskPanel
                  key={step.id + phase}
                  journey={journey}
                  act={act}
                  onOpenMentor={() => setRightTab('mentor')}
                />
              )}
              <div className={rightTab === 'mentor' ? '' : 'hidden'}>
                <MentorPanel
                  lessonId={lesson.id}
                  lessonRevision={lesson.revision}
                  stepId={step.id}
                  mode={step.mode}
                  locale={locale}
                  scene={scene}
                  predictionPending={phase === 'predict'}
                  session={session}
                  guidedPrompt={step.guidedPrompt}
                  onHighlightNode={setHighlightedNode}
                  onApplyProposal={(proposal) => {
                    act({ type: 'mentorApply', proposal })
                    if (stage(latest.current.state) === 'predict') {
                      setRightTab('task')
                    }
                  }}
                  onSpeakCaption={({ text: spoken, locale: spokenLocale }) => {
                    const lang = spokenLocale.startsWith('hi') ? 'hi' : 'en'
                    const voice = deviceVoice(lang)
                    if (voice) void playDeviceVoice(spoken, voice)
                  }}
                  onRequireAuth={(reason) => setAuthNotice(reason)}
                />
              </div>
            </div>
          </>
        )}
      </div>
      <dialog lang={locale} className="lp-task" ref={restart} aria-labelledby="restart-title">
        <h2 id="restart-title">{text('Start over?', 'फिर से शुरू करें?')}</h2>
        <p>
          {text(
            'This clears your diagram, predictions and progress for this lesson on this device.',
            'इस डिवाइस से इस लेसन का डायग्राम, आपके जवाब और अब तक का काम मिट जाएँगे।',
          )}
        </p>
        <button className="lp-primary" onClick={() => restart.current?.close()}>
          {text('Keep learning', 'सीखना जारी रखें')}
        </button>
        <button className="lp-link" onClick={startOver}>
          {text('Start over', 'फिर से शुरू करें')}
        </button>
      </dialog>
    </main>
  )
}
