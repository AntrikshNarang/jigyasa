'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  House,
  FlaskConical,
  Compass,
  Trophy,
  CircleUserRound,
  ChevronDown,
  LogIn,
  LogOut,
  UserRound,
} from 'lucide-react'
import type { AuthSession } from '../../learning/contracts/auth'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { flushAllProgress } from '../progressSaver'
import { Brand } from './Entry'

const destinations = [
  { id: 'home', label: 'Home', href: APP_ROUTES.home, Icon: House },
  { id: 'lab', label: 'Visual Lab', href: APP_ROUTES.lab, Icon: FlaskConical },
  { id: 'courses', label: 'Explore', href: APP_ROUTES.explore, Icon: Compass },
  { id: 'leaderboard', label: 'Leaderboard', href: APP_ROUTES.leaderboard, Icon: Trophy },
]

function clearPrivateClientState() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i)
      if (k && (k.startsWith('jigyasa.mentor.draft.') || k === 'jigyasa.sandbox.handoff.v1')) {
        sessionStorage.removeItem(k)
      }
    }
    const rawPlan = localStorage.getItem('jigyasa.plan.v1')
    if (rawPlan) {
      const parsed = JSON.parse(rawPlan) as { source?: string }
      if (parsed?.source === 'generated') {
        localStorage.removeItem('jigyasa.plan.v1')
      }
    }
    // Plans and progress are stored per account. The goal box is shared, so clear it for the next person.
    localStorage.removeItem('jigyasa.goal.v1')
  } catch {
    // Ignore storage access errors cleanly on sign-out
  }
}

/** Saves pending work before the session ends, because afterwards the account refuses it. */
async function signOut(event: FormEvent<HTMLFormElement>) {
  event.preventDefault()
  const form = event.currentTarget
  await flushAllProgress()
  clearPrivateClientState()
  form.submit()
}

export function Header({
  session,
  signInAvailable = false,
}: {
  session: AuthSession
  signInAvailable?: boolean
}) {
  const path = usePathname()
  const popoverRef = useRef<HTMLDivElement>(null)
  const [hash, setHash] = useState('')
  const [avatarFailed, setAvatarFailed] = useState(false)
  const avatarUrl = session.status === 'authenticated' ? session.avatarUrl : undefined

  function closeAccountMenu() {
    try {
      const el = popoverRef.current
      if (el && typeof el.hidePopover === 'function' && el.matches(':popover-open')) {
        el.hidePopover()
      }
    } catch {
      // Ignore in environments without native Popover API support
    }
  }

  useEffect(() => {
    setAvatarFailed(false)
  }, [avatarUrl])
  useEffect(() => {
    closeAccountMenu()
    const update = () => setHash(window.location.hash)
    update()
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [path])
  const current =
    path === APP_ROUTES.lab || path.startsWith(`${APP_ROUTES.lab}/`)
      ? 'lab'
      : path === APP_ROUTES.leaderboard || path.startsWith(`${APP_ROUTES.leaderboard}/`)
        ? 'leaderboard'
        : path === APP_ROUTES.profile || path.startsWith(`${APP_ROUTES.profile}/`)
          ? 'profile'
          : path !== APP_ROUTES.home
            ? 'courses'
            : hash === '#lab' || hash === '#courses'
              ? hash.slice(1)
              : 'home'
  const name = session.status === 'authenticated' ? session.displayName : 'Guest'
  const returnTo = path && path.startsWith('/') && !path.startsWith('/auth/') ? path : '/'
  const signInHref = `/auth/signin?returnTo=${encodeURIComponent(returnTo)}`

  return <header className="topbar">
    <div className="topbar-inner">
      <Brand />
      <nav aria-label="Main">
        {destinations.map(({ id, label, href, Icon }) => (
          <Link key={id} href={href} aria-current={current === id ? 'location' : undefined}>
            <Icon aria-hidden="true" />{label}
          </Link>
        ))}
      </nav>
      <button className="account-trigger" popoverTarget="account-info" aria-label={'Account: ' + name}>
        {avatarUrl && !avatarFailed ? (
          <img
            src={avatarUrl}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
            data-testid="header-avatar"
            className="h-6 w-6 shrink-0 rounded-full object-cover ring-1 ring-border"
          />
        ) : (
          <CircleUserRound aria-hidden="true" />
        )}
        <span>{name}</span><ChevronDown aria-hidden="true" />
      </button>
      <div id="account-info" popover="auto" ref={popoverRef}>
        <div className="flex items-center gap-2.5">
          {avatarUrl && !avatarFailed && (
            <img
              src={avatarUrl}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-border"
            />
          )}
          <div className="min-w-0">
            <strong className="block truncate">{session.status === 'authenticated' ? name : session.status === 'expired' ? 'Session expired' : 'Guest account'}</strong>
            <p className="mt-0.5">{session.status === 'authenticated' ? 'Signed in with Google.' :
              session.status === 'expired' ? 'Your Google session expired. Sign in again for live AI help.' : 'You can explore lessons without signing in.'}</p>
          </div>
        </div>
        <p>Your saved learning goal is stored in this browser on this device.</p>

        {session.status === 'authenticated' ? (
          <div className="mt-3.5 space-y-2 border-t border-border pt-3">
            <Link
              href={APP_ROUTES.profile}
              data-testid="header-profile-link"
              onClick={closeAccountMenu}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-control bg-accent px-3.5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              <UserRound className="h-4 w-4" aria-hidden="true" />
              Profile &amp; Progress
            </Link>
            <form
              method="post"
              action="/auth/signout"
              onSubmit={event => {
                closeAccountMenu()
                void signOut(event)
              }}
            >
              <input type="hidden" name="returnTo" value={returnTo} />
              <button
                type="submit"
                data-testid="header-signout-btn"
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-control border border-border bg-page px-3.5 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </form>
          </div>
        ) : signInAvailable ? (
          <div className="mt-3.5 border-t border-border pt-3">
            <a
              href={signInHref}
              data-testid="header-signin-btn"
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-control bg-accent px-3.5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Sign in with Google
            </a>
          </div>
        ) : null}
      </div>
    </div>
  </header>
}
