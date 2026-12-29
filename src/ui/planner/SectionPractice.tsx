'use client'

import { useLayoutEffect, useRef } from 'react'
import dynamic from 'next/dynamic'
import { CircleCheck, Lightbulb } from 'lucide-react'
import type { CourseLanguage, ExpandedSection } from '../../learning/contracts/course'
import type { InteractiveFlow } from '../../learning/skills/runtime-schema'
import { playSoundCue } from '../canvas/sound'
import { cn } from '../cn'
import type { PlannerCopy } from './copy'
import { Listen } from './Listen'
import { SectionMentor } from './SectionMentor'
import type { Progress } from './storage'
import { primary } from './styles'

// The visuals are large, so load them only when a section has one, with a reserved-height skeleton (0 CLS).
const SectionVisual = dynamic(() => import('./SectionVisual'), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden="true"
      className="h-[300px] w-full animate-pulse rounded-control border border-border bg-surface-muted"
    />
  ),
})

export function SectionPractice({
  courseId,
  courseGoal,
  contentLanguage,
  section,
  progress,
  onProgress,
  onNext,
  isLast,
  aiVoice,
  canAskLive = false,
  persistCloud = false,
  hideInlineMentor = false,
  liveFlowOverride,
  highlightedNodeIds,
  isModifiedByMentor,
  onResetFlow,
  t,
}: {
  courseId?: string
  courseGoal?: string
  contentLanguage?: CourseLanguage
  section: ExpandedSection
  progress: Progress
  onProgress: (progress: Progress) => void
  onNext: () => void
  isLast: boolean
  aiVoice: boolean
  canAskLive?: boolean
  persistCloud?: boolean
  /** When PlanWorkspace renders the persistent side-rail / mobile bottom-sheet mentor, avoid duplicating it inline. */
  hideInlineMentor?: boolean
  liveFlowOverride?: InteractiveFlow | null
  highlightedNodeIds?: readonly string[]
  isModifiedByMentor?: boolean
  onResetFlow?: () => void
  t: PlannerCopy
}) {
  const { choice, lastAttempt, hintsShown } = progress
  const solved = lastAttempt === section.correctOptionId
  const actions = useRef<HTMLDivElement>(null)
  const lastHint = useRef<HTMLParagraphElement>(null)
  const requestedHint = useRef(false)
  // Feedback inserts content above the controls. Keep the keyboard target visible.
  useLayoutEffect(() => {
    if (requestedHint.current && hintsShown === section.hints.length) lastHint.current?.focus()
    requestedHint.current = false
    const focused = actions.current?.querySelector(':focus-visible')
    focused?.scrollIntoView({ block: 'center' })
  }, [lastAttempt, hintsShown, section.hints.length])
  const missed = lastAttempt !== null && !solved && choice === lastAttempt
  return <div className="border-t border-border p-5">
    <p className="max-w-[62ch] whitespace-pre-line leading-relaxed">{section.instruction}</p>
    <Listen
      text={section.instruction}
      locale={section.locale}
      speechLocale={contentLanguage ?? section.locale}
      aiVoice={aiVoice}
      t={t}
    />
    {(section.visual || section.flow || (section.equationSteps && section.equationSteps.length >= 2)) && (
      <section aria-label={t.tryIt} className="course-visual mt-6">
        <h3 className="mb-2.5 font-semibold">{t.tryIt}</h3>
        <SectionVisual
          key={section.objectiveId}
          section={section}
          locale={section.locale}
          liveFlowOverride={liveFlowOverride}
          highlightedNodeIds={highlightedNodeIds}
          isModifiedByMentor={isModifiedByMentor}
          onResetFlow={onResetFlow}
        />
      </section>
    )}
    <form className="mt-6" onSubmit={event => {
      event.preventDefault()
      if (solved) return onNext()
      if (choice) {
        playSoundCue(choice === section.correctOptionId ? 'correct' : 'error')
        onProgress({ ...progress, firstAttempt: progress.firstAttempt ?? choice, lastAttempt: choice })
      }
    }}>
      <fieldset className="min-w-0">
        <legend className="mb-4 font-display text-2xl font-medium leading-snug">{section.predictionQuestion}</legend>
        <div className="grid gap-2.5">
          {section.options.map(option => <label key={option.id} className={cn(
            'flex min-h-12 items-center gap-3 rounded-control border px-4 py-2.5 font-medium',
            choice === option.id ? 'border-focus bg-surface-selected' : 'border-border bg-surface',
            !solved && 'cursor-pointer hover:border-[#8c8279]')}>
            <input type="radio" name={section.objectiveId} checked={choice === option.id} disabled={solved}
              onChange={() => onProgress({ ...progress, choice: option.id })} className="size-4.5 shrink-0 accent-accent" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{option.label}</span>
          </label>)}
        </div>
      </fieldset>
      <div aria-live="polite">
        {section.hints.slice(0, hintsShown).map(hint =>
          <p key={hint} ref={lastHint} tabIndex={-1} className="mt-3 rounded-control bg-surface-muted px-4 py-3"><strong>{t.hint}:</strong> {hint}</p>)}
        {missed && <p className="mt-4 font-semibold text-offline">{t.wrong}</p>}
        {solved && <div className="mt-4">
          <p className="flex items-center gap-2 font-semibold text-healthy"><CircleCheck size={20} aria-hidden="true" />{t.right}</p>
          <p className="mt-1.5 max-w-[62ch] whitespace-pre-line">{section.explanation}</p>
        </div>}
      </div>
      <div ref={actions} className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button className={primary} disabled={!choice}>{!solved ? t.check : isLast ? t.finish : t.next}</button>
        {!solved && hintsShown < section.hints.length && <button type="button"
          className="inline-flex min-h-11 items-center gap-2 font-semibold hover:underline"
          onClick={event => {
            requestedHint.current = event.detail === 0
            onProgress({ ...progress, hintsShown: hintsShown + 1 })
          }}>
          <Lightbulb size={18} aria-hidden="true" />{hintsShown ? t.anotherHint : t.showHint}
        </button>}
      </div>
    </form>
    {!hideInlineMentor && (
      <SectionMentor
        courseId={courseId}
        courseGoal={courseGoal ?? section.title}
        courseLanguage={contentLanguage}
        section={section}
        solved={solved}
        canAskLive={canAskLive}
        persistCloud={persistCloud}
      />
    )}
  </div>
}
