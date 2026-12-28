import Link from 'next/link'
import { ArrowRight, BookOpen, CircleUserRound, Medal, Trophy } from 'lucide-react'
import type { LeaderboardEntry } from '../../server/db/activity'
import { cn } from '../cn'

export function LeaderboardView({
  entries,
  dbReady,
  currentUserId,
}: {
  entries: LeaderboardEntry[]
  dbReady: boolean
  currentUserId: string | null
}) {
  return (
    <main className="mx-auto max-w-[1040px] px-5 pb-16 pt-8 text-ink" data-testid="leaderboard-page">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
            Community leaderboard
          </h1>
          <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-ink-muted">
            Points count completed courses (50), guided lessons (40), published community courses (25),
            finished sections (15), and started courses (5). You can hide your profile anytime from{' '}
            <Link href="/profile" className="font-semibold text-ink underline underline-offset-4">
              Profile
            </Link>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/courses/plan"
            className="inline-flex min-h-11 items-center gap-2 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            Start a course
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {entries.length === 0 ? (
        <section className="mt-8 rounded-card border border-border bg-surface p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-pending" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-semibold text-ink">
                {dbReady ? 'No ranked learners yet' : 'Rankings are getting ready'}
              </h2>
              <p className="mt-1.5 max-w-[58ch] text-sm leading-relaxed text-ink-muted">
                {dbReady
                  ? 'Sign in with Google, finish a guided lesson or custom course, or publish a course to be the first on the board.'
                  : 'Community rankings will appear here as learners complete lessons and courses on Jigyasa.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <Link
                  href="/lessons/lb-health"
                  className="inline-flex min-h-11 items-center gap-2 rounded-control bg-signal px-4 py-2 text-sm font-semibold text-ink hover:opacity-90"
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  Try Load Balancing lesson
                </Link>
                <Link
                  href="/profile"
                  className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-page px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
                >
                  Open my profile
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Mobile stacked learner cards (< 768px — zero horizontal scroll) */}
          <ul className="mt-6 space-y-3 md:hidden" data-testid="leaderboard-mobile-cards">
            {entries.map(row => {
              const isSelf = currentUserId !== null && row.learnerId === currentUserId
              return (
                <li
                  key={`mobile-${row.learnerId}`}
                  className={cn(
                    'rounded-card border border-border bg-surface p-4',
                    isSelf && 'border-accent bg-surface-selected/50',
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-sm font-semibold tabular-nums text-ink">
                        {row.rank <= 3 && (
                          <Medal
                            className={cn(
                              'h-4 w-4 shrink-0',
                              row.rank === 1
                                ? 'text-pending'
                                : row.rank === 2
                                  ? 'text-ink-muted'
                                  : 'text-accent',
                            )}
                            aria-hidden="true"
                          />
                        )}
                        #{row.rank}
                      </span>
                      {row.avatarUrl ? (
                        <img
                          src={row.avatarUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-border"
                        />
                      ) : (
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
                          <CircleUserRound className="h-5 w-5" aria-hidden="true" />
                        </span>
                      )}
                      <span className="truncate text-sm font-semibold text-ink">
                        {row.displayName}
                        {isSelf && (
                          <span className="ml-1.5 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink">
                            You
                          </span>
                        )}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-ink">
                      {row.points} pts
                    </span>
                  </div>
                  <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-2.5 text-xs">
                    <div>
                      <dt className="text-ink-muted">Completed</dt>
                      <dd className="font-mono font-semibold tabular-nums text-ink">
                        {row.coursesCompleted}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Sections</dt>
                      <dd className="font-mono font-semibold tabular-nums text-ink">
                        {row.sectionsCompleted}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">Lessons</dt>
                      <dd className="font-mono font-semibold tabular-nums text-ink">
                        {row.lessonsCompleted}
                      </dd>
                    </div>
                  </dl>
                </li>
              )
            })}
          </ul>

          {/* Desktop full table (>= 768px) */}
          <div className="mt-6 hidden overflow-x-auto rounded-card border border-border bg-surface md:block">
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-page text-xs font-semibold text-ink-muted">
                  <th scope="col" className="px-4 py-3">Rank</th>
                  <th scope="col" className="px-4 py-3">Learner</th>
                  <th scope="col" className="px-4 py-3 text-right">Points</th>
                  <th scope="col" className="px-4 py-3 text-right">Started</th>
                  <th scope="col" className="px-4 py-3 text-right">Completed</th>
                  <th scope="col" className="px-4 py-3 text-right">Sections</th>
                  <th scope="col" className="px-4 py-3 text-right">Lessons</th>
                  <th scope="col" className="px-4 py-3 text-right">Published</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {entries.map(row => {
                  const isSelf = currentUserId !== null && row.learnerId === currentUserId
                  return (
                    <tr
                      key={row.learnerId}
                      className={cn(
                        'transition-colors hover:bg-page',
                        isSelf && 'bg-surface-selected/60',
                      )}
                    >
                      <td className="px-4 py-3.5 font-mono font-semibold tabular-nums text-ink">
                        <span className="inline-flex items-center gap-1.5">
                          {row.rank <= 3 && (
                            <Medal
                              className={cn(
                                'h-4 w-4 shrink-0',
                                row.rank === 1
                                  ? 'text-pending'
                                  : row.rank === 2
                                    ? 'text-ink-muted'
                                    : 'text-accent',
                              )}
                              aria-hidden="true"
                            />
                          )}
                          #{row.rank}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          {row.avatarUrl ? (
                            <img
                              src={row.avatarUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-border"
                            />
                          ) : (
                            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
                              <CircleUserRound className="h-5 w-5" aria-hidden="true" />
                            </span>
                          )}
                          <span className="font-semibold text-ink">
                            {row.displayName}
                            {isSelf && (
                              <span className="ml-2 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink">
                                You
                              </span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold tabular-nums text-ink">
                        {row.points}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                        {row.coursesStarted}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink">
                        {row.coursesCompleted}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                        {row.sectionsCompleted}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                        {row.lessonsCompleted}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-ink-muted">
                        {row.publishedCourses}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  )
}
