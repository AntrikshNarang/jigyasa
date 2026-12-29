'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Lightbulb,
  ListChecks,
  Maximize2,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { AuthSession } from '../../learning/contracts/auth'
import type { Locale } from '../../learning/contracts/common'
import type { ExpandedSection } from '../../learning/contracts/course'
import { SkillCheckpointV1Schema, type SkillCheckpointV1 } from '../../learning/contracts/lesson'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { GUIDED_SKILL_LESSONS, type GuidedSkillLesson } from '../../learning/guided-skills'
import { playSoundCue, setSoundEnabled } from '../canvas/sound'
import { SignInGate } from '../auth/SignInGate'
import { SectionMentor } from '../planner/SectionMentor'
import { createProgressSaver, type ProgressSaver, type SaveStatus } from '../progressSaver'
import { LiveAllowanceStrip } from '../usage/LiveAllowanceStrip'
import { useReadAloud } from '../voice/useReadAloud'
import { GuidedFractionBoard } from './GuidedFractionBoard'
import { GuidedMotionBoard } from './GuidedMotionBoard'
import './player.css'

interface AttemptRecord {
  stepId: string
  choice: string
  correct: boolean
  submittedAt: string
}

interface SkillJourneyState {
  locale: Locale
  activeStepId: string
  completedStepIds: string[]
  attempts: AttemptRecord[]
  hintsUsed: number
  summary: boolean
  version: number
}

function storageKey(lessonId: string, ownerId: string | null): string {
  return ownerId
    ? `jigyasa.progress.v1.${ownerId}.${lessonId}`
    : `jigyasa.progress.v1.${lessonId}`
}

function makeInitialState(lesson: GuidedSkillLesson, locale: Locale = 'en'): SkillJourneyState {
  return {
    locale,
    activeStepId: lesson.steps[0].id,
    completedStepIds: [],
    attempts: [],
    hintsUsed: 0,
    summary: false,
    version: 0,
  }
}

function toCheckpoint(lesson: GuidedSkillLesson, s: SkillJourneyState): SkillCheckpointV1 {
  return {
    schemaVersion: 1,
    kind: 'skill',
    courseId: lesson.courseId,
    courseRevision: lesson.courseRevision,
    lessonId: lesson.id,
    lessonRevision: lesson.revision,
    locale: s.locale,
    activeStepId: s.activeStepId,
    completedStepIds: s.completedStepIds,
    attempts: s.attempts.slice(-40),
    hintsUsed: s.hintsUsed,
    checkpointVersion: s.version,
    updatedAt: new Date().toISOString(),
  }
}

