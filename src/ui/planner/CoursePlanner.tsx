'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowRight, Globe, Sparkles } from 'lucide-react'
import type { Course } from '../../learning/contracts/course'
import { APP_ROUTES } from '../../learning/contracts/registry'
import type { CoursePlannerProps } from '../../learning/contracts/ui'
import { matchReviewedCourse } from '../../learning/planner'
import { topicOutline, topicSection } from '../../learning/plannerSamples'
import type {
  CourseEnrollmentProgress,
  StoredCourseDetail,
  StoredCourseSummary,
  StoredEnrollmentWithCourse,
} from '../../server/db/courses'
import { emitLearningToast, emitQuotaExceededToast } from '../canvas/FeedbackToast'
import { requestPlan } from './api'
import { COPY, PLAN_FAILURE } from './copy'
import { GoalDetails } from './GoalDetails'
import { PlanWorkspace } from './PlanWorkspace'
import { samplePlan } from './sample'
import {
  emptyGoal,
  newId,
  readGoal,
  readGuestCourseProgress,
  readPlan,
  writeGoal,
  writeGuestCourseProgress,
  writePlan,
  type LearningGoal,
  type Plan,
  type Progress,
} from './storage'
import { createProgressSaver, type ProgressSaver, type SaveStatus } from '../progressSaver'
import { heading, primary, quiet, secondary } from './styles'

type Stage = 'loading' | 'match' | 'details' | 'guest' | 'plan'

type SavedCourse = { ok?: boolean, course?: { id: string, visibility: 'private' | 'public' | 'curated' } }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const sameGoal = (goal: LearningGoal, plan: Plan) =>
  goal.goal.trim() === plan.goal && goal.minutes === plan.minutes && goal.locale === plan.locale &&
  (goal.courseLanguage ?? goal.locale) === (plan.courseLanguage ?? plan.locale) &&
  (goal.experience.trim() || 'Not specified') === plan.experience

/** Opening and closing a section is not progress, so it never causes a save. */
const syncParts = (plan: Plan) => ({
  outline: plan.outline.map(o => ({ ...o, expanded: false })),
  sections: plan.sections,
  progress: plan.progress,
})
const serializeParts = (plan: Plan) =>
  Object.fromEntries(Object.entries(syncParts(plan)).map(([part, value]) => [part, JSON.stringify(value)]))

function cloudCourseToPlan(
  course: StoredCourseDetail,
  progressMap: Record<string, CourseEnrollmentProgress>,
): Plan {
  const safeProgress: Record<string, Progress> = {}
  for (const [k, v] of Object.entries(progressMap)) {
    safeProgress[k] = {
      choice: v.choice ?? null,
      firstAttempt: v.firstAttempt ?? null,
      lastAttempt: v.lastAttempt ?? null,
      hintsShown: Math.max(0, Math.min(2, Number(v.hintsShown ?? 0))),
    }
  }
  return {
    version: 1,
    id: course.id.slice(0, 64),
    source: course.visibility === 'curated' ? 'curated' : 'generated',
    goal: course.goal,
    experience: 'Not specified',
    minutes: Math.max(5, Math.min(60, course.estimatedMinutes || 15)),
    locale: course.locale,
    courseLanguage: course.courseLanguage,
    outline: course.outline.map(o => ({ ...o, expanded: false })),
    sections: course.sections,
    progress: safeProgress,
  }
}

