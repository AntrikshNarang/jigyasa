import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { PLANNER_ROUTE } from '../../../ui/planner/storage'
import { APP_ROUTES } from '../../../learning/contracts/registry'
import { content } from '../../../ui/shell/content'
import { Affordability, Breadcrumbs, Details, Unavailable } from '../../../ui/shell/Entry'

export default async function CoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const course = await content.getCourse((await params).courseId)
  if (!course) return <Unavailable />
  return <><Breadcrumbs course={course} />
  <main className="mx-auto max-w-3xl space-y-6 px-5 py-12">
    <Details course={course} />
    <h1 className="font-display text-4xl font-medium tracking-tight">{course.title.en}</h1>
    <p lang="hi" className="text-xl text-ink-muted">{course.title.hi}</p>
    <p className="leading-relaxed text-ink">{course.summary.en}</p>
    <p lang="hi" className="text-sm leading-relaxed text-ink-muted">{course.summary.hi}</p>
    <section className="rounded-card border border-border bg-surface p-6">
      <h2 className="mb-4 text-xl font-semibold">What you’ll learn</h2>
      <ul className="list-disc space-y-3 pl-5 marker:text-accent">
        {course.objectives.map(item => <li key={item.en}>{item.en}</li>)}
      </ul>
    </section>
    <h2 className="text-xl font-semibold">Interactive guided lesson</h2>
    <ol className="space-y-3">{course.lessons.map((ref, index) => <li key={`${ref.lessonId}@${ref.revision}`}>
      <Link className="block rounded-control bg-accent p-4 font-medium text-white transition-colors hover:bg-accent-hover"
        href={`${APP_ROUTES.lesson(ref.lessonId)}@${ref.revision}`}>
        {index + 1}. {ref.title.en} →
        <span className="mt-1 block text-sm font-normal text-white/85">{ref.estimatedMinutes} min · {ref.lessonId}@{ref.revision}</span>
      </Link>
    </li>)}</ol>
    <Affordability />
    <section id="planner" className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <Link className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-accent hover:underline" href={`${PLANNER_ROUTE}?intent=goal`}>
        Set a learning goal <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
      <Link className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink hover:underline" href="/explore?kind=guided">
        Browse all guided simulators <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </section>
  </main></>
}
