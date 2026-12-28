'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import type { Course } from '../../learning/contracts/course'
import { APP_ROUTES } from '../../learning/contracts/registry'
import type { CoursePlannerProps } from '../../learning/contracts/ui'
import { matchReviewedCourse } from '../../learning/planner'
import { topicOutline, topicSection } from '../../learning/plannerSamples'
import { requestPlan } from './api'
import { COPY, PLAN_FAILURE } from './copy'
import { GoalDetails } from './GoalDetails'
import { PlanWorkspace } from './PlanWorkspace'
import { samplePlan } from './sample'
import { emptyGoal, newId, readGoal, readPlan, writeGoal, writePlan, type LearningGoal, type Plan } from './storage'
import { heading, primary, quiet, secondary } from './styles'

type Stage = 'loading' | 'match' | 'details' | 'guest' | 'plan'

const sameGoal = (goal: LearningGoal, plan: Plan) =>
  goal.goal.trim() === plan.goal && goal.minutes === plan.minutes && goal.locale === plan.locale &&
  (goal.courseLanguage ?? goal.locale) === (plan.courseLanguage ?? plan.locale) &&
  (goal.experience.trim() || 'Not specified') === plan.experience

export function CoursePlanner({ reviewedCourses, defaultLocale, session, offline = false, signInAvailable = false, aiVoice = false, onOpenReviewedCourse, onRequireAuth }:
  CoursePlannerProps & { offline?: boolean, signInAvailable?: boolean, aiVoice?: boolean }) {
  const openGoal = useSearchParams().get('intent') === 'goal'
  const [stage, setStage] = useState<Stage>('loading')
  const [goal, setGoal] = useState<LearningGoal>({ ...emptyGoal, locale: defaultLocale })
  const [plan, setPlan] = useState<Plan | null>(null)
  const [error, setError] = useState('')
  const [goalSaved, setGoalSaved] = useState(true)
  const [fallbackReason, setFallbackReason] = useState('')
  const previousPlan = useRef<Plan | null>(null)
  const [saveFailed, setSaveFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const declined = useRef<string | null>(null)
  const page = useRef<HTMLDivElement>(null)
  const shown = useRef<Stage>('loading')

  useEffect(() => {
    if (shown.current !== 'loading') return
    const stored = readGoal()
    const saved = readPlan()
    const start = stored ?? { ...emptyGoal, locale: defaultLocale }
    setGoal(start)
    setPlan(saved)
    // The course-detail link explicitly requests the form, even with an active plan.
    if (openGoal) {
      const url = new URL(window.location.href)
      url.searchParams.delete('intent')
      window.history.replaceState(null, '', url.pathname + url.search)
      setStage('details')
    } else if (saved && (!stored?.goal.trim() || sameGoal(stored, saved))) setStage('plan')
    else setStage(matchReviewedCourse(start.goal, reviewedCourses, start.locale) ? 'match' : 'details')
  }, [defaultLocale, reviewedCourses, openGoal])

  useEffect(() => {
    // Move keyboard and screen reader users to each new screen, but not on first load.
    if (shown.current !== 'loading' && shown.current !== stage) {
      page.current?.querySelector<HTMLElement>('[data-stage-heading]')?.focus()
      window.scrollTo({ top: 0 })
    }
    shown.current = stage
  }, [stage])

  useEffect(() => {
    if (plan && plan.source !== 'sample') setSaveFailed(!writePlan(plan))
  }, [plan])

  const t = COPY[goal.locale]
  const match = matchReviewedCourse(goal.goal, reviewedCourses, goal.locale)
  const changeGoal = (next: LearningGoal) => { setGoal(next); setError(''); writeGoal(next) }
  const openCourse = (course: Course) => onOpenReviewedCourse(course.id, course.lessons[0].lessonId)

  async function create() {
    const wanted = goal.goal.trim()
    if (!wanted) return setError(t.goalMissing)
    setGoalSaved(writeGoal(goal))
    setFallbackReason('')
    if (match && declined.current !== wanted) return setStage('match')
    if (session.status !== 'authenticated') {
      const experience = goal.experience.trim() || 'Not specified'
      const outline = topicOutline(wanted, experience, goal.minutes, goal.locale)
      if (!outline) return setStage('guest')
      // Guests use bundled content even if no API is reachable.
      const sections = Object.fromEntries(outline.map(item =>
        [item.id, topicSection(wanted, item.id, goal.locale, item.title)!]))
      setPlan({ version: 1, id: newId(), source: 'fixture', goal: wanted, experience,
        minutes: goal.minutes, locale: goal.locale, outline, sections, progress: {} })
      return setStage('plan')
    }
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    const experience = goal.experience.trim() || 'Not specified'
    const { minutes, locale, courseLanguage } = goal
    const response = await requestPlan({
      goal: wanted,
      experience,
      minutes,
      locale,
      ...(courseLanguage ? { courseLanguage } : {}),
      idempotencyKey: newId(),
    })
    pending.current = false
    setBusy(false)
    if (!response.ok) {
      if (response.code === 'QUOTA_EXCEEDED' || response.code === 'PAID_DISABLED') {
        setFallbackReason(PLAN_FAILURE[response.code][locale])
        return setStage('guest')
      }
      if (response.code === 'AUTH_REQUIRED' || (offline && response.code === 'UNAVAILABLE')) return setStage('guest')
      return setError(PLAN_FAILURE[response.code][locale])
    }
    const resolvedCourseLang = response.courseLanguage ?? courseLanguage
    setPlan({
      version: 1, id: newId(), source: response.source === 'fixture' ? 'fixture' : 'generated', goal: wanted, experience, minutes, locale,
      ...(resolvedCourseLang ? { courseLanguage: resolvedCourseLang } : {}),
      outline: response.outline, sections: {}, progress: {},
    })
    setStage('plan')
  }

  function preview(topic?: string) {
    previousPlan.current = plan
    setPlan(samplePlan(goal.locale, topic))
    setStage('plan')
  }

  function leavePlan() {
    if (plan?.source === 'sample') setPlan(previousPlan.current)
    else if (plan) setGoal({
      goal: plan.goal, minutes: plan.minutes, locale: plan.locale,
      ...(plan.courseLanguage ? { courseLanguage: plan.courseLanguage } : {}),
      experience: plan.experience === 'Not specified' ? '' : plan.experience,
    })
    setStage('details')
  }

  if (stage === 'loading') return <div className="min-h-[70vh]" />
  if (stage === 'plan' && plan) return <div ref={page}>
    {saveFailed && <p role="status" className="bg-surface-selected px-5 py-3 text-center text-sm">{COPY[plan.locale].notSaved}</p>}
    <PlanWorkspace key={plan.id} plan={plan} reviewedCourses={reviewedCourses} aiVoice={aiVoice} canAskLive={session.status === 'authenticated'} onChangeGoal={leavePlan}
      update={change => setPlan(now => now && now.id === plan.id ? change(now) : now)} />
  </div>

  const locale = goal.locale
  return <div ref={page}><main lang={locale} className="mx-auto max-w-[720px] px-5 pb-16 pt-6">
    {stage === 'guest'
      ? <button type="button" className={quiet} onClick={() => setStage('details')}>{t.backToDetails}</button>
      : <Link className={quiet} href={APP_ROUTES.home}>{t.backToGoal}</Link>}

    {stage === 'details' && <>
      <h1 tabIndex={-1} data-stage-heading className={`${heading} mt-2`}>{t.detailsTitle}</h1>
      {plan && !busy && <button type="button" className={quiet} onClick={() => setStage('plan')}>{t.backToPlan}</button>}
      <GoalDetails value={goal} onChange={changeGoal} onSubmit={() => void create()} busy={busy} error={error} t={t} />
    </>}

    {stage === 'match' && match && <>
      <h1 tabIndex={-1} data-stage-heading className={`${heading} mt-2`}>{t.matchTitle}</h1>
      <p className="mb-6 mt-2 text-ink-muted">{t.matchIntro}</p>
      <section className="rounded-card border border-border bg-surface p-5 sm:p-6">
        <h2 className="text-[22px] font-semibold tracking-tight">{match.title[locale]}</h2>
        <p className="mb-5 mt-2">{match.summary[locale]}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={primary} onClick={() => openCourse(match)}>{t.openCourse}</button>
          <button type="button" className={secondary}
            onClick={() => { declined.current = goal.goal.trim(); setStage('details') }}>{t.ownPlan}</button>
        </div>
      </section>
    </>}

    {stage === 'guest' && <>
      <h1 tabIndex={-1} data-stage-heading className={`${heading} mt-2`}>{signInAvailable ? t.guestTitle : t.soonTitle}</h1>
      <p className="mt-2 text-ink-muted">{fallbackReason || (signInAvailable ? t.guestIntro : t.soonIntro)}</p>
      <p className="my-5 rounded-control bg-surface-selected px-4 py-3 [overflow-wrap:anywhere]">
        <strong className="block text-sm">{goalSaved ? t.goalKept : t.notSaved}</strong>{goal.goal}
      </p>
      {signInAvailable && <>
        <button type="button" className={primary} onClick={() => onRequireAuth('course_plan')}>{t.signIn}</button>
      </>}
      <h2 className="mb-3 mt-8 text-lg font-semibold">{t.meanwhile}</h2>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={secondary} onClick={() => preview()}>{t.seeSample}</button>
        {(locale === 'hi'
          ? ['भौतिकी', 'रसायन विज्ञान', 'गणित', 'जीव विज्ञान', 'कैशिंग', 'भाषण']
          : ['Physics', 'Chemistry', 'Maths', 'Biology', 'HTTP caching', 'Public speaking']
        ).map(topic => <button key={topic} type="button" className={secondary} onClick={() => preview(topic)}>{topic}</button>)}
        {reviewedCourses[0] && <button type="button" className={secondary} onClick={() => openCourse(reviewedCourses[0])}>{t.tryReviewed}</button>}
      </div>
    </>}
  </main></div>
}
