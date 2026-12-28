import Link from 'next/link'
import { ArrowRight, BookOpen, LogIn, Trophy } from 'lucide-react'
import { isSupabaseConfigured } from '../../server/auth/config'
import { getServerAuthSession } from '../../server/auth/supabase'
import { getProfileDashboardData } from '../../server/db/profiles'
import { ProfileDashboard } from '../../ui/profile/ProfileDashboard'

export const metadata = {
  title: 'Profile & Progress · Jigyasa',
  description: 'Continue your courses, publish courses to the community, and track your daily AI allowance.',
}

export const dynamic = 'force-dynamic'

export default async function ProfilePage() {
  const session = await getServerAuthSession()
  const signInAvailable = isSupabaseConfigured()

  if (session.status !== 'authenticated') {
    return (
      <main className="mx-auto max-w-[760px] px-5 pb-16 pt-10 text-ink">
        <div className="rounded-card border border-border bg-surface p-6 sm:p-8">
          <h1 className="font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
            Your learning profile
          </h1>
          <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-ink-muted sm:text-base">
            Sign in with Google to save custom courses across devices, publish courses to the community,
            revisit AI mentor conversations, and track your daily AI allowance.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {signInAvailable ? (
              <a
                href="/auth/signin?returnTo=/profile"
                data-testid="profile-signin-btn"
                className="inline-flex min-h-11 items-center gap-2 rounded-control bg-accent px-5 py-2.5 text-sm font-semibold text-white hover:bg-accent-hover"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Continue with Google
              </a>
            ) : (
              <p className="rounded-control border border-border bg-page px-4 py-2.5 text-sm text-ink-muted">
                Google sign-in is not configured in this environment yet.
              </p>
            )}
            <Link
              href="/lessons/lb-health"
              className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-page px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Try free guided lesson
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/leaderboard"
              className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-page px-4 py-2.5 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              <Trophy className="h-4 w-4" aria-hidden="true" />
              View Leaderboard
            </Link>
          </div>
        </div>
      </main>
    )
  }

  const dashboard = await getProfileDashboardData(session)
  if (!dashboard) {
    return (
      <main className="mx-auto max-w-[760px] px-5 pb-16 pt-10 text-ink">
        <p className="text-sm text-ink-muted">Unable to load your profile right now.</p>
      </main>
    )
  }

  return <ProfileDashboard initial={dashboard} />
}
