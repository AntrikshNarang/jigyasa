import Link from 'next/link'
import {
  ArrowRight,
  ArrowUpRight,
  Gauge,
  Globe,
  Laptop,
  PlayCircle,
  Server,
  Sigma,
  Sparkles,
  Timer,
  Waypoints,
} from 'lucide-react'
import { APP_ROUTES } from '../learning/contracts/registry'
import { getServerAuthSession } from '../server/auth/supabase'
import { listPublicCourses, listUserCoursesAndEnrollments } from '../server/db/courses'
import { content } from '../ui/shell/content'
import { Details, Entry, Affordability } from '../ui/shell/Entry'
import { Goal, Lab } from '../ui/shell/Home'

export default async function Page() {
  const [{ courses }, publicCoursesRes, session] = await Promise.all([
    content.getCatalogue(),
    listPublicCourses(6),
    getServerAuthSession(),
  ])

  const activeEnrollment =
    session.status === 'authenticated'
      ? (await listUserCoursesAndEnrollments(session)).enrollments.find(e => e.status !== 'completed') ?? null
      : null

  const featuredPublic = publicCoursesRes.courses.slice(0, 4)

  return <div className="hub" id="home">
    <main className="desk">
      <div className="goal-band">
        <Goal />
        <section className="quick-start">
          <Entry />
          <span className="text-xs text-ink-muted">10 min · Free without sign-in</span>
        </section>

        {activeEnrollment && (
          <section
            aria-label="Continue where you left off"
            data-testid="home-continue-banner"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-ink-muted">Continue where you left off</p>
              <p className="truncate text-sm font-semibold text-ink">{activeEnrollment.course.title}</p>
            </div>
            <Link
              href={`/courses/plan?courseId=${encodeURIComponent(activeEnrollment.course.id)}`}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
              Continue ({activeEnrollment.sectionsCompleted}/{Math.max(1, activeEnrollment.sectionsTotal)})
            </Link>
          </section>
        )}
      </div>

      <Lab />

      <section id="courses" aria-label="Explore courses">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2>Explore courses</h2>
          <Link
            href={APP_ROUTES.explore}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink hover:underline"
          >
            Browse all courses
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {courses.map(course => <Link className="course" key={course.id} href={APP_ROUTES.course(course.id)}>
          {course.id === 'system-design-lb' && <div className="course-art" aria-hidden="true">
            <Laptop /><Waypoints /><span><Server /><Server /></span>
          </div>}
          {course.id === 'maths-fractions' && <div className="course-art" aria-hidden="true">
            <Sigma />
            <div className="flex flex-col gap-1.5 w-16">
              <div className="grid grid-cols-2 gap-1 h-3">
                <i className="rounded-xs bg-signal block" />
                <i className="rounded-xs bg-node block" />
              </div>
              <div className="grid grid-cols-4 gap-1 h-3">
                <i className="rounded-xs bg-signal block" />
                <i className="rounded-xs bg-signal block" />
                <i className="rounded-xs bg-node block" />
                <i className="rounded-xs bg-node block" />
              </div>
            </div>
          </div>}
          {course.id === 'physics-motion' && <div className="course-art" aria-hidden="true">
            <Gauge /><ArrowRight /><Timer />
          </div>}
          <div className="course-copy">
            <h3>{course.title.en}</h3>
            <Details course={course} />
          </div>
          <span className="course-action">View course <ArrowUpRight aria-hidden="true" /></span>
        </Link>)}

        {featuredPublic.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {featuredPublic.map(course => (
              <Link
                key={course.id}
                href={`/courses/plan?courseId=${encodeURIComponent(course.slug ?? course.id)}`}
                className="flex flex-col justify-between gap-2.5 rounded-card border border-border bg-surface p-4 transition-colors hover:border-accent"
              >
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                    {course.visibility === 'curated' ? (
                      <Sparkles className="h-3 w-3 text-pending" aria-hidden="true" />
                    ) : (
                      <Globe className="h-3 w-3 text-healthy" aria-hidden="true" />
                    )}
                    {course.visibility === 'curated' ? `Curated · ${course.topic}` : 'Community'}
                  </span>
                  <h3 className="mt-2 text-base font-semibold leading-snug text-ink [overflow-wrap:anywhere]">
                    {course.title}
                  </h3>
                  <p className="mt-1 text-xs text-ink-muted">
                    {course.sectionsTotal} sections · {course.estimatedMinutes} min ·{' '}
                    {course.courseLanguage === 'hinglish'
                      ? 'Hinglish'
                      : course.locale === 'hi'
                        ? 'हिन्दी'
                        : 'English'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
                  Open course <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        )}

        <Affordability />
      </section>
    </main>
  </div>
}
