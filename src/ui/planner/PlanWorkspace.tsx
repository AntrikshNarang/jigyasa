'use client'

import Link from 'next/link'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, CircleAlert } from 'lucide-react'
import type { Course, PlannedObjective } from '../../learning/contracts/course'
import { activeObjectives, totalMinutes } from '../../learning/planner'
import { visualLessons } from '../../learning/visualLessons'
import { cn } from '../cn'
import { applyExpansion, requestSection, type FailureCode } from './api'
import { COPY, SECTION_FAILURE } from './copy'
import { OutlineEditor } from './OutlineEditor'
import { SectionPractice } from './SectionPractice'
import { newId, noProgress, type Plan } from './storage'
import { heading, primary, quiet, secondary } from './styles'

type Loading = { status: 'loading' } | { status: 'failed', code: FailureCode, fallbackCourseId?: string }

const isDone = (plan: Plan, id: string) => {
  const last = plan.progress[id]?.lastAttempt
  return last != null && last === plan.sections[id]?.correctOptionId
}

export function PlanWorkspace({ plan, reviewedCourses, aiVoice, canAskLive = false, update, onChangeGoal }: {
  plan: Plan
  reviewedCourses: readonly Course[]
  aiVoice: boolean
  canAskLive?: boolean
  update: (change: (plan: Plan) => Plan) => void
  onChangeGoal: () => void
}) {
  const t = COPY[plan.locale]
  const sample = plan.source === 'sample'
  const [draft, setDraft] = useState<PlannedObjective[] | null>(null)
  const editing = draft !== null
  const outline = draft ?? plan.outline
  const active = activeObjectives(outline)
  const [loading, setLoading] = useState<Record<string, Loading>>({})
  const busy = useRef(new Map<string, string>())
  const warning = useRef<HTMLDialogElement>(null)
  const renamed = (draft ?? []).filter(row => plan.source === 'generated' &&
    plan.outline.some(old => old.id === row.id && old.title !== row.title))
  const affected = renamed.filter(row => plan.sections[row.id] || plan.progress[row.id] || loading[row.id]?.status === 'loading')
  const list = useRef<HTMLOListElement>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const openId = plan.outline.find(item => item.expanded)?.id ?? null
  const remaining = active.find(item => !isDone(plan, item.id))

  useEffect(() => {
    if (!focusId) return
    list.current?.querySelector<HTMLElement>(`[data-item="${focusId}"] button`)?.focus()
    setFocusId(null)
  }, [focusId])

  const show = (id: string | null) =>
    update(now => ({ ...now, outline: now.outline.map(item => ({ ...item, expanded: item.id === id })) }))

  /** Opens one section and writes it only if it does not exist yet. Siblings are never requested. */
  async function open(item: PlannedObjective) {
    show(item.id)
    if (item.skipped || plan.sections[item.id] || busy.current.has(item.id)) return
    const requestId = newId()
    busy.current.set(item.id, requestId)
    setLoading(now => ({ ...now, [item.id]: { status: 'loading' } }))
    const currentIndex = Math.max(0, plan.outline.findIndex(row => row.id === item.id))
    const coveredSummaries = plan.outline
      .slice(0, currentIndex)
      .map(row => {
        const prev = plan.sections[row.id]
        if (!prev) return null
        const firstSentence = prev.instruction.split(/(?<=[.!?।])\s+/)[0] ?? prev.instruction
        return `${row.title}: ${firstSentence}`.slice(0, 240)
      })
      .filter((s): s is string => Boolean(s))
    const response = await requestSection({
      courseId: plan.id,
      objectiveId: item.id,
      goal: plan.goal,
      experience: plan.experience,
      objectiveTitle: item.title,
      exerciseType: item.exerciseType,
      locale: plan.locale,
      ...(plan.courseLanguage ? { courseLanguage: plan.courseLanguage } : {}),
      outlineContext: {
        titles: plan.outline.map(row => row.title),
        currentIndex,
        ...(coveredSummaries.length > 0 ? { coveredSummaries } : {}),
      },
      idempotencyKey: requestId,
    })
    // A response for the old title must never replace a newer lesson or its loading state.
    if (busy.current.get(item.id) !== requestId) return
    busy.current.delete(item.id)
    update(now => applyExpansion(now, item, response))
    setLoading(({ [item.id]: _, ...rest }) => {
      if (response.ok) return rest
      const fallbackCourseId = 'fallbackCourseId' in response &&
        ['AUTH_REQUIRED', 'QUOTA_EXCEEDED', 'PAID_DISABLED'].includes(response.code)
        ? response.fallbackCourseId : undefined
      return { ...rest, [item.id]: { status: 'failed', code: response.code, fallbackCourseId } }
    })
  }

  function editOutline() {
    if (!draft) {
      show(null)
      setDraft(plan.outline.map(row => ({ ...row, expanded: false })))
      return
    }
    if (affected.length) return warning.current?.showModal()
    saveDraft()
  }

  function saveDraft() {
    if (!draft) return
    warning.current?.close()
    for (const row of renamed) busy.current.delete(row.id)
    setLoading(current => {
      const next = { ...current }
      for (const row of renamed) delete next[row.id]
      return next
    })
    update(now => {
      const sections = { ...now.sections }
      const progress = { ...now.progress }
      for (const row of renamed) {
        delete sections[row.id]
        delete progress[row.id]
      }
      return { ...now, outline: draft, sections, progress }
    })
    setDraft(null)
  }

  function next(id: string) {
    const at = active.findIndex(item => item.id === id)
    const following = [...active.slice(at + 1), ...active.slice(0, at)].find(item => !isDone(plan, item.id))
    setFocusId(following?.id ?? id)
    if (following) void open(following)
    else show(null)
  }

  return <main lang={plan.locale} className="mx-auto grid max-w-[1100px] items-start gap-x-14 gap-y-8 px-5 pb-16 pt-9 lg:grid-cols-[300px_minmax(0,1fr)]">
    <div className="min-w-0">
      <h1 tabIndex={-1} data-stage-heading className={heading}>{sample ? t.sampleTitle : t.planTitle}</h1>
      <p className="mt-2 text-lg [overflow-wrap:anywhere]">{plan.goal}</p>
      <p className="mt-2 font-medium">{t.summary(active.length, totalMinutes(outline))}</p>
      <p className="text-sm text-ink-muted" role="status">{t.completed(active.filter(row => isDone(plan, row.id)).length, active.length)}</p>
      <p className={cn('mt-3 text-sm', sample ? 'rounded-control bg-surface-selected p-3' : 'text-ink-muted')}>{sample ? t.sampleNote : plan.source === 'fixture' ? t.savedNote : t.aiNote}</p>
      <button type="button" className={`${quiet} mt-1`} onClick={onChangeGoal}>{sample ? t.backToDetails : t.changeGoal}</button>
    </div>
    <div className="min-w-0">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{t.sections}</h2>
        <button type="button" className={`${secondary} text-sm`} onClick={editOutline}>
          {editing ? t.doneEditing : t.edit}
        </button>
      </div>
      <dialog ref={warning} aria-labelledby="reset-title" aria-describedby="reset-description"
        className="m-auto w-[min(28rem,92vw)] rounded-card bg-surface p-5 text-ink backdrop:bg-black/40">
        <h2 id="reset-title" className="text-xl font-semibold">{t.resetTitle}</h2>
        <p id="reset-description" className="mt-3">{t.resetBody}</p>
        <ul className="my-4 list-disc pl-5 [overflow-wrap:anywhere]">
          {affected.map(row => <li key={row.id}>{plan.outline.find(old => old.id === row.id)?.title} → {row.title}</li>)}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => warning.current?.close()}>{t.keepEditing}</button>
          <button type="button" className={primary} onClick={saveDraft}>{t.resetConfirm}</button>
        </div>
      </dialog>
      {editing && <button type="button" className={quiet} onClick={() => setDraft(null)}>{t.cancelEdits}</button>}
      {editing && plan.source === 'generated' && Object.keys(plan.sections).length > 0 &&
        <p role="status" className="mb-3 text-sm text-ink-muted">{t.editWarning}</p>}
      {editing ? <OutlineEditor outline={outline} t={t} onChange={setDraft} />
        : <ol ref={list} className="grid gap-2.5">
          {plan.outline.map((item, index) => {
            const section = plan.sections[item.id]
            const state = loading[item.id]
            const fallback = state?.status === 'failed' && state.fallbackCourseId
              ? reviewedCourses.find(course => course.id === state.fallbackCourseId &&
                course.status === 'published' && course.languages.includes(plan.locale)) : undefined
            const done = isDone(plan, item.id)
            const authored = section && visualLessons.find(lesson => lesson[plan.locale].instruction === section.instruction)
            const origin = section && plan.source === 'generated'
              ? authored ? authored.reviewed ? t.reviewedSection : t.draftSection : t.aiSection
              : null
            const tag = state?.status === 'loading' ? t.writing : item.skipped ? t.skippedTag : done ? t.doneTag : item.skippable ? t.optionalTag : ''
            return <li key={item.id} data-item={item.id}
              className={cn('overflow-hidden rounded-card border bg-surface', item.expanded ? 'border-[#8c8279]' : 'border-border')}>
              <button type="button" disabled={item.skipped} aria-expanded={item.expanded} onClick={() => item.expanded ? show(null) : void open(item)}
                className="flex min-h-[72px] w-full items-center gap-3.5 px-4 py-3 text-left outline-offset-[-4px] hover:bg-page">
                <span className={cn('grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold',
                  done || item.expanded ? 'bg-signal' : 'bg-surface-muted')}>{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <strong className={cn('block font-semibold [overflow-wrap:anywhere]', item.skipped && 'line-through')}>{item.title}</strong>
                  <span className="text-sm text-ink-muted">{item.estimatedMinutes} {t.min}{tag && `, ${tag}`}{origin && ` · ${origin}`}</span>
                </span>
                <ChevronDown size={18} aria-hidden="true" className={cn('shrink-0', item.expanded && 'rotate-180')} />
              </button>
              {item.expanded && section && <SectionPractice courseGoal={plan.goal} section={section} t={t} aiVoice={aiVoice}
                canAskLive={canAskLive}
                progress={plan.progress[item.id] ?? noProgress} isLast={!active.some(other => other.id !== item.id && !isDone(plan, other.id))}
                onProgress={progress => update(now => ({ ...now, progress: { ...now.progress, [item.id]: progress } }))}
                onNext={() => next(item.id)} />}
              {item.expanded && !section && <div role="status" className="border-t border-border p-5">
                {state?.status === 'failed' ? <p className="flex gap-2 text-offline">
                  <CircleAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />{SECTION_FAILURE[state.code][plan.locale]}
                </p> : state ? <span className="sr-only">{item.title} · {t.writing}</span> : null}
                {fallback?.lessons[0] && <div className="mt-3">
                  <Link className={secondary} href={APP_ROUTES.lesson(fallback.lessons[0].lessonId)}>
                    {t.openCourse} · {fallback.title[plan.locale]}
                  </Link>
                </div>}
                {state?.status !== 'loading' && <button type="button" className={`${primary} mt-4`}
                  onClick={() => { setFocusId(item.id); void open(item) }}>{state ? t.retry : t.start}</button>}
              </div>}
            </li>
          })}
        </ol>}
      {!editing && !openId && (remaining
        ? <button type="button" className={`${primary} mt-5`} onClick={() => { setFocusId(remaining.id); void open(remaining) }}>
          {Object.keys(plan.progress).length ? t.resume : t.start}
        </button>
        : <p role="status" className="mt-5 font-semibold text-healthy">{t.finished}</p>)}
    </div>
  </main>
}
