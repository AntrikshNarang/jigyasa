'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  BookOpen,
  Bot,
  CheckCircle2,
  CircleUserRound,
  Clock,
  Globe,
  Info,
  Loader2,
  Lock,
  PlayCircle,
  PlusCircle,
  Share2,
  Square,
  Trophy,
  Volume2,
} from 'lucide-react'
import { VOICE_PRESETS, type VoicePresetId } from '../../learning/contracts/speech'
import type { ProfileDashboardData } from '../../server/db/profiles'
import { emitLearningToast } from '../canvas/FeedbackToast'
import { cn } from '../cn'
import { playAiVoice, type Playback } from '../planner/voice'
import { setPreferredVoice } from '../voice/voicePrefs'

function formatShortDate(iso: string | null, useLocalTz: boolean): string {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      ...(useLocalTz ? {} : { timeZone: 'UTC' }),
    }).format(new Date(iso))
  } catch {
    return ''
  }
}

function formatResetLabel(resetsAtIso: string, useLocalTz: boolean): string {
  if (!useLocalTz) return 'resets at 12:00 AM IST'
  try {
    const target = new Date(resetsAtIso)
    const diffMs = Math.max(0, target.getTime() - Date.now())
    const hours = Math.floor(diffMs / 3_600_000)
    const mins = Math.floor((diffMs % 3_600_000) / 60_000)
    const localTime = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(target)
    const countdown = hours > 0 ? `${hours}h ${mins}m` : `${Math.max(1, mins)}m`
    return `resets in ${countdown} (${localTime})`
  } catch {
    return 'resets at 12:00 AM IST'
  }
}

const KNOWN_LESSON_TITLES: Record<string, string> = {
  'lb-health': 'Load balancing: health checks & failover',
  'fractions-visual': 'Equivalent fractions & visual comparison',
  'motion-speed': 'Speed, unit conversion & motion',
}

function formatLessonTitle(lessonId: string): string {
  return KNOWN_LESSON_TITLES[lessonId] ?? `Guided lesson: ${lessonId}`
}

function surfaceLabel(surface: 'lesson' | 'sandbox' | 'section'): { label: string; href: (refId: string) => string } {
  if (surface === 'lesson') {
    return { label: 'In-Lesson Mentor', href: refId => `/lessons/${encodeURIComponent(refId)}` }
  }
  if (surface === 'sandbox') {
    return { label: 'Open Sandbox', href: () => '/lab?tab=sandbox' }
  }
  return {
    label: 'Course AI Tutor',
    href: refId => {
      const idx = refId.indexOf(':')
      if (idx > 0) {
        const courseId = refId.slice(0, idx)
        const sectionId = refId.slice(idx + 1)
        if (courseId && sectionId) {
          return `/courses/plan?courseId=${encodeURIComponent(courseId)}&section=${encodeURIComponent(sectionId)}`
        }
      }
      return '/courses/plan'
    },
  }
}

