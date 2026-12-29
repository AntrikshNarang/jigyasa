import Link from 'next/link'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { APP_ROUTES } from '../../learning/contracts/registry'

export const metadata = {
  title: 'Privacy Policy · Jigyasa',
  description: 'How Jigyasa handles Google Sign-In, learning progress, voice input, and AI mentoring.',
}

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-3xl px-5 py-10 text-ink sm:py-14">
      <Link
        href={APP_ROUTES.home}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-ink hover:underline"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Jigyasa
      </Link>

      <header className="mt-4 border-b border-border pb-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-ink">
          <ShieldCheck className="h-3.5 w-3.5 text-healthy" aria-hidden="true" />
          Privacy &amp; Data Handling
        </div>
        <h1 className="mt-3 font-display text-3xl font-medium tracking-tight text-ink sm:text-4xl">
          Jigyasa Privacy Policy
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          Effective date: December 29, 2026 · Built for learners by Root-Access-Devs
        </p>
      </header>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-ink">
        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">1. What We Collect When You Sign In</h2>
          <p className="mt-2 text-ink-muted">
            You can explore Jigyasa&apos;s interactive guided simulators, curated courses, and Visual Lab as a guest
            without creating an account. When you choose to sign in with Google via Supabase Auth, we request only
            basic profile information (<code className="font-mono text-xs text-ink">openid</code>,{' '}
            <code className="font-mono text-xs text-ink">email</code>, and{' '}
            <code className="font-mono text-xs text-ink">profile</code>) to identify your account and display your name
            and profile picture inside the app.
          </p>
        </section>

        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">2. Your Learning Progress &amp; Privacy Controls</h2>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-ink-muted">
            <li>
              <strong className="text-ink">Private by default:</strong> Your generated courses, quiz attempts, lesson
              checkpoints, mentor conversations, and daily AI allowance ledger are stored in Supabase Postgres behind
              strict Row-Level Security policies accessible only to your account.
            </li>
            <li>
              <strong className="text-ink">Optional community sharing:</strong> You may opt in or out of the public{' '}
              <Link href={APP_ROUTES.leaderboard} className="font-semibold text-ink underline">
                Leaderboard
              </Link>{' '}
              at any time from your{' '}
              <Link href={APP_ROUTES.profile} className="font-semibold text-ink underline">
                Profile
              </Link>
              . Only your display name, avatar, and aggregate course counts appear publicly — never your email address,
              private courses, or quiz answers.
            </li>
            <li>
              <strong className="text-ink">Published courses:</strong> If you explicitly publish a completed course for
              other learners, only the course outline and educational sections are shared; your personal progress and
              answers remain private.
            </li>
          </ul>
        </section>

        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">3. AI Tutoring, Translation &amp; Voice Processing</h2>
          <p className="mt-2 text-ink-muted">
            When a signed-in learner generates a course, translates a section, asks an AI mentor, or taps Speak/Listen,
            the prompt or short audio clip is sent server-side to Sarvam AI APIs solely to produce the educational
            response, transcription, or audio playback. Audio recordings are capped at 15 seconds, require explicit tap
            confirmation before sending any transcript, and raw microphone recordings are never persisted in our
            database.
          </p>
        </section>

        <section className="rounded-card border border-border bg-surface p-6">
          <h2 className="text-lg font-semibold text-ink">4. No Ads, No Selling of Data &amp; Contact</h2>
          <p className="mt-2 text-ink-muted">
            Jigyasa does not sell user data, run third-party advertising trackers, or access any Google Drive, Gmail, or
            Calendar data. You may sign out at any time from the account menu, or open an issue on{' '}
            <a
              href="https://github.com/Root-Access-Devs/jigyasa"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-ink underline"
            >
              github.com/Root-Access-Devs/jigyasa
            </a>{' '}
            to request deletion of your stored profile and learning records.
          </p>
        </section>
      </div>
    </main>
  )
}
