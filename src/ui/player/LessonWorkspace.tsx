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
import type { BilingualLesson, CheckpointV1 } from '../../learning/contracts/lesson'
import { claimGuestProgress, learnerStore, restore, snapshot } from '../../learning/checkpoints'
import { createLessonPlayerState } from '../../learning/player'
import { NetworkCanvas } from '../canvas/network/NetworkCanvas'
import { emitLearningToast } from '../canvas/FeedbackToast'
import { playSoundCue, setSoundEnabled } from '../canvas/sound'
import { MentorPanel } from '../mentor/MentorPanel'
import { SignInGate } from '../auth/SignInGate'
import { LiveAllowanceStrip } from '../usage/LiveAllowanceStrip'
import { useLessonVoice } from '../voice/useLessonVoice'
import { useReadAloud } from '../voice/useReadAloud'
import { createProgressSaver, type ProgressSaver, type SaveStatus } from '../progressSaver'
import { allowed, stage, update, type Action, type Journey } from './journey'
import { Results, TaskPanel } from './TaskPanel'
import './player.css'

type Props = {
  lesson: BilingualLesson
  courseRevision: number
  session?: AuthSession
  signInAvailable?: boolean
}
function initial(lesson: BilingualLesson): Journey {
  return { state: createLessonPlayerState(lesson), version: 0, views: {}, summary: false }
}

