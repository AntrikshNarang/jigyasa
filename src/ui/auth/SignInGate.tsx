'use client'

import { useEffect, useRef } from 'react'
import { Lock, LogIn, X } from 'lucide-react'
import type { SignInGateProps } from '../../learning/contracts/ui'

/**
 * Calm Sign-In-at-Intent Modal (#10).
 * Strictly implements `SignInGateProps`: explains why live AI help requires a Google account,
 * reassures that the guest path stays free, previews any preserved unsent draft, and routes
 * cleanly through `/auth/signin?returnTo=...` without ever auto-submitting on return.
 */
export function SignInGate({
  open,
  reason,
  returnTo,
  unsentDraftPreview,
  onCancel,
  onContinueFree,
}: SignInGateProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return
    if (open && !el.open) {
      el.showModal()
    } else if (!open && el.open) {
      el.close()
    }
  }, [open])

  if (!open) return null

  const safePath = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/'
  const signInHref = `/auth/signin?returnTo=${encodeURIComponent(safePath)}`

  return (
    <dialog
      ref={dialogRef}
      data-testid="signin-gate-modal"
      aria-labelledby="signin-gate-title"
      onCancel={event => {
        event.preventDefault()
        onCancel()
      }}
      className="m-auto w-[min(28rem,92vw)] rounded-card border border-border bg-surface p-6 text-ink backdrop:bg-black/45"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-surface-selected text-mentor">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </span>
          <h2 id="signin-gate-title" className="font-display text-xl font-semibold tracking-tight text-ink">
            Sign in with Google
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close sign-in dialog"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-control text-ink-muted hover:bg-surface-muted hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        {reason || 'Fresh AI tutoring and custom learning plans use a shared daily allowance, so we ask you to sign in with Google first.'}
      </p>

      {unsentDraftPreview?.trim() && (
        <div className="mt-4 rounded-control border border-border bg-page p-3">
          <p className="text-xs font-semibold text-ink">Your unsent draft stays right here</p>
          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-ink-muted">
            {unsentDraftPreview.trim()}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-muted">
            When you return, your text will be waiting in the box — nothing is sent automatically.
          </p>
        </div>
      )}

      <div className="mt-5 flex flex-col gap-2.5">
        <a
          href={signInHref}
          data-testid="signin-gate-google-btn"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-control bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          Continue with Google
        </a>
        <button
          type="button"
          data-testid="signin-gate-free-btn"
          onClick={onContinueFree}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-control border border-border bg-page px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
        >
          Keep exploring free lessons
        </button>
      </div>
    </dialog>
  )
}
