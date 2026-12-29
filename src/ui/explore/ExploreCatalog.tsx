'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  BookOpen,
  FlaskConical,
  Globe,
  PlayCircle,
  PlusCircle,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import type { Course, CourseLanguage } from '../../learning/contracts/course'
import {
  CONTENT_LANGUAGES,
  formatContentLanguageLabel,
  isContentLanguage,
  toUiLocale,
} from '../../learning/contracts/languages'
import { APP_ROUTES } from '../../learning/contracts/registry'
import type { StoredCourseSummary, StoredEnrollmentWithCourse } from '../../server/db/courses'
import { visualSkillRegistry } from '../canvas/registry'
import { cn } from '../cn'
import { writeGoal } from '../planner/storage'

type LangFilter = 'all' | CourseLanguage
type KindFilter = 'all' | 'guided' | 'curated' | 'community'

const QUICK_LANG_OPTIONS: readonly { id: LangFilter; label: string }[] = [
  { id: 'all', label: 'All languages' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'hinglish', label: 'Hinglish' },
]

const KIND_OPTIONS: readonly { id: KindFilter; label: string }[] = [
  { id: 'all', label: 'All courses' },
  { id: 'guided', label: 'Guided interactive' },
  { id: 'curated', label: 'Curated' },
  { id: 'community', label: 'Community' },
]

function formatCountBucket(n: number): string {
  if (n >= 100) return '100+'
  if (n >= 50) return '50+'
  if (n >= 25) return '25+'
  if (n >= 10) return '10+'
  return String(n)
}

function LearnerCountBadge({ enrolled, completed }: { enrolled?: number; completed?: number }) {
  if (!enrolled || enrolled <= 0) return null
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted tabular-nums">
      <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>
        {formatCountBucket(enrolled)} {enrolled === 1 ? 'learner' : 'learners'}
        {completed && completed > 0 ? ` · ${formatCountBucket(completed)} completed` : ''}
      </span>
    </span>
  )
}