export function LessonWorkspace({
  lesson,
  courseRevision,
  session = { status: 'guest' },
  signInAvailable = false,
}: Props) {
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
  const [signInGate, setSignInGate] = useState<{ open: boolean; reason: string; draft?: string }>({
    open: false,
    reason: '',
  })
  const [cloudConflict, setCloudConflict] = useState<{
    local: Journey
    localUpdatedAt: string
    cloud: Journey
    cloudUpdatedAt: string
  } | null>(null)
  const saver = useRef<ProgressSaver | null>(null)
  const [accountSave, setAccountSave] = useState<SaveStatus>('saved')
  const isRealAuthenticated =
    session.status === 'authenticated' && !session.userId.startsWith('local-dev')
  const ownerId = isRealAuthenticated ? session.userId : null
  const restart = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const { state: s, summary } = journey
  const { locale, scene } = s
  const phase = stage(s)
  const steps = lesson.steps
  const index = steps.findIndex((t) => t.id === s.activeStepId)
  const step = steps[index]
  const text = (en: string, hi: string) => (locale === 'hi' ? hi : en)

  function requireAuth(reason: string) {
    if (!signInAvailable) return setAuthNotice(reason)
    let savedDraft: string | undefined
    try {
      savedDraft = sessionStorage.getItem(`jigyasa.mentor.draft.${lesson.id}`) ?? undefined
    } catch {
      savedDraft = undefined
    }
    setSignInGate({ open: true, reason, draft: savedDraft })
  }
  const voice = useLessonVoice({
    lessonId: lesson.id,
    locale,
    signedIn: session.status === 'authenticated',
    visible: rightTab === 'mentor' && !expanded && !summary,
    onRequireAuth: requireAuth,
  })
  const taskAudio = useReadAloud({
    lessonId: lesson.id,
    signedIn: session.status === 'authenticated',
    visible: rightTab === 'task' && !expanded && !summary,
  })

  useEffect(() => {
    setSoundEnabled(false)
    let localJourney: Journey | null = null
    let localUpdatedAt = ''
    try {
      if (ownerId) claimGuestProgress(localStorage, ownerId, lesson.id)
      const saved = learnerStore(localStorage, ownerId).read(lesson.id)
      if (!saved) setStatus('ready')
      else {
        const result = restore(lesson, courseRevision, saved)
        if (!result) {
          setJourney((j) => ({ ...j, state: { ...j.state, locale: saved.checkpoint.locale } }))
          setStatus('incompatible')
        } else {
          localJourney = result
          localUpdatedAt = saved.checkpoint.updatedAt
          latest.current = result
          setJourney(result)
          setStatus('resumed')
        }
      }
    } catch (e) {
      setStatus(e instanceof DOMException ? 'unsaved' : 'incompatible')
    }

    // Strictly skip any cloud checkpoint fetch for guests (keeps guest E2E at 0 /api/* requests!)
    if (!isRealAuthenticated) {
      return () => setSoundEnabled(false)
    }

    const account = createProgressSaver({
      url: `/api/progress/checkpoints/${encodeURIComponent(lesson.id)}`,
      method: 'PUT',
      delayMs: 400,
      onStatus: setAccountSave,
    })
    saver.current = account
    let cancelled = false
    async function syncFromCloud() {
      try {
        const res = await fetch(`/api/progress/checkpoints/${encodeURIComponent(lesson.id)}`)
        if (!res.ok || cancelled) return
        const data = (await res.json()) as {
          ok: boolean
          checkpoint?: {
            checkpoint: CheckpointV1
            details?: { views: Record<string, unknown>; summary: boolean }
            updatedAt: string
          } | null
        }
        if (!data.ok || cancelled) return
        const cloudRow = data.checkpoint
        if (!cloudRow) {
          // Only local progress exists -> upload seamlessly to account
          if (localJourney) {
            // The learner may have continued while the account copy was loading.
            const now = latest.current
            account.save({
              checkpoint: snapshot(now.state, courseRevision, now.version),
              details: { views: now.views, summary: now.summary },
              totalSteps: lesson.steps.length,
            })
          }
          return
        }

        const cloudRestored = restore(lesson, courseRevision, {
          checkpoint: cloudRow.checkpoint,
          details: cloudRow.details as Parameters<typeof restore>[2]['details'],
        })
        if (!cloudRestored || cancelled) return

        if (!localJourney) {
          latest.current = cloudRestored
          setJourney(cloudRestored)
          setStatus('resumed')
          try {
            await learnerStore(localStorage, ownerId).clear(lesson.id)
            await learnerStore(localStorage, ownerId).save(
              snapshot(cloudRestored.state, courseRevision, cloudRestored.version),
              { views: cloudRestored.views, summary: cloudRestored.summary },
            )
          } catch {
            // Ignore local storage errors
          }
          return
        }

        const differs =
          localJourney.state.activeStepId !== cloudRestored.state.activeStepId ||
          localJourney.state.completedStepIds.length !== cloudRestored.state.completedStepIds.length ||
          localJourney.state.attempts.length !== cloudRestored.state.attempts.length

        if (!differs && cloudRestored.version > localJourney.version) {
          // Same milestone, but the account copy is newer. Later saves must build on its version.
          latest.current = { ...latest.current, version: Math.max(latest.current.version, cloudRestored.version) }
          setJourney(latest.current)
        }
        if (differs) {
          setCloudConflict({
            local: localJourney,
            localUpdatedAt,
            cloud: cloudRestored,
            cloudUpdatedAt: cloudRow.updatedAt,
          })
        }
      } catch {
        // Offline or migrations not applied yet — stay smoothly on local storage
      }
    }
    void syncFromCloud()
    return () => {
      cancelled = true
      saver.current = null
      account.close()
      setSoundEnabled(false)
    }
  }, [lesson, courseRevision, isRealAuthenticated, ownerId])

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
      const snap = snapshot(next.state, courseRevision, next.version)
      try {
        void learnerStore(localStorage, ownerId)
          .save(snap, {
            views: next.views,
            summary: next.summary,
          })
          .then((result) => {
            if (!result.ok) setStatus(result.code === 'STALE_VERSION' ? 'conflict' : 'unsaved')
          })
      } catch {
        setStatus('unsaved')
      }

      if (isRealAuthenticated && !cloudConflict) {
        saver.current?.save({
          checkpoint: snap,
          details: { views: next.views, summary: next.summary },
          totalSteps: lesson.steps.length,
        })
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
      await learnerStore(localStorage, ownerId).clear(lesson.id)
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
      <main className="lp" role="status" aria-label="Opening lesson">
        <span className="sr-only">Opening lesson…</span>
        <div className="lp-bar">
          <div className="h-6 w-64 animate-pulse rounded bg-surface-muted" />
        </div>
        <div className="lp-grid">
          <div className="hidden space-y-2.5 lg:block">
            {[0, 1, 2].map(i => (
              <div key={i} className="h-14 w-full animate-pulse rounded-control bg-surface-muted" />
            ))}
          </div>
          <div className="h-[440px] w-full animate-pulse rounded-card border border-border bg-surface" />
          <div className="space-y-3 rounded-card border border-border bg-surface p-5">
            <div className="h-6 w-3/4 animate-pulse rounded bg-surface-muted" />
            <div className="h-4 w-full animate-pulse rounded bg-surface-muted" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-surface-muted" />
            <div className="mt-4 h-11 w-full animate-pulse rounded-control bg-surface-muted" />
          </div>
        </div>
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
        <span
          aria-label={text(`${s.completedStepIds.length} of ${steps.length} steps completed`, `${steps.length} में से ${s.completedStepIds.length} चरण पूरे`)}
          className="hidden items-center rounded-full bg-surface-muted px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-ink-muted sm:inline-flex"
        >
          {s.completedStepIds.length}/{steps.length}
        </span>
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
      {accountSave !== 'saved' && status !== 'conflict' && (
        <div className="lp-notice flex flex-wrap items-center gap-x-3 gap-y-1" lang={locale} role="status" data-testid="account-save-notice">
          <span>
            {accountSave === 'conflict'
              ? text(
                  'Your account has newer progress for this lesson. Reload to choose which to keep.',
                  'आपके खाते में इस लेसन की नई प्रगति है। पेज रीलोड करके चुनें कि कौन-सी रखनी है।',
                )
              : text(
                  'Couldn’t save to your account. Your work is still on this device.',
                  'आपके खाते में सेव नहीं हो पाया। आपका काम इस डिवाइस पर सुरक्षित है।',
                )}
          </span>
          {accountSave === 'failed' && (
            <button type="button" className="min-h-11 font-semibold underline" onClick={() => void saver.current?.flush()}>
              {text('Try again', 'फिर से कोशिश करें')}
            </button>
          )}
        </div>
      )}
      <LiveAllowanceStrip session={session} locale={locale} className="mb-5" />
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
                  speakingTask={Boolean(taskAudio.speaking)}
                  onToggleSpeakTask={(spokenText) => {
                    if (taskAudio.speaking) {
                      taskAudio.stop()
                    } else {
                      void taskAudio.speak({
                        text: spokenText,
                        locale: locale === 'hi' ? 'hi-IN' : 'en-IN',
                        scriptRevision: `${lesson.id}-${step.id}-${phase}`,
                        scope: 'public',
                      })
                    }
                  }}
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
                  onRequireAuth={requireAuth}
                  {...voice}
                />
              </div>
            </div>
          </>
        )}
      </div>
      <SignInGate
        open={signInGate.open}
        reason={signInGate.reason}
        returnTo={`/lessons/${lesson.id}`}
        unsentDraftPreview={signInGate.draft}
        onCancel={() => setSignInGate(prev => ({ ...prev, open: false }))}
        onContinueFree={() => setSignInGate(prev => ({ ...prev, open: false }))}
      />
      {cloudConflict && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-conflict-title"
          data-testid="checkpoint-conflict-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-card border border-border bg-surface p-6 text-ink shadow-xl">
            <h2 id="cloud-conflict-title" className="font-display text-2xl font-medium text-ink">
              {text('Choose which progress to keep', 'कौन-सी प्रगति रखें?')}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              {text(
                'This device and your Google account both have saved progress for this lesson. Nothing was overwritten.',
                'इस डिवाइस और आपके खाते दोनों में इस लेसन की प्रगति सेव है। कुछ भी बदला नहीं गया है।',
              )}
            </p>
            <div className="mt-4 grid gap-2.5 text-xs">
              <div className="rounded-control border border-border bg-page p-3">
                <strong className="block text-ink">{text('Account (Cloud)', 'खाता (क्लाउड)')}</strong>
                <span className="text-ink-muted">
                  {cloudConflict.cloud.state.completedStepIds.length}/{lesson.steps.length}{' '}
                  {text('steps completed', 'चरण पूरे')}
                </span>
              </div>
              <div className="rounded-control border border-border bg-page p-3">
                <strong className="block text-ink">{text('This device', 'यह डिवाइस')}</strong>
                <span className="text-ink-muted">
                  {cloudConflict.local.state.completedStepIds.length}/{lesson.steps.length}{' '}
                  {text('steps completed', 'चरण पूरे')}
                </span>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                type="button"
                data-testid="conflict-keep-cloud"
                onClick={async () => {
                  const chosen = cloudConflict.cloud
                  setCloudConflict(null)
                  latest.current = chosen
                  setJourney(chosen)
                  try {
                    await learnerStore(localStorage, ownerId).clear(lesson.id)
                    await learnerStore(localStorage, ownerId).save(
                      snapshot(chosen.state, courseRevision, chosen.version),
                      { views: chosen.views, summary: chosen.summary },
                    )
                  } catch {
                    // Ignore local storage issues
                  }
                  emitLearningToast({
                    tone: 'success',
                    title: text('Restored account progress', 'खाते की प्रगति लागू हुई'),
                  })
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
              >
                {text('Keep account progress', 'खाते की प्रगति रखें')}
              </button>
              <button
                type="button"
                data-testid="conflict-keep-local"
                onClick={async () => {
                  const chosen = cloudConflict.local
                  const bumpedVersion = Math.max(chosen.version, cloudConflict.cloud.version + 1)
                  const nextLocal: Journey = { ...chosen, version: bumpedVersion }
                  setCloudConflict(null)
                  latest.current = nextLocal
                  setJourney(nextLocal)
                  const snap = snapshot(nextLocal.state, courseRevision, bumpedVersion)
                  try {
                    await learnerStore(localStorage, ownerId).clear(lesson.id)
                    await learnerStore(localStorage, ownerId).save(snap, {
                      views: nextLocal.views,
                      summary: nextLocal.summary,
                    })
                  } catch {
                    // Ignore
                  }
                  saver.current?.save({
                    checkpoint: snap,
                    details: { views: nextLocal.views, summary: nextLocal.summary },
                    totalSteps: lesson.steps.length,
                    forceOverwrite: true,
                  })
                  void saver.current?.flush()
                  emitLearningToast({
                    tone: 'success',
                    title: text('Synced this device to account', 'इस डिवाइस की प्रगति सेव हुई'),
                  })
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-control border border-border bg-page px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                {text('Use this device', 'इस डिवाइस की प्रगति रखें')}
              </button>
            </div>
          </div>
        </div>
      )}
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