export function ProfileDashboard({ initial }: { initial: ProfileDashboardData }) {
  const [data, setData] = useState(initial)
  const [mounted, setMounted] = useState(false)
  const [avatarFailed, setAvatarFailed] = useState(false)
  const [savingVisibilityId, setSavingVisibilityId] = useState<string | null>(null)
  const [pendingPublishCourse, setPendingPublishCourse] = useState<{
    id: string
    title: string
  } | null>(null)
  const [savingLeaderboard, setSavingLeaderboard] = useState(false)
  const [savingVoice, setSavingVoice] = useState<VoicePresetId | null>(null)
  const [previewVoiceState, setPreviewVoiceState] = useState<{
    id: VoicePresetId
    status: 'loading' | 'playing'
  } | null>(null)
  const previewPlaybackRef = useRef<Playback | null>(null)

  useEffect(() => {
    setMounted(true)
    setPreferredVoice(initial.profile.preferredVoice)
    return () => previewPlaybackRef.current?.stop()
  }, [initial.profile.preferredVoice])

  async function selectVoicePreset(nextVoice: VoicePresetId) {
    if (savingVoice || profile.preferredVoice === nextVoice) return
    setSavingVoice(nextVoice)
    setPreferredVoice(nextVoice)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ preferredVoice: nextVoice }),
      })
      const json = (await res.json()) as { ok: boolean }
      if (!res.ok || !json.ok) {
        emitLearningToast({
          tone: 'hint',
          title: 'Voice updated on this device',
          detail: 'Apply database migration 0012 to sync this voice preference across devices.',
        })
      } else {
        const meta = VOICE_PRESETS.find(v => v.id === nextVoice)
        emitLearningToast({
          tone: 'success',
          title: `Default tutor voice: ${meta?.label ?? nextVoice}`,
          detail: 'All lessons, courses, and AI mentors will now speak with this voice.',
        })
      }
      setData(prev => ({
        ...prev,
        profile: { ...prev.profile, preferredVoice: nextVoice },
      }))
    } catch {
      emitLearningToast({
        tone: 'error',
        title: 'Could not save voice preference',
        detail: 'Check your connection and try again.',
      })
    } finally {
      setSavingVoice(null)
    }
  }

  async function togglePreviewVoice(presetId: VoicePresetId) {
    if (previewVoiceState?.id === presetId) {
      previewPlaybackRef.current?.stop()
      previewPlaybackRef.current = null
      setPreviewVoiceState(null)
      return
    }
    previewPlaybackRef.current?.stop()
    const preset = VOICE_PRESETS.find(v => v.id === presetId)
    const sample =
      presetId === 'shubh'
        ? 'Namaste! Main Shubh hoon, aapka Jigyasa AI mentor. Chaliye aaj kuch naya seekhte hain.'
        : 'Namaste! Main Ritu hoon, aapki Jigyasa AI mentor. Chaliye aaj kuch naya seekhte hain.'
    setPreviewVoiceState({ id: presetId, status: 'loading' })
    const playback = playAiVoice(
      sample,
      'hi-IN',
      () => setPreviewVoiceState({ id: presetId, status: 'playing' }),
      { lessonId: 'custom-course', scriptRevision: `voice-preview-${presetId}`, voice: presetId },
    )
    previewPlaybackRef.current = playback
    const ok = await playback.finished
    if (previewPlaybackRef.current === playback) {
      previewPlaybackRef.current = null
      setPreviewVoiceState(null)
      if (!ok) {
        emitLearningToast({
          tone: 'hint',
          title: `${preset?.label ?? presetId} preview unavailable`,
          detail: 'AI voice preview could not play right now — check your daily allowance or try again.',
        })
      }
    }
  }

  const { profile, allowance, stats } = data
  const spentRatio =
    allowance.summary.dailyCapInr > 0
      ? Math.min(100, Math.round((allowance.summary.spentInr / allowance.summary.dailyCapInr) * 100))
      : 0
  const isLimitReached = allowance.summary.mode === 'guided_only' || allowance.summary.remainingInr <= 0

  async function toggleLeaderboardVisibility() {
    if (savingLeaderboard) return
    const nextValue = !profile.showOnLeaderboard
    setSavingLeaderboard(true)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ showOnLeaderboard: nextValue }),
      })
      const json = (await res.json()) as { ok: boolean }
      if (!res.ok || !json.ok) {
        emitLearningToast({
          tone: 'error',
          title: 'Could not update leaderboard setting',
          detail: 'Apply the database migrations first, then try again.',
        })
        return
      }
      setData(prev => ({
        ...prev,
        profile: { ...prev.profile, showOnLeaderboard: nextValue },
      }))
      emitLearningToast({
        tone: 'success',
        title: nextValue ? 'Visible on Leaderboard' : 'Hidden from Leaderboard',
        detail: nextValue
          ? 'Your aggregate learning progress now appears on /leaderboard.'
          : 'Your profile is now private and excluded from /leaderboard.',
      })
    } catch {
      emitLearningToast({
        tone: 'error',
        title: 'Network error',
        detail: 'Could not save your privacy preference right now.',
      })
    } finally {
      setSavingLeaderboard(false)
    }
  }

  async function confirmPublishCourse(courseId: string) {
    if (savingVisibilityId) return
    setPendingPublishCourse(null)
    setSavingVisibilityId(courseId)
    try {
      const res = await fetch(`/api/courses/saved/${encodeURIComponent(courseId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ visibility: 'public' }),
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
              : 'Could not publish course',
          detail:
            json.code === 'COURSE_INCOMPLETE'
              ? `Open the course and load all sections first (${json.expandedCount ?? 0}/${json.requiredCount ?? 0} ready).`
              : 'Please make sure the database migrations are applied and try again.',
        })
        return
      }
      setData(prev => ({
        ...prev,
        createdCourses: prev.createdCourses.map(c =>
          c.id === courseId ? { ...c, visibility: 'public' } : c,
        ),
        stats: {
          ...prev.stats,
          publishedCourses: prev.createdCourses.filter(c =>
            c.id === courseId ? true : c.visibility === 'public',
          ).length,
        },
      }))
      emitLearningToast({
        tone: 'success',
        title: 'Course published permanently',
        detail: 'Other learners can now discover and enroll in this course without seeing your answers.',
      })
    } catch {
      emitLearningToast({
        tone: 'error',
        title: 'Network error',
        detail: 'Could not publish course right now.',
      })
    } finally {
      setSavingVisibilityId(null)
    }
  }

  const inProgressLessons = data.lessonCheckpoints.filter(cp => !cp.isCompleted)
  const completedLessons = data.lessonCheckpoints.filter(cp => cp.isCompleted)

  return (
    <main className="mx-auto max-w-[1120px] px-5 pb-16 pt-8 text-ink" data-testid="profile-dashboard">
      {/* Learner Identity & Compact Summary Strip */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div className="flex items-center gap-4">
          {profile.avatarUrl && !avatarFailed ? (
            <img
              src={profile.avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-14 w-14 shrink-0 rounded-full object-cover ring-1 ring-border"
            />
          ) : (
            <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
              <CircleUserRound className="h-8 w-8" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
              {profile.displayName}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
              <span className="font-mono tabular-nums text-ink">{stats.coursesStarted}</span> started
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-ink">{stats.coursesCompleted}</span> completed
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-ink">{stats.lessonsCompleted}</span> guided lessons
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-ink">{stats.publishedCourses}</span> published
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/courses/plan"
            className="inline-flex min-h-11 items-center gap-2 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            New learning plan
          </Link>
          <Link
            href="/leaderboard"
            className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            <Trophy className="h-4 w-4" aria-hidden="true" />
            Leaderboard
          </Link>
        </div>
      </header>

      {!data.dbReady && (
        <div
          role="status"
          data-testid="profile-db-pending"
          className="mt-6 flex items-start gap-3 rounded-card border border-pending/40 bg-surface-selected px-4 py-3.5 text-sm text-ink"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
          <p className="leading-relaxed">
            Your Google account is active. Cloud course history, checkpoints, and leaderboard sync will
            appear here automatically as soon as your progress syncs.
          </p>
        </div>
      )}

      {/* Main Content + Daily Allowance Rail */}
      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
        <div className="space-y-8 min-w-0">
          {/* 1. Continue Learning */}
          <section aria-labelledby="continue-heading">
            <div className="flex items-center justify-between gap-2">
              <h2 id="continue-heading" className="font-display text-2xl font-medium tracking-tight text-ink">
                Continue learning
              </h2>
              <Link href="/explore" className="text-sm font-semibold text-ink-muted hover:text-ink hover:underline">
                Explore catalog
              </Link>
            </div>

            {data.inProgressCourses.length === 0 && inProgressLessons.length === 0 ? (
              <div className="mt-3 rounded-card border border-border bg-surface p-5">
                <p className="text-sm text-ink-muted">
                  You have no courses or guided lessons in progress yet. Start a hands-on lesson or create a personalized plan.
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    href="/lessons/lb-health"
                    className="inline-flex min-h-11 items-center gap-2 rounded-control bg-signal px-4 py-2 text-sm font-semibold text-ink hover:opacity-90"
                  >
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    Start Load Balancing lesson
                  </Link>
                  <Link
                    href="/courses/plan?intent=goal"
                    className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-page px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
                  >
                    Create a custom course
                  </Link>
                </div>
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
                {inProgressLessons.map(cp => (
                  <li key={`lesson-${cp.lessonId}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">{formatLessonTitle(cp.lessonId)}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        <span className="font-mono tabular-nums">
                          {cp.completedSteps}/{cp.totalSteps}
                        </span>{' '}
                        steps completed · updated {formatShortDate(cp.updatedAt, mounted)}
                      </p>
                    </div>
                    <Link
                      href={`/lessons/${encodeURIComponent(cp.lessonId)}`}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                    >
                      Resume
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
                {data.inProgressCourses.map(item => (
                  <li key={item.enrollmentId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink [overflow-wrap:anywhere]">{item.course.title}</p>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        <span className="font-mono tabular-nums">
                          {item.sectionsCompleted}/{Math.max(1, item.sectionsTotal)}
                        </span>{' '}
                        sections · {item.course.estimatedMinutes} min · {item.course.locale === 'hi' ? 'Hindi' : 'English'}
                      </p>
                    </div>
                    <Link
                      href={`/courses/plan?courseId=${encodeURIComponent(item.course.id)}`}
                      className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                    >
                      Continue
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 2. My Created Courses (with Publish Online / Private toggle) */}
          <section aria-labelledby="created-heading">
            <h2 id="created-heading" className="font-display text-2xl font-medium tracking-tight text-ink">
              My created courses
            </h2>
            {data.createdCourses.length === 0 ? (
              <p className="mt-2.5 text-sm text-ink-muted">
                Custom courses you generate in the planner appear here so you can keep them private or publish them for other learners.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
                {data.createdCourses.map(course => {
                  const isPublic = course.visibility === 'public'
                  const busy = savingVisibilityId === course.id
                  return (
                    <li key={course.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/courses/plan?courseId=${encodeURIComponent(course.id)}`}
                            className="font-semibold text-ink hover:underline [overflow-wrap:anywhere]"
                          >
                            {course.title}
                          </Link>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
                              isPublic
                                ? 'bg-surface-selected text-ink'
                                : 'bg-surface-muted text-ink-muted',
                            )}
                          >
                            {isPublic ? (
                              <Globe className="h-3 w-3 text-healthy" aria-hidden="true" />
                            ) : (
                              <Lock className="h-3 w-3" aria-hidden="true" />
                            )}
                            {isPublic ? 'Public' : 'Private'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {course.sectionsTotal} sections · {course.estimatedMinutes} min · updated {formatShortDate(course.updatedAt, mounted)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {!isPublic && (
                          <button
                            type="button"
                            disabled={busy}
                            data-testid="profile-publish-btn"
                            onClick={() => setPendingPublishCourse({ id: course.id, title: course.title })}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
                          >
                            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {busy ? 'Publishing…' : 'Publish online'}
                          </button>
                        )}
                        <Link
                          href={`/courses/plan?courseId=${encodeURIComponent(course.id)}`}
                          className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                        >
                          Open
                        </Link>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {/* 3. Completed Courses & Guided Checkpoints */}
          <section aria-labelledby="completed-heading">
            <h2 id="completed-heading" className="font-display text-2xl font-medium tracking-tight text-ink">
              Completed milestones
            </h2>
            {data.completedCourses.length === 0 && completedLessons.length === 0 ? (
              <p className="mt-2.5 text-sm text-ink-muted">
                Completed courses and guided lessons will show up here along with your completion dates.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
                {completedLessons.map(cp => (
                  <li key={`done-lesson-${cp.lessonId}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-healthy" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-ink">{formatLessonTitle(cp.lessonId)}</p>
                        <p className="text-xs text-ink-muted">
                          All {cp.totalSteps} steps mastered · {formatShortDate(cp.updatedAt, mounted)}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={`/lessons/${encodeURIComponent(cp.lessonId)}`}
                      className="text-xs font-semibold text-ink-muted hover:text-ink hover:underline"
                    >
                      Review
                    </Link>
                  </li>
                ))}
                {data.completedCourses.map(item => (
                  <li key={`done-${item.enrollmentId}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-healthy" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-semibold text-ink [overflow-wrap:anywhere]">{item.course.title}</p>
                        <p className="text-xs text-ink-muted">
                          {item.sectionsCompleted} sections completed · {formatShortDate(item.completedAt ?? item.lastOpenedAt, mounted)}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={`/courses/plan?courseId=${encodeURIComponent(item.course.id)}`}
                      className="text-xs font-semibold text-ink-muted hover:text-ink hover:underline"
                    >
                      Revisit
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 4. Recent AI Mentor Chats */}
          <section aria-labelledby="threads-heading">
            <h2 id="threads-heading" className="font-display text-2xl font-medium tracking-tight text-ink">
              Recent AI mentor chats
            </h2>
            {data.recentThreads.length === 0 ? (
              <p className="mt-2.5 text-sm text-ink-muted">
                Conversations with the In-Lesson Mentor, Open Sandbox Flow Mentor, and Course AI Tutor are saved here automatically when you ask questions.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border overflow-hidden rounded-card border border-border bg-surface">
                {data.recentThreads.map(thread => {
                  const meta = surfaceLabel(thread.surface)
                  const lastTurn = thread.messages[thread.messages.length - 1]
                  return (
                    <li key={thread.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                          <Bot className="h-4 w-4 shrink-0 text-mentor" aria-hidden="true" />
                          <span className="truncate">{thread.title || thread.refId}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted truncate">
                          {meta.label} · <span className="font-mono tabular-nums">{thread.messageCount}</span> turns
                          {lastTurn?.userQuestion ? ` · “${lastTurn.userQuestion}”` : ''}
                        </p>
                      </div>
                      <Link
                        href={meta.href(thread.refId)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                      >
                        Open
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>

        {/* Right Column: Daily AI Allowance & Privacy */}
        <aside className="space-y-5">
          <section
            aria-labelledby="allowance-heading"
            className="rounded-card border border-border bg-surface p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="allowance-heading" className="text-base font-semibold text-ink">
                Daily AI allowance
              </h2>
              <span
                className={cn(
                  'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                  isLimitReached
                    ? 'bg-surface-selected text-offline'
                    : 'bg-surface-muted text-healthy',
                )}
              >
                {isLimitReached ? 'Limit reached' : 'Active'}
              </span>
            </div>

            <div className="mt-4 flex items-baseline justify-between gap-2">
              <p className="font-mono text-2xl font-semibold tabular-nums text-ink">
                ₹{allowance.summary.spentInr.toFixed(2)}
              </p>
              <p className="font-mono text-xs tabular-nums text-ink-muted">
                of ₹{allowance.summary.dailyCapInr.toFixed(2)} daily cap
              </p>
            </div>

            <div
              role="progressbar"
              aria-valuenow={spentRatio}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Daily AI allowance used"
              className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-surface-muted"
            >
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  isLimitReached ? 'bg-offline' : spentRatio >= 80 ? 'bg-pending' : 'bg-accent',
                )}
                style={{ width: `${spentRatio}%` }}
              />
            </div>

            <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-muted">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Remaining <strong className="font-mono tabular-nums text-ink">₹{allowance.summary.remainingInr.toFixed(2)}</strong> · {formatResetLabel(allowance.summary.resetsAt, mounted)}
              </span>
            </p>

            <dl className="mt-4 space-y-2 border-t border-border pt-3.5 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted">Course outlines today</dt>
                <dd className="font-mono tabular-nums font-medium text-ink">
                  {allowance.operationCounts.course_plan} / {allowance.operationLimits.course_plan}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted">Sections expanded</dt>
                <dd className="font-mono tabular-nums font-medium text-ink">
                  {allowance.operationCounts.section_expand} / {allowance.operationLimits.section_expand}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted">AI mentor turns</dt>
                <dd className="font-mono tabular-nums font-medium text-ink">
                  {allowance.operationCounts.mentor_turn} / {allowance.operationLimits.mentor_turn}
                </dd>
              </div>
            </dl>

            <p className="mt-4 rounded-control bg-page p-3 text-xs leading-relaxed text-ink-muted">
              Guided lessons, Visual Lab simulations, and free guided mentor prompts never consume your daily AI allowance.
            </p>
            {process.env.NODE_ENV !== 'production' && allowance.trackingSource === 'dev_memory' && (
              <p className="mt-2 text-[11px] text-ink-muted">
                Dev preview meter: add SUPABASE_SERVICE_ROLE_KEY to track spend in Postgres.
              </p>
            )}
          </section>

          <section
            aria-labelledby="preferences-heading"
            data-testid="profile-voice-preferences"
            className="rounded-card border border-border bg-surface p-5"
          >
            <h2 id="preferences-heading" className="text-base font-semibold text-ink">
              Voice &amp; learning preferences
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Choose the default Sarvam AI tutor voice used across lessons, courses, and mentors in all 11 Indian languages.
            </p>
            <div role="radiogroup" aria-label="Default AI tutor voice" className="mt-3.5 space-y-2">
              {VOICE_PRESETS.map(preset => {
                const selected = profile.preferredVoice === preset.id
                const isPreviewing = previewVoiceState?.id === preset.id
                return (
                  <div
                    key={preset.id}
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-control border p-3 transition-colors',
                      selected
                        ? 'border-accent bg-surface-selected'
                        : 'border-border bg-page hover:bg-surface-muted',
                    )}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`voice-preset-${preset.id}`}
                      disabled={savingVoice !== null}
                      onClick={() => void selectVoicePreset(preset.id)}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                          selected ? 'border-accent bg-accent' : 'border-ink-muted bg-surface',
                        )}
                      >
                        {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                          {preset.label}
                          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium capitalize text-ink-muted">
                            {preset.gender}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-xs text-ink-muted">{preset.tagline}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={
                        isPreviewing
                          ? `Stop ${preset.label} preview`
                          : `Preview ${preset.label} voice`
                      }
                      onClick={() => void togglePreviewVoice(preset.id)}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-control border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                    >
                      {isPreviewing && previewVoiceState?.status === 'loading' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-mentor" aria-hidden="true" />
                      ) : isPreviewing ? (
                        <Square className="h-3 w-3 fill-current text-mentor" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5 text-mentor" aria-hidden="true" />
                      )}
                      {isPreviewing ? 'Stop' : 'Sample'}
                    </button>
                  </div>
                )
              })}
            </div>
          </section>

          <section
            aria-labelledby="privacy-heading"
            className="rounded-card border border-border bg-surface p-5"
          >
            <h2 id="privacy-heading" className="text-base font-semibold text-ink">
              Leaderboard visibility
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              Only your display name, avatar, and course counts appear on the public leaderboard. Private courses and quiz answers are never shared.
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={profile.showOnLeaderboard}
              disabled={savingLeaderboard}
              data-testid="leaderboard-visibility-toggle"
              onClick={() => void toggleLeaderboardVisibility()}
              className="mt-3.5 inline-flex min-h-11 w-full items-center justify-between gap-2 rounded-control border border-border bg-page px-3.5 py-2 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
            >
              <span>Show me on Leaderboard</span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                  profile.showOnLeaderboard
                    ? 'bg-accent text-white'
                    : 'bg-surface-muted text-ink-muted',
                )}
              >
                {profile.showOnLeaderboard ? 'On' : 'Off'}
              </span>
            </button>
          </section>
        </aside>
      </div>

      {pendingPublishCourse && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-publish-title"
          data-testid="profile-publish-confirm-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-md rounded-card border border-border bg-surface p-6 text-ink">
            <h2 id="profile-publish-title" className="font-display text-2xl font-medium text-ink">
              Publish course for everyone?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              <strong className="text-ink">{pendingPublishCourse.title}</strong> will become visible to
              every learner on Jigyasa. Once published, its sections are locked so enrolled learners
              never lose progress, and it cannot be made private again.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingPublishCourse(null)}
                className="inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-page px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="profile-publish-confirm-submit"
                onClick={() => void confirmPublishCourse(pendingPublishCourse.id)}
                className="inline-flex min-h-11 items-center justify-center rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
              >
                Publish permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