export function CoursePlanner({
  reviewedCourses,
  defaultLocale,
  session,
  offline = false,
  signInAvailable = false,
  aiVoice = false,
  initialCloudCourse = null,
  communityCourses = [],
  savedEnrollments = [],
  onOpenReviewedCourse,
  onRequireAuth,
}: CoursePlannerProps & {
  offline?: boolean
  signInAvailable?: boolean
  aiVoice?: boolean
  initialCloudCourse?: {
    course: StoredCourseDetail
    enrollmentProgress: Record<string, CourseEnrollmentProgress>
    isOwner: boolean
  } | null
  communityCourses?: StoredCourseSummary[]
  savedEnrollments?: StoredEnrollmentWithCourse[]
}) {
  const searchParams = useSearchParams()
  const openGoal = searchParams.get('intent') === 'goal'
  const initialSectionId = searchParams.get('section')
  const isRealAuthenticated =
    session.status === 'authenticated' && !session.userId.startsWith('local-dev')
  const ownerId = isRealAuthenticated ? session.userId : null
  const [stage, setStage] = useState<Stage>('loading')
  const [goal, setGoal] = useState<LearningGoal>({ ...emptyGoal, locale: defaultLocale })
  const [plan, setPlan] = useState<Plan | null>(null)
  const [cloudMeta, setCloudMeta] = useState<{
    courseId: string
    visibility: 'private' | 'public' | 'curated'
    isOwner: boolean
  } | null>(() =>
    initialCloudCourse
      ? {
          courseId: initialCloudCourse.course.id,
          visibility: initialCloudCourse.course.visibility,
          isOwner: initialCloudCourse.isOwner,
        }
      : null,
  )
  const [visibilityBusy, setVisibilityBusy] = useState(false)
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
  const saver = useRef<ProgressSaver | null>(null)
  /** The last version of each part handed to the saver, so only changed parts are sent. */
  const queuedParts = useRef<Record<string, string>>({})
  const currentPlanId = useRef<string | null>(null)
  currentPlanId.current = plan?.id ?? null
  const [accountSave, setAccountSave] = useState<SaveStatus>('saved')
  const createCourse = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (shown.current !== 'loading') return
    if (initialCloudCourse) {
      const initialProgress = isRealAuthenticated
        ? initialCloudCourse.enrollmentProgress
        : readGuestCourseProgress(initialCloudCourse.course.id)
      const hydrated = cloudCourseToPlan(
        initialCloudCourse.course,
        initialProgress,
      )
      queuedParts.current = serializeParts(hydrated)
      setPlan(hydrated)
      setGoal({
        goal: hydrated.goal,
        experience: '',
        minutes: hydrated.minutes,
        locale: hydrated.locale,
        courseLanguage: hydrated.courseLanguage,
      })
      setStage('plan')
      return
    }

    const stored = readGoal()
    const saved = readPlan(ownerId)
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
  }, [defaultLocale, reviewedCourses, openGoal, initialCloudCourse, ownerId])

  useEffect(() => {
    // Move keyboard and screen reader users to each new screen, but not on first load.
    if (shown.current !== 'loading' && shown.current !== stage) {
      page.current?.querySelector<HTMLElement>('[data-stage-heading]')?.focus()
      window.scrollTo({ top: 0 })
    }
    shown.current = stage
  }, [stage])

  useEffect(() => {
    if (!plan || plan.source === 'sample') return
    // Opening a curated or shared cloud course (?courseId=...) must NEVER overwrite the learner's
    // own local plan slot. Signed-in learners sync via Supabase; guests keep per-course progress locally.
    const openedCloudCourseId = initialCloudCourse?.course.id ?? null
    if (openedCloudCourseId && plan.id === openedCloudCourseId.slice(0, 64)) {
      if (!isRealAuthenticated) {
        setSaveFailed(!writeGuestCourseProgress(openedCloudCourseId, plan.progress))
      }
      return
    }
    setSaveFailed(!writePlan(plan, ownerId))
  }, [plan, ownerId, initialCloudCourse, isRealAuthenticated])

  const cloudCourseId = cloudMeta && UUID_RE.test(cloudMeta.courseId) ? cloudMeta.courseId : null
  useEffect(() => {
    if (!isRealAuthenticated || !cloudCourseId) return
    const account = createProgressSaver({
      url: `/api/courses/saved/${encodeURIComponent(cloudCourseId)}`,
      method: 'PATCH',
      delayMs: 650,
      onStatus: setAccountSave,
    })
    saver.current = account
    return () => {
      saver.current = null
      account.close()
      setAccountSave('saved')
    }
  }, [isRealAuthenticated, cloudCourseId])

  // Save changes for signed-in learners (0 calls for guests!). Published content is fixed, so only its progress is sent.
  useEffect(() => {
    if (!saver.current || !plan || !cloudMeta) return
    const parts = syncParts(plan)
    const allowed = cloudMeta.isOwner && cloudMeta.visibility === 'private'
      ? (['outline', 'sections', 'progress'] as const)
      : (['progress'] as const)
    const changed: Record<string, unknown> = {}
    for (const part of allowed) {
      const serialized = JSON.stringify(parts[part])
      if (serialized === queuedParts.current[part]) continue
      queuedParts.current[part] = serialized
      changed[part] = parts[part]
    }
    if (Object.keys(changed).length > 0) saver.current.save(changed)
  }, [isRealAuthenticated, plan, cloudMeta])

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
      setCloudMeta(null)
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
      if (response.code === 'QUOTA_EXCEEDED') {
        emitQuotaExceededToast(locale)
      }
      if (response.code === 'QUOTA_EXCEEDED' || response.code === 'PAID_DISABLED') {
        setFallbackReason(PLAN_FAILURE[response.code][locale])
        return setStage('guest')
      }
      if (response.code === 'AUTH_REQUIRED' || (offline && response.code === 'UNAVAILABLE')) return setStage('guest')
      return setError(PLAN_FAILURE[response.code][locale])
    }
    const resolvedCourseLang = response.courseLanguage ?? courseLanguage
    const nextPlan: Plan = {
      version: 1,
      id: newId(),
      source: response.source === 'fixture' ? 'fixture' : 'generated',
      goal: wanted,
      experience,
      minutes,
      locale,
      ...(resolvedCourseLang ? { courseLanguage: resolvedCourseLang } : {}),
      outline: response.outline,
      sections: {},
      progress: {},
    }
    currentPlanId.current = nextPlan.id
    createCourse.current = null
    setAccountSave('saved')
    setPlan(nextPlan)
    setCloudMeta(null)
    setStage('plan')

    // Persist newly generated course to Supabase for signed-in users
    if (isRealAuthenticated) {
      const body = JSON.stringify({
        title: wanted.slice(0, 180),
        goal: wanted,
        locale,
        courseLanguage: resolvedCourseLang ?? locale,
        estimatedMinutes: response.totalMinutes,
        visibility: 'private',
        outline: response.outline,
        sections: {},
        progress: {},
      })
      const saveCourse = async () => {
        createCourse.current = null
        const saved: SavedCourse | null = await fetch('/api/courses/saved', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          keepalive: true,
        }).then(r => (r.ok ? r.json() : null)).catch(() => null)
        // The learner may have started another plan in the meantime.
        if (currentPlanId.current !== nextPlan.id) return
        if (!saved?.ok || !saved.course?.id) {
          createCourse.current = () => void saveCourse()
          return setAccountSave('failed')
        }
        queuedParts.current = serializeParts(nextPlan)
        setAccountSave('saved')
        setCloudMeta({ courseId: saved.course.id, visibility: saved.course.visibility, isOwner: true })
        try {
          const url = new URL(window.location.href)
          url.searchParams.set('courseId', saved.course.id)
          const nextUrl = url.pathname + url.search
          if (nextUrl !== window.location.pathname + window.location.search) {
            window.history.replaceState(null, '', nextUrl)
          }
        } catch {
          // Ignore history errors
        }
      }
      void saveCourse()
    }
  }

  async function publishCloudCourse() {
    if (!cloudMeta || !cloudMeta.isOwner || cloudMeta.visibility !== 'private' || !plan || visibilityBusy) {
      return
    }
    setVisibilityBusy(true)
    try {
      await saver.current?.flush()
      // Flush latest outline + expanded sections alongside visibility='public' atomically
      const res = await fetch(`/api/courses/saved/${encodeURIComponent(cloudMeta.courseId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          visibility: 'public',
          outline: plan.outline.map(o => ({ ...o, expanded: false })),
          sections: plan.sections,
          progress: plan.progress,
        }),
      })
      const json = (await res.json()) as {
        ok: boolean
        code?: string
        expandedCount?: number
        requiredCount?: number
      }
      if (!res.ok || !json.ok) {
        emitLearningToast({
          tone: 'error',
          title:
            json.code === 'COURSE_INCOMPLETE'
              ? 'Expand all sections before publishing'
              : json.code === 'COURSE_IMMUTABLE'
                ? 'Course is already published'
                : 'Could not publish course',
          detail:
            json.code === 'COURSE_INCOMPLETE'
              ? `${json.expandedCount ?? 0} of ${json.requiredCount ?? 0} sections are ready. Open each section first so other learners get the full course.`
              : 'Please try again in a moment.',
        })
        return
      }
      queuedParts.current = serializeParts(plan)
      setCloudMeta(prev => (prev ? { ...prev, visibility: 'public' } : prev))
      emitLearningToast({
        tone: 'success',
        title: 'Course published permanently',
        detail: 'Everyone can now discover and study this course. Its sections are locked to protect enrolled learners.',
      })
    } catch {
      emitLearningToast({
        tone: 'error',
        title: 'Network error',
        detail: 'Could not publish course right now.',
      })
    } finally {
      setVisibilityBusy(false)
    }
  }

  function preview(topic?: string) {
    previousPlan.current = plan
    setCloudMeta(null)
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
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete('courseId')
      url.searchParams.delete('section')
      const nextUrl = url.pathname + url.search
      if (nextUrl !== window.location.pathname + window.location.search) {
        window.history.replaceState(null, '', nextUrl)
      }
    } catch {
      // Ignore
    }
    setStage('details')
  }

  function startFollowUp(priorKnowledge: string) {
    previousPlan.current = plan
    declined.current = null
    const nextGoal: LearningGoal = {
      goal: '',
      experience: priorKnowledge,
      minutes: goal.minutes,
      locale: goal.locale,
      courseLanguage: goal.courseLanguage ?? goal.locale,
    }
    setGoal(nextGoal)
    writeGoal(nextGoal)
    setError('')
    setCloudMeta(null)
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete('courseId')
      url.searchParams.delete('section')
      url.searchParams.set('intent', 'goal')
      const nextUrl = url.pathname + url.search
      if (nextUrl !== window.location.pathname + window.location.search) {
        window.history.replaceState(null, '', nextUrl)
      }
    } catch {
      // Ignore
    }
    setStage('details')
  }

  if (stage === 'loading') {
    return (
      <main className="mx-auto max-w-[720px] px-5 pb-16 pt-8">
        <div className="space-y-4 animate-pulse">
          <div className="h-8 w-52 rounded bg-surface-muted" />
          <div className="h-44 rounded-card border border-border bg-surface p-5">
            <div className="h-4 w-3/4 rounded bg-surface-muted" />
            <div className="mt-3 h-20 rounded-control bg-surface-muted" />
          </div>
        </div>
      </main>
    )
  }
  if (stage === 'plan' && plan) return <div ref={page}>
    {saveFailed && <p role="status" className="bg-surface-selected px-5 py-3 text-center text-sm">{COPY[plan.locale].notSaved}</p>}
    {accountSave !== 'saved' && plan.source !== 'sample' && <p role="status" data-testid="account-save-notice" lang={plan.locale}
      className="bg-surface-selected px-5 py-2 text-center text-sm">
      {accountSave === 'conflict' ? COPY[plan.locale].accountChanged : COPY[plan.locale].accountNotSaved}{' '}
      {accountSave === 'failed' && <button type="button" className={quiet}
        onClick={() => createCourse.current ? createCourse.current() : void saver.current?.flush()}>{COPY[plan.locale].retry}</button>}
    </p>}
    <PlanWorkspace
      key={plan.id}
      plan={plan}
      reviewedCourses={reviewedCourses}
      similarCourses={communityCourses}
      aiVoice={aiVoice}
      session={session}
      canAskLive={session.status === 'authenticated'}
      persistCloud={isRealAuthenticated}
      cloudCourseId={cloudMeta?.courseId ?? null}
      cloudVisibility={cloudMeta?.visibility ?? null}
      isOwner={cloudMeta?.isOwner ?? false}
      visibilityBusy={visibilityBusy}
      initialSectionId={initialSectionId}
      onPublishCourse={() => void publishCloudCourse()}
      onRequireAuth={() => onRequireAuth('mentor_turn')}
      onStartFollowUp={startFollowUp}
      onChangeGoal={leavePlan}
      update={change => setPlan(now => now && now.id === plan.id ? change(now) : now)}
    />
  </div>

  const locale = goal.locale
  const activeEnrollments = savedEnrollments.slice(0, 4)
  const publicList = communityCourses.slice(0, 6)

  return <div ref={page}><main lang={locale} className="mx-auto max-w-[720px] px-5 pb-16 pt-6">
    {stage === 'guest'
      ? <button type="button" className={quiet} onClick={() => setStage('details')}>{t.backToDetails}</button>
      : <Link className={quiet} href={APP_ROUTES.home}>{t.backToGoal}</Link>}

    {stage === 'details' && <>
      <h1 tabIndex={-1} data-stage-heading className={`${heading} mt-2`}>{t.detailsTitle}</h1>
      {plan && !busy && <button type="button" className={quiet} onClick={() => setStage('plan')}>{t.backToPlan}</button>}
      <GoalDetails value={goal} onChange={changeGoal} onSubmit={() => void create()} busy={busy} error={error} t={t} />

      {activeEnrollments.length > 0 && (
        <section aria-labelledby="continue-courses-heading" className="mt-10 border-t border-border pt-7">
          <div className="flex items-center justify-between gap-2">
            <h2 id="continue-courses-heading" className="font-display text-2xl font-medium text-ink">
              {locale === 'hi' ? 'अपना कोर्स जारी रखें' : 'Continue your courses'}
            </h2>
            <Link href={APP_ROUTES.profile} className="text-xs font-semibold text-ink-muted hover:text-ink hover:underline">
              {locale === 'hi' ? 'प्रोफ़ाइल देखें' : 'View profile'}
            </Link>
          </div>
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
            {activeEnrollments.map(item => (
              <li key={item.enrollmentId} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink [overflow-wrap:anywhere]">{item.course.title}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    <span className="font-mono tabular-nums">
                      {item.sectionsCompleted}/{Math.max(1, item.sectionsTotal)}
                    </span>{' '}
                    {locale === 'hi' ? 'भाग पूरे' : 'sections completed'} · {item.course.estimatedMinutes} min
                  </p>
                </div>
                <Link
                  href={`/courses/plan?courseId=${encodeURIComponent(item.course.id)}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  {locale === 'hi' ? 'जारी रखें' : 'Continue'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {publicList.length > 0 && (
        <section aria-labelledby="community-courses-heading" className="mt-10 border-t border-border pt-7">
          <h2 id="community-courses-heading" className="font-display text-2xl font-medium text-ink">
            {locale === 'hi' ? 'प्रकाशित और समुदाय कोर्स' : 'Curated & community courses'}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {locale === 'hi'
              ? 'इन मुफ़्त कोर्स को सीधे खोलें और अपने हिसाब से अभ्यास करें।'
              : 'Open ready-made default courses and community-published courses directly without using AI credits.'}
          </p>
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
            {publicList.map(course => (
              <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-ink [overflow-wrap:anywhere]">{course.title}</p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                      {course.visibility === 'curated' ? (
                        <Sparkles className="h-3 w-3 text-pending" aria-hidden="true" />
                      ) : (
                        <Globe className="h-3 w-3 text-healthy" aria-hidden="true" />
                      )}
                      {course.visibility === 'curated' ? 'Curated' : 'Community'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {course.sectionsTotal} sections · {course.estimatedMinutes} min · {course.locale === 'hi' ? 'हिंदी' : 'English'}
                  </p>
                </div>
                <Link
                  href={`/courses/plan?courseId=${encodeURIComponent(course.slug ?? course.id)}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-page px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  {locale === 'hi' ? 'खोलें' : 'Open'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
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