export function GuidedSkillWorkspace({
  lesson,
  session = { status: 'guest' },
  signInAvailable = false,
}: {
  lesson: GuidedSkillLesson
  session?: AuthSession
  signInAvailable?: boolean
}) {
  const isRealAuthenticated =
    session.status === 'authenticated' && !session.userId.startsWith('local-dev')
  const ownerId = isRealAuthenticated ? session.userId : null

  const [state, setState] = useState<SkillJourneyState>(() => makeInitialState(lesson))
  const [hydrated, setHydrated] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [sound, setSound] = useState(false)
  const [rightTab, setRightTab] = useState<'task' | 'mentor'>('task')
  const [draftChoice, setDraftChoice] = useState<string | null>(null)
  const [showHint, setShowHint] = useState(false)
  const [stepInteracted, setStepInteracted] = useState(false)
  const [signInGate, setSignInGate] = useState<{ open: boolean; reason: string }>({
    open: false,
    reason: '',
  })
  const restartDialog = useRef<HTMLDialogElement>(null)
  const saverRef = useRef<ProgressSaver | null>(null)
  const [accountSave, setAccountSave] = useState<SaveStatus>('saved')

  const { locale, activeStepId, completedStepIds, attempts, summary } = state
  const text = (en: string, hi: string) => (locale === 'hi' ? hi : en)
  const stepIndex = Math.max(0, lesson.steps.findIndex(s => s.id === activeStepId))
  const step = lesson.steps[stepIndex]
  const nextStep = lesson.steps[stepIndex + 1] ?? null
  const stepAttempts = attempts.filter(a => a.stepId === step.id)
  const lastAttempt = stepAttempts.at(-1) ?? null
  const stepCompleted = completedStepIds.includes(step.id)
  const predictionSolved = Boolean(step.prediction && lastAttempt?.correct)
  const isStepDone = step.prediction ? predictionSolved || stepCompleted : stepCompleted

  const taskAudio = useReadAloud({
    lessonId: lesson.id,
    signedIn: session.status === 'authenticated',
    visible: rightTab === 'task' && !expanded && !summary,
  })

  // Restore local + cloud checkpoint (0 /api/* requests for guests!)
  useEffect(() => {
    setSoundEnabled(false)
    let localLoaded: SkillJourneyState | null = null
    try {
      const raw = localStorage.getItem(storageKey(lesson.id, ownerId))
        ?? (ownerId ? localStorage.getItem(storageKey(lesson.id, null)) : null)
      if (raw) {
        const parsed = SkillCheckpointV1Schema.safeParse(JSON.parse(raw))
        if (parsed.success && parsed.data.lessonId === lesson.id) {
          localLoaded = {
            locale: parsed.data.locale,
            activeStepId: lesson.steps.some(s => s.id === parsed.data.activeStepId)
              ? parsed.data.activeStepId
              : lesson.steps[0].id,
            completedStepIds: parsed.data.completedStepIds,
            attempts: parsed.data.attempts,
            hintsUsed: parsed.data.hintsUsed,
            summary: parsed.data.completedStepIds.length >= lesson.steps.length,
            version: parsed.data.checkpointVersion,
          }
          setState(localLoaded)
        }
      }
    } catch {
      // Ignore storage failures
    }
    setHydrated(true)

    if (!isRealAuthenticated) {
      return () => setSoundEnabled(false)
    }

    const accountSaver = createProgressSaver({
      url: `/api/progress/checkpoints/${encodeURIComponent(lesson.id)}`,
      method: 'PUT',
      delayMs: 400,
      onStatus: setAccountSave,
    })
    saverRef.current = accountSaver

    let cancelled = false
    async function loadCloud() {
      try {
        const res = await fetch(`/api/progress/checkpoints/${encodeURIComponent(lesson.id)}`)
        if (!res.ok || cancelled) return
        const data = (await res.json()) as { ok: boolean; checkpoint?: { checkpoint?: unknown } | null }
        if (!data.ok || !data.checkpoint?.checkpoint || cancelled) return
        const parsed = SkillCheckpointV1Schema.safeParse(data.checkpoint.checkpoint)
        if (!parsed.success) return
        if (!localLoaded || parsed.data.completedStepIds.length > localLoaded.completedStepIds.length) {
          const restored: SkillJourneyState = {
            locale: parsed.data.locale,
            activeStepId: lesson.steps.some(s => s.id === parsed.data.activeStepId)
              ? parsed.data.activeStepId
              : lesson.steps[0].id,
            completedStepIds: parsed.data.completedStepIds,
            attempts: parsed.data.attempts,
            hintsUsed: parsed.data.hintsUsed,
            summary: parsed.data.completedStepIds.length >= lesson.steps.length,
            version: parsed.data.checkpointVersion,
          }
          setState(restored)
        }
      } catch {
        // Offline / pre-migration
      }
    }
    void loadCloud()

    return () => {
      cancelled = true
      saverRef.current = null
      accountSaver.close()
      setSoundEnabled(false)
    }
  }, [lesson, ownerId, isRealAuthenticated])

  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [expanded])

  // Reset transient UI state when switching steps
  useEffect(() => {
    setDraftChoice(null)
    setShowHint(false)
    setStepInteracted(false)
    taskAudio.stop()
  }, [activeStepId, taskAudio.stop])

  function commit(updater: (prev: SkillJourneyState) => SkillJourneyState) {
    setState(prev => {
      const nextBase = updater(prev)
      if (nextBase === prev) return prev
      const next: SkillJourneyState = { ...nextBase, version: prev.version + 1 }
      const cp = toCheckpoint(lesson, next)
      try {
        localStorage.setItem(storageKey(lesson.id, ownerId), JSON.stringify(cp))
      } catch {
        // Ignore storage errors
      }
      if (isRealAuthenticated) {
        saverRef.current?.save({
          checkpoint: cp,
          details: { views: {}, summary: next.summary },
          totalSteps: lesson.steps.length,
        })
      }
      return next
    })
  }

  function handleSelectStep(stepId: string) {
    const idx = lesson.steps.findIndex(s => s.id === stepId)
    if (idx < 0) return
    const unlocked = lesson.steps.slice(0, idx).every(s => completedStepIds.includes(s.id))
    if (!unlocked) return
    commit(prev => ({ ...prev, activeStepId: stepId, summary: false }))
  }

  function handlePredictionSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!step.prediction || !draftChoice) return
    const correct = draftChoice === step.prediction.correct
    if (sound) playSoundCue(correct ? 'correct' : 'error')
    commit(prev => ({
      ...prev,
      attempts: [
        ...prev.attempts,
        {
          stepId: step.id,
          choice: draftChoice,
          correct,
          submittedAt: new Date().toISOString(),
        },
      ],
      completedStepIds:
        correct && !prev.completedStepIds.includes(step.id)
          ? [...prev.completedStepIds, step.id]
          : prev.completedStepIds,
    }))
  }

  function handleBuildPassed() {
    commit(prev => ({
      ...prev,
      completedStepIds: prev.completedStepIds.includes(step.id)
        ? prev.completedStepIds
        : [...prev.completedStepIds, step.id],
    }))
  }

  function handleStartOver() {
    restartDialog.current?.close()
    try {
      localStorage.removeItem(storageKey(lesson.id, ownerId))
    } catch {
      // Ignore
    }
    const fresh = makeInitialState(lesson, locale)
    setState({ ...fresh, version: state.version + 1 })
    setDraftChoice(null)
    setShowHint(false)
    setExpanded(false)
  }

  // Synthesize an ExpandedSection view so the unified Voice SectionMentor works seamlessly here!
  const mentorSection = useMemo<ExpandedSection>(() => {
    const pred = step.prediction
    return {
      objectiveId: step.id,
      title: step.title[locale],
      locale,
      activityId: 'concept-check',
      formatLabel: lesson.kind === 'fractions' ? 'Visual Fractions' : 'Speed & Motion',
      instruction: `${step.instruction[locale]} ${lesson.howItWorks[locale]}`.slice(0, 650),
      predictionQuestion: pred ? pred.question[locale] : step.title[locale],
      options: pred
        ? pred.options.map(o => ({ id: o.id, label: o.label[locale] }))
        : [
            { id: 'done', label: text('Match the visual target', 'दृश्य लक्ष्य पूरा करें') },
            { id: 'retry', label: text('Keep adjusting', 'फिर से समायोजित करें') },
            { id: 'reset', label: text('Reset and try again', 'रीसेट करके फिर कोशिश करें') },
          ],
      correctOptionId: pred ? pred.correct : 'done',
      explanation: pred ? pred.explanation[locale] : lesson.howItWorks[locale],
      hints: [step.hint[locale]],
    }
  }, [step, locale, lesson.howItWorks, lesson.kind])

  const readAloudText = [
    step.title[locale],
    isStepDone && step.prediction
      ? step.prediction.explanation[locale]
      : step.instruction[locale],
  ]
    .filter(Boolean)
    .join('. ')
    .slice(0, 290)

  const otherGuidedLessons = [
    {
      id: 'lb-health',
      title: { en: 'Load balancing & failover', hi: 'लोड बैलेंसिंग और फेलओवर' },
      minutes: 10,
    },
    ...GUIDED_SKILL_LESSONS.filter(l => l.id !== lesson.id).map(l => ({
      id: l.id,
      title: l.title,
      minutes: l.estimatedMinutes,
    })),
  ]

  if (!hydrated) {
    return (
      <main className="lp" role="status" aria-label="Opening lesson">
        <div className="lp-bar">
          <div className="h-6 w-64 animate-pulse rounded bg-surface-muted" />
        </div>
        <div className="lp-grid">
          <div className="hidden space-y-2.5 lg:block">
            {[0, 1, 2].map(i => (
              <div key={i} className="h-14 w-full animate-pulse rounded-control bg-surface-muted" />
            ))}
          </div>
          <div className="h-[380px] w-full animate-pulse rounded-card border border-border bg-surface" />
          <div className="h-[380px] w-full animate-pulse rounded-card border border-border bg-surface" />
        </div>
      </main>
    )
  }

  return (
    <main className="lp" data-collapsed={collapsed} data-expanded={expanded} data-testid={`guided-lesson-${lesson.id}`}>
      {/* Header Bar */}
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
          aria-label={text(`${completedStepIds.length} of ${lesson.steps.length} steps completed`, `${lesson.steps.length} में से ${completedStepIds.length} चरण पूरे`)}
          className="hidden items-center rounded-full bg-surface-muted px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-ink-muted sm:inline-flex"
        >
          {completedStepIds.length}/{lesson.steps.length}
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
            onChange={e => commit(prev => ({ ...prev, locale: e.target.value === 'hi' ? 'hi' : 'en' }))}
          >
            <option value="en">EN</option>
            <option value="hi">हिंदी</option>
          </select>
          <ChevronDown aria-hidden="true" />
        </label>
        <button aria-label="Start over" title="Start over" onClick={() => restartDialog.current?.showModal()}>
          <RotateCcw />
        </button>
      </div>

      {accountSave !== 'saved' && (
        <div className="lp-notice flex flex-wrap items-center gap-x-3 gap-y-1" lang={locale} role="status">
          <span>
            {text(
              'Couldn’t save to your account. Your work is still on this device.',
              'आपके खाते में सेव नहीं हो पाया। आपका काम इस डिवाइस पर सुरक्षित है।',
            )}
          </span>
          {accountSave === 'failed' && (
            <button type="button" className="min-h-11 font-semibold underline" onClick={() => void saverRef.current?.flush()}>
              {text('Try again', 'फिर से कोशिश करें')}
            </button>
          )}
        </div>
      )}
      <LiveAllowanceStrip session={session} locale={locale} className="mb-5" />

      <div className="lp-grid">
        {/* Left Step Path */}
        <nav inert={expanded} className="lp-path" aria-label="Lesson path">
          <h2>{text('Lesson path', 'लेसन चरण')}</h2>
          {lesson.steps.map((item, idx) => {
            const done = completedStepIds.includes(item.id)
            const current = !summary && idx === stepIndex
            const locked = !lesson.steps.slice(0, idx).every(prev => completedStepIds.includes(prev.id))
            return (
              <button
                key={item.id}
                aria-current={current ? 'step' : undefined}
                disabled={locked}
                onClick={() => handleSelectStep(item.id)}
              >
                <span className="lp-number">
                  {done ? <Check size={15} aria-label="Completed" /> : idx + 1}
                </span>
                <span>
                  {item.modeLabel[locale]}
                  <small lang={locale}>{item.title[locale]}</small>
                </span>
              </button>
            )
          })}
          {completedStepIds.length === lesson.steps.length && !summary && (
            <button className="lp-link" onClick={() => commit(prev => ({ ...prev, summary: true }))}>
              {text('Results', 'नतीजे')}
            </button>
          )}
        </nav>

        {/* Completion Screen OR Interactive Workspace */}
        {summary ? (
          <article className="lp-task lp-results" lang={locale}>
            <CheckCircle2 size={34} className="text-healthy" />
            <h2 tabIndex={-1} id="task-title">
              {text('Lesson complete', 'लेसन पूरा हुआ')}
            </h2>
            <p>{lesson.summaryText[locale]}</p>
            <p>
              {text('Steps completed', 'पूरे किए गए चरण')}{' '}
              <b>
                {completedStepIds.length}/{lesson.steps.length}
              </b>
              {' · '}
              {text('Hints used', 'हिंट लिए')} <b>{state.hintsUsed}</b>
            </p>
            {lesson.steps.map(item => (
              <button
                key={item.id}
                className="lp-review"
                onClick={() => handleSelectStep(item.id)}
              >
                <span>
                  {item.title[locale]}
                  <small>{text('Completed · Revisit step', 'पूरा हुआ · फिर से देखें')}</small>
                </span>
                <ArrowRight size={17} />
              </button>
            ))}

            <div className="mt-4 border-t border-border pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {text('Try another guided simulator', 'एक और इंटरैक्टिव लेसन आज़माएँ')}
              </p>
              {otherGuidedLessons.map(other => (
                <Link key={other.id} href={APP_ROUTES.lesson(other.id)} className="lp-review">
                  <span>
                    {other.title[locale]}
                    <small>
                      {other.minutes} min · {text('Interactive guided lesson', 'इंटरैक्टिव गाइडेड लेसन')}
                    </small>
                  </span>
                  <ArrowRight size={17} />
                </Link>
              ))}
            </div>

            <Link href={APP_ROUTES.lab} className="lp-review mt-2">
              <span>
                {text('Explore all 9 Visual Labs & Open Sandbox', 'सभी 9 विज़ुअल लैब और ओपन सैंडबॉक्स आज़माएँ')}
                <small>
                  {text('Build custom flows or generate a tailored course on any topic', 'कस्टम फ़्लो बनाएँ या किसी भी विषय पर कोर्स तैयार करें')}
                </small>
              </span>
              <ArrowRight size={17} />
            </Link>
          </article>
        ) : (
          <>
            {/* Center Interactive Simulator */}
            <div className="lp-board" lang={locale}>
              <button
                className="lp-expand"
                aria-label={expanded ? 'Exit fullscreen' : 'Expand canvas'}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>
              {step.config.kind === 'fractions' ? (
                <GuidedFractionBoard
                  config={step.config}
                  locale={locale}
                  revealed={isStepDone}
                  onInteracted={() => setStepInteracted(true)}
                  onBuildPassed={handleBuildPassed}
                />
              ) : (
                <GuidedMotionBoard
                  config={step.config}
                  locale={locale}
                  revealed={isStepDone}
                  onInteracted={() => setStepInteracted(true)}
                  onBuildPassed={handleBuildPassed}
                />
              )}
            </div>

            {/* Right Column: Lesson Task + Voice AI Mentor */}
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
                    rightTab === 'task' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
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
                    rightTab === 'mentor' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Bot size={15} aria-hidden="true" />
                  {text('AI Mentor', 'AI मेंटर')}
                </button>
              </div>

              {rightTab === 'task' && (
                <article className="lp-task" lang={locale}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="lp-kicker" lang="en">
                      {step.modeLabel.en} · {stepIndex + 1} / {lesson.steps.length}
                    </div>
                    <button
                      type="button"
                      className="lp-listen inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
                      aria-label={
                        taskAudio.speaking
                          ? text('Stop reading lesson step', 'लेसन सुनना रोकें')
                          : text('Listen to this lesson step', 'यह चरण सुनें')
                      }
                      onClick={() => {
                        if (taskAudio.speaking) {
                          taskAudio.stop()
                        } else {
                          void taskAudio.speak({
                            text: readAloudText,
                            locale: locale === 'hi' ? 'hi-IN' : 'en-IN',
                            scriptRevision: `${lesson.id}-${step.id}`,
                            scope: 'public',
                          })
                        }
                      }}
                    >
                      {taskAudio.speaking ? (
                        <Square className="h-3 w-3 fill-current text-mentor" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5 text-mentor" aria-hidden="true" />
                      )}
                      {taskAudio.speaking ? text('Stop', 'रोकें') : text('Listen', 'सुनें')}
                    </button>
                  </div>

                  <h2 tabIndex={-1} id="task-title">
                    {step.title[locale]}
                  </h2>
                  <p>{step.instruction[locale]}</p>

                  {/* Interactive Build Step Status */}
                  {!step.prediction && isStepDone && (
                    <p role="status" className="lp-note font-semibold text-healthy">
                      {text('Nice work! Your simulator matched the exact target.', 'शाबाश! आपने सिम्युलेटर पर सटीक लक्ष्य पूरा किया।')}
                    </p>
                  )}

                  {/* Prediction Form on Explore / Challenge Steps */}
                  {step.prediction && !isStepDone && (
                    <form onSubmit={handlePredictionSubmit}>
                      <p className="mt-4 font-semibold text-ink">{step.prediction.question[locale]}</p>
                      <fieldset aria-label={step.prediction.question[locale]}>
                        {step.prediction.options.map(opt => (
                          <label key={opt.id}>
                            <input
                              type="radio"
                              name={`choice-${step.id}`}
                              checked={draftChoice === opt.id}
                              onChange={() => setDraftChoice(opt.id)}
                            />
                            {opt.label[locale]}
                          </label>
                        ))}
                      </fieldset>
                      {lastAttempt && !lastAttempt.correct && (
                        <p role="status" className="lp-note mt-3 text-offline">
                          {text('Not quite yet — check the simulator or tap Show hint, then try again.', 'अभी सही नहीं — सिम्युलेटर देखें या हिंट खोलकर फिर कोशिश करें।')}
                        </p>
                      )}
                      <button
                        type="submit"
                        className="lp-primary"
                        disabled={!draftChoice}
                      >
                        {text('Check prediction', 'जवाब चेक करें')}
                      </button>
                    </form>
                  )}

                  {/* Solved Explanation */}
                  {step.prediction && isStepDone && (
                    <div role="status" className="mt-3 space-y-2">
                      <p className="font-semibold text-healthy">
                        {text('You got it.', 'बिल्कुल सही।')}
                      </p>
                      <p>{step.prediction.explanation[locale]}</p>
                    </div>
                  )}

                  {/* Advance CTA */}
                  {isStepDone && (
                    <button
                      type="button"
                      className="lp-primary"
                      onClick={() =>
                        nextStep
                          ? commit(prev => ({ ...prev, activeStepId: nextStep.id }))
                          : commit(prev => ({ ...prev, summary: true }))
                      }
                    >
                      {nextStep
                        ? text(`Continue to ${nextStep.modeLabel.en}`, `${nextStep.modeLabel.hi} पर जाएँ`)
                        : text('See results', 'नतीजे देखें')}{' '}
                      <ArrowRight size={18} />
                    </button>
                  )}

                  {/* Hint Toggle */}
                  {!isStepDone && (
                    showHint ? (
                      <p className="lp-note mt-3" role="status">
                        {step.hint[locale]}
                      </p>
                    ) : (
                      <button
                        type="button"
                        className="lp-link"
                        onClick={() => {
                          setShowHint(true)
                          commit(prev => ({ ...prev, hintsUsed: prev.hintsUsed + 1 }))
                        }}
                      >
                        <Lightbulb size={16} />
                        {text('Show hint', 'हिंट देखें')}
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    className="lp-link"
                    data-testid="lesson-open-mentor-btn"
                    onClick={() => setRightTab('mentor')}
                  >
                    <Bot size={16} />
                    {text('Ask AI Mentor (voice or text)', 'AI मेंटर से पूछें (बोलकर या लिखकर)')}
                  </button>

                  {stepInteracted && !isStepDone && !step.prediction && (
                    <p className="text-xs text-ink-muted">
                      {text('Press the yellow check/launch button on the simulator once ready.', 'तैयार होने पर सिम्युलेटर पर पीला जाँच बटन दबाएँ।')}
                    </p>
                  )}

                  <details>
                    <summary>{text('How this concept works', 'यह सिद्धांत कैसे काम करता है?')}</summary>
                    <p>{lesson.howItWorks[locale]}</p>
                  </details>
                </article>
              )}

              <div className={rightTab === 'mentor' ? 'overflow-hidden rounded-card border border-border bg-surface' : 'hidden'}>
                <SectionMentor
                  courseId={lesson.courseId}
                  courseGoal={lesson.goal[locale]}
                  courseLanguage={locale}
                  section={mentorSection}
                  solved={isStepDone}
                  canAskLive={session.status === 'authenticated'}
                  persistCloud={isRealAuthenticated}
                  voiceVisible={rightTab === 'mentor' && !expanded && !summary}
                  onRequireAuth={reason => {
                    if (signInAvailable) setSignInGate({ open: true, reason })
                  }}
                  embedded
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
        onCancel={() => setSignInGate(prev => ({ ...prev, open: false }))}
        onContinueFree={() => setSignInGate(prev => ({ ...prev, open: false }))}
      />

      <dialog lang={locale} className="lp-task" ref={restartDialog} aria-labelledby="restart-title">
        <h2 id="restart-title">{text('Start over?', 'फिर से शुरू करें?')}</h2>
        <p>
          {text(
            'This clears your answers and progress for this guided lesson on this device.',
            'इस डिवाइस से इस गाइडेड लेसन के आपके जवाब और प्रगति मिट जाएँगे।',
          )}
        </p>
        <button className="lp-primary" onClick={() => restartDialog.current?.close()}>
          {text('Keep learning', 'सीखना जारी रखें')}
        </button>
        <button className="lp-link" onClick={handleStartOver}>
          {text('Start over', 'फिर से शुरू करें')}
        </button>
      </dialog>
    </main>
  )
}