export function ExploreCatalog({
  reviewedCourses,
  publicCourses,
  inProgressEnrollments,
  initialLang = 'all',
  initialKind = 'all',
  initialQuery = '',
}: {
  reviewedCourses: readonly Course[]
  publicCourses: readonly StoredCourseSummary[]
  inProgressEnrollments: readonly StoredEnrollmentWithCourse[]
  initialLang?: LangFilter
  initialKind?: KindFilter
  initialQuery?: string
}) {
  const router = useRouter()
  const [lang, setLang] = useState<LangFilter>(initialLang)
  const [kind, setKind] = useState<KindFilter>(initialKind)
  const [query, setQuery] = useState(initialQuery)
  const skills = useMemo(() => visualSkillRegistry.list(), [])
  const normalizedQuery = query.trim().toLowerCase()

  function updateFilter(nextLang: LangFilter, nextKind: KindFilter, nextQuery: string = query) {
    setLang(nextLang)
    setKind(nextKind)
    setQuery(nextQuery)
    try {
      const url = new URL(window.location.href)
      if (nextLang === 'all') url.searchParams.delete('lang')
      else url.searchParams.set('lang', nextLang)
      if (nextKind === 'all') url.searchParams.delete('kind')
      else url.searchParams.set('kind', nextKind)
      const qTrim = nextQuery.trim()
      if (!qTrim) url.searchParams.delete('q')
      else url.searchParams.set('q', qTrim)
      const nextUrl = url.pathname + url.search
      if (nextUrl !== window.location.pathname + window.location.search) {
        window.history.replaceState(null, '', nextUrl)
      }
    } catch {
      // Ignore history errors
    }
  }

  function createCourseFromSearch() {
    const topic = query.trim()
    if (topic) {
      const nextLang: CourseLanguage = lang === 'all' ? 'en' : lang
      writeGoal({
        goal: topic,
        experience: '',
        minutes: 15,
        locale: toUiLocale(nextLang),
        courseLanguage: nextLang,
      })
    }
    router.push('/courses/plan?intent=goal')
  }

  const matchesText = (...fields: (string | undefined | null)[]) => {
    if (!normalizedQuery) return true
    return fields.some(f => f?.toLowerCase().includes(normalizedQuery))
  }

  const filteredReviewed = useMemo(() => {
    if (kind !== 'all' && kind !== 'guided') return []
    return reviewedCourses.filter(c => {
      if (lang !== 'all' && lang !== 'en' && lang !== 'hi') return false
      if ((lang === 'en' || lang === 'hi') && !c.languages.includes(lang)) return false
      return matchesText(c.title.en, c.title.hi, c.summary.en, c.summary.hi, c.id)
    })
  }, [reviewedCourses, kind, lang, normalizedQuery])

  const filteredCurated = useMemo(() => {
    if (kind !== 'all' && kind !== 'curated') return []
    return publicCourses.filter(c => {
      if (c.visibility !== 'curated') return false
      if (
        lang !== 'all' &&
        c.courseLanguage !== lang &&
        c.locale !== lang &&
        !(c.availableLanguages ?? []).includes(lang)
      ) {
        return false
      }
      return matchesText(c.title, c.topic, c.goal, c.slug, formatContentLanguageLabel(c.courseLanguage))
    })
  }, [publicCourses, kind, lang, normalizedQuery])

  const filteredCommunity = useMemo(() => {
    if (kind !== 'all' && kind !== 'community') return []
    return publicCourses.filter(c => {
      if (c.visibility !== 'public') return false
      if (
        lang !== 'all' &&
        c.courseLanguage !== lang &&
        c.locale !== lang &&
        !(c.availableLanguages ?? []).includes(lang)
      ) {
        return false
      }
      return matchesText(c.title, c.topic, c.goal, c.slug, formatContentLanguageLabel(c.courseLanguage))
    })
  }, [publicCourses, kind, lang, normalizedQuery])

  const filteredSkills = useMemo(() => {
    return skills.filter(s =>
      matchesText(s.title.en, s.title.hi, s.subject, s.id, s.summary?.en, s.summary?.hi),
    )
  }, [skills, normalizedQuery])

  const totalMatches =
    filteredReviewed.length + filteredCurated.length + filteredCommunity.length

  return (
    <main className="mx-auto max-w-[1080px] px-5 pb-16 pt-8 text-ink" data-testid="explore-catalog">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
            Explore courses &amp; visual labs
          </h1>
          <p className="mt-2 max-w-[64ch] text-sm leading-relaxed text-ink-muted">
            Learn by doing with guided interactive simulators, curated multi-module courses, and
            courses published by the Jigyasa community — free to explore in English, Hindi, and Hinglish.
          </p>
        </div>
        <Link
          href="/courses/plan?intent=goal"
          className="inline-flex min-h-11 items-center gap-2 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          Create a custom course
        </Link>
      </header>

      {/* Continue Learning Strip for Signed-In Learners */}
      {inProgressEnrollments.length > 0 && (
        <section aria-labelledby="explore-continue" className="mt-6">
          <div className="flex items-center justify-between gap-2">
            <h2 id="explore-continue" className="text-base font-semibold text-ink">
              Continue where you left off
            </h2>
            <Link href={APP_ROUTES.profile} className="text-xs font-semibold text-ink-muted hover:text-ink hover:underline">
              All progress
            </Link>
          </div>
          <div className="mt-2.5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {inProgressEnrollments.map(item => {
              const total = Math.max(1, item.sectionsTotal)
              const pct = Math.min(100, Math.round((item.sectionsCompleted / total) * 100))
              return (
                <Link
                  key={item.enrollmentId}
                  href={`/courses/plan?courseId=${encodeURIComponent(item.course.id)}`}
                  className="flex flex-col justify-between gap-3 rounded-card border border-border bg-surface p-4 transition-colors hover:border-accent"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-ink line-clamp-2 [overflow-wrap:anywhere]">
                      {item.course.title}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      <span className="font-mono tabular-nums">
                        {item.sectionsCompleted}/{total}
                      </span>{' '}
                      sections completed · {item.course.estimatedMinutes} min
                    </p>
                    <div
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
                    >
                      <div
                        className="h-full rounded-full bg-healthy transition-all"
                        style={{ width: `${Math.max(pct > 0 ? 8 : 0, pct)}%` }}
                      />
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <PlayCircle className="h-4 w-4 text-accent" aria-hidden="true" />
                    Resume course
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              )
            })}
          </div>
        </section>
      )}

      {/* Search & Filter Bar */}
      <div className="mt-7 space-y-3 rounded-card border border-border bg-surface p-3.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={e => updateFilter(lang, kind, e.target.value)}
            placeholder="Search courses, topics, or simulations (e.g. quadratic, Git, Hindi, Bayes)…"
            aria-label="Search courses and simulations"
            data-testid="explore-search-input"
            className="min-h-11 w-full rounded-control border border-border bg-page pl-10 pr-10 text-sm text-ink placeholder:text-ink-muted focus:border-focus focus:outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => updateFilter(lang, kind, '')}
              className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-surface-muted hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Course category filter" className="flex flex-wrap gap-1.5">
            {KIND_OPTIONS.map(opt => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={kind === opt.id}
                onClick={() => updateFilter(lang, opt.id)}
                className={cn(
                  'min-h-11 rounded-control px-3 py-1.5 text-xs font-semibold transition-colors',
                  kind === opt.id
                    ? 'bg-accent text-white'
                    : 'bg-page text-ink-muted hover:bg-surface-muted hover:text-ink',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div role="group" aria-label="Language filter" className="flex flex-wrap items-center gap-1.5">
            {QUICK_LANG_OPTIONS.map(opt => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={lang === opt.id}
                onClick={() => updateFilter(opt.id, kind)}
                className={cn(
                  'min-h-11 rounded-control border px-3 py-1.5 text-xs font-medium transition-colors',
                  lang === opt.id
                    ? 'border-accent bg-surface-selected font-semibold text-ink'
                    : 'border-border bg-page text-ink-muted hover:text-ink',
                )}
              >
                {opt.label}
              </button>
            ))}
            <select
              aria-label="More Indian languages"
              value={lang !== 'all' && !['en', 'hi', 'hinglish'].includes(lang) ? lang : ''}
              onChange={e => {
                const v = e.target.value
                updateFilter(isContentLanguage(v) ? v : 'all', kind)
              }}
              className="min-h-11 rounded-control border border-border bg-page px-2.5 py-1.5 text-xs font-medium text-ink"
            >
              <option value="">More Indian languages…</option>
              {CONTENT_LANGUAGES.filter(l => !['en', 'hi', 'hinglish'].includes(l.code)).map(item => (
                <option key={item.code} value={item.code} lang={item.bcp47}>
                  {item.nativeLabel} ({item.englishLabel})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {totalMatches === 0 && (
        <div className="mt-8 rounded-card border border-border bg-surface p-6 text-center">
          <p className="text-sm font-medium text-ink">
            {query.trim()
              ? `No courses match "${query.trim()}" yet.`
              : 'No courses match these filters yet.'}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Reset filters to view all available courses, or generate a custom course in your preferred language.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => updateFilter('all', 'all', '')}
              className="inline-flex min-h-11 items-center rounded-control border border-border bg-page px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
            >
              Show all courses
            </button>
            <button
              type="button"
              onClick={createCourseFromSearch}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              {query.trim() ? `Generate course on "${query.trim().slice(0, 32)}"` : 'Create custom course'}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* 1. Guided Interactive Courses */}
      {filteredReviewed.length > 0 && (
        <section aria-labelledby="guided-heading" className="mt-8">
          <h2 id="guided-heading" className="font-display text-2xl font-medium text-ink">
            Guided interactive courses
          </h2>
          <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
            {filteredReviewed.map(course => (
              <Link
                key={course.id}
                href={APP_ROUTES.course(course.id)}
                className="flex flex-col justify-between gap-3 rounded-card border border-border bg-surface p-5 transition-colors hover:border-accent"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-selected px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      Guided simulator
                    </span>
                    <span className="text-xs text-ink-muted">
                      {course.estimatedMinutes} min · English &amp; हिन्दी
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-lg font-semibold text-ink">{course.title.en}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">{course.summary.en}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                  Start interactive course
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 2. Curated Multi-Module Courses */}
      {filteredCurated.length > 0 && (
        <section aria-labelledby="curated-heading" className="mt-9">
          <h2 id="curated-heading" className="font-display text-2xl font-medium text-ink">
            Curated courses
          </h2>
          <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
            {filteredCurated.map(course => (
              <Link
                key={course.id}
                href={`/courses/plan?courseId=${encodeURIComponent(course.slug ?? course.id)}`}
                className="flex flex-col justify-between gap-3 rounded-card border border-border bg-surface p-5 transition-colors hover:border-accent"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                      <Sparkles className="h-3 w-3 text-pending" aria-hidden="true" />
                      Curated · {course.topic}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {course.sectionsTotal} sections · {course.estimatedMinutes} min ·{' '}
                      {formatContentLanguageLabel(course.courseLanguage)}
                      {course.availableLanguages && course.availableLanguages.length > 0
                        ? ` · +${course.availableLanguages.length} ${course.availableLanguages.length === 1 ? 'lang' : 'langs'}`
                        : ''}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-base font-semibold text-ink [overflow-wrap:anywhere]">
                    {course.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted line-clamp-2">
                    {course.goal}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                    Open course
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <LearnerCountBadge
                    enrolled={course.enrolledCount}
                    completed={course.completedCount}
                  />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 3. Community-Published Courses */}
      {filteredCommunity.length > 0 && (
        <section aria-labelledby="community-heading" className="mt-9" data-testid="explore-community-section">
          <h2 id="community-heading" className="font-display text-2xl font-medium text-ink">
            Community-published courses
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            Courses generated and published by learners on Jigyasa. Your progress and answers stay private to your account.
          </p>
          <div className="mt-3 grid gap-3.5 sm:grid-cols-2">
            {filteredCommunity.map(course => (
              <Link
                key={course.id}
                href={`/courses/plan?courseId=${encodeURIComponent(course.id)}`}
                className="flex flex-col justify-between gap-3 rounded-card border border-border bg-surface p-5 transition-colors hover:border-accent"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                      <Globe className="h-3 w-3 text-healthy" aria-hidden="true" />
                      Community
                    </span>
                    <span className="text-xs text-ink-muted">
                      {course.sectionsTotal} sections · {course.estimatedMinutes} min ·{' '}
                      {formatContentLanguageLabel(course.courseLanguage)}
                      {course.availableLanguages && course.availableLanguages.length > 0
                        ? ` · +${course.availableLanguages.length} ${course.availableLanguages.length === 1 ? 'lang' : 'langs'}`
                        : ''}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-base font-semibold text-ink [overflow-wrap:anywhere]">
                    {course.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted line-clamp-2">
                    {course.goal}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                    Start learning
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <LearnerCountBadge
                    enrolled={course.enrolledCount}
                    completed={course.completedCount}
                  />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 4. Interactive Visual Simulations */}
      <section aria-labelledby="sims-heading" className="mt-10 border-t border-border pt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="sims-heading" className="font-display text-2xl font-medium text-ink">
              Interactive visual simulations
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              Jump straight into hands-on math, physics, chemistry, biology, finance, and system design sandboxes.
            </p>
          </div>
          <Link
            href={APP_ROUTES.lab}
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink hover:underline"
          >
            Open full Visual Lab
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredSkills.map(skill => (
            <Link
              key={skill.id}
              href={`/lab?tab=skills&skill=${encodeURIComponent(skill.id)}`}
              className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface px-4 py-3 text-sm font-medium text-ink transition-colors hover:border-accent hover:bg-page"
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <FlaskConical className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                <span className="truncate">{skill.title.en}</span>
              </span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
            </Link>
          ))}
        </div>
        {filteredSkills.length === 0 && (
          <p className="mt-3 text-xs text-ink-muted">
            No visual simulations match "{query.trim()}".
          </p>
        )}
      </section>
    </main>
  )
}
