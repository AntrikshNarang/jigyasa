'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { Locale } from '../../learning/contracts/common'
import { lessonSection, visualLessons } from '../../learning/visualLessons'
import { COPY } from './copy'
import { SectionPractice } from './SectionPractice'
import { noProgress, PLANNER_ROUTE, type Progress } from './storage'
import { field, heading, quiet } from './styles'

export function LessonReview() {
  const [locale, setLocale] = useState<Locale>('en')
  const [progress, setProgress] = useState<Record<string, Progress>>({})
  return <main className="mx-auto max-w-[760px] px-5 pb-16 pt-6">
    <Link className={quiet} href={PLANNER_ROUTE}>Back to planner</Link>
    <h1 className={`${heading} mt-2`}>Review lessons</h1>
    <p className="mt-2 text-ink-muted">
      Check each lesson in both languages. To approve one, set <code>reviewed</code> to <code>true</code> in src/content/visual-lessons.json.
    </p>
    <label className="mt-5 block max-w-52 font-semibold">Language
      <select value={locale} className={`${field} mt-1.5 min-h-11 px-3 font-normal`}
        onChange={event => setLocale(event.target.value === 'hi' ? 'hi' : 'en')}>
        <option value="en">English</option><option value="hi" lang="hi">हिन्दी</option>
      </select>
    </label>
    <ol className="mt-6 grid gap-6">
      {visualLessons.map((lesson, index) => {
        const id = `${lesson.visualId}-${locale}`
        const update = (next: Progress) => setProgress(now => ({ ...now, [id]: next }))
        return <li key={id} lang={locale} data-lesson={lesson.visualId} className="overflow-hidden rounded-card border border-border bg-surface">
          <div className="flex items-baseline justify-between gap-4 p-5">
            <h2 className="text-xl font-semibold">{index + 1}. {lesson[locale].title}</h2>
            <span className="shrink-0 text-sm text-ink-muted" lang="en">{lesson.reviewed ? 'Approved' : 'Draft'}</span>
          </div>
          <SectionPractice section={lessonSection(lesson, id, locale)} t={{ ...COPY[locale], next: locale === 'hi' ? 'फिर से शुरू करें' : 'Reset question' }}
            aiVoice={false} isLast={false} progress={progress[id] ?? noProgress} onProgress={update} onNext={() => update(noProgress)} />
        </li>
      })}
    </ol>
  </main>
}
