'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, ShieldCheck, VolumeX } from 'lucide-react'
import { APP_ROUTES } from '../../learning/contracts/registry'
import type { AllowanceBannerProps } from '../../learning/contracts/ui'
import { cn } from '../cn'

function formatResetClock(resetsAt: string): string {
  try {
    const dt = new Date(resetsAt)
    if (Number.isNaN(dt.getTime())) return ''
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(dt)
  } catch {
    return ''
  }
}

/**
 * Compact, accessible daily AI allowance & graceful-degradation banner (#12).
 * Implements `AllowanceBannerProps` without showing internal provider checkout claims.
 */
export function AllowanceBanner({ allowance, locale, onSignInClick }: AllowanceBannerProps) {
  const hi = locale === 'hi'
  const [localReset, setLocalReset] = useState('')

  useEffect(() => {
    setLocalReset(formatResetClock(allowance.resetsAt))
  }, [allowance.resetsAt])

  if (!allowance.signedIn) {
    return (
      <div
        data-testid="allowance-banner"
        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface px-3.5 py-2 text-xs text-ink-muted"
      >
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-healthy" aria-hidden="true" />
          {hi
            ? 'मुफ़्त इंटरैक्टिव मोड · कोई क्रेडिट उपयोग नहीं होता'
            : 'Free interactive path · 0 AI credits used'}
        </span>
        {onSignInClick && (
          <button
            type="button"
            onClick={onSignInClick}
            className="min-h-10 rounded-control px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted hover:underline"
          >
            {hi ? 'AI के लिए साइन इन करें' : 'Sign in for AI mentor'}
          </button>
        )}
      </div>
    )
  }

  const pct =
    allowance.dailyCapInr > 0
      ? Math.min(100, Math.round((allowance.spentInr / allowance.dailyCapInr) * 100))
      : 0

  if (allowance.mode === 'guided_only') {
    return (
      <div
        role="status"
        data-testid="allowance-banner"
        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-offline/35 bg-surface px-3.5 py-2.5 text-xs text-ink"
      >
        <div className="flex min-w-0 items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-offline" aria-hidden="true" />
          <p className="min-w-0 leading-snug">
            <strong className="font-semibold">
              {hi ? 'आज की AI सीमा पूरी हुई — गाइडेड मोड सक्रिय' : 'Guided-only mode active'}
            </strong>
            <span className="text-ink-muted">
              {' · '}
              {hi
                ? `मुफ़्त सिम्युलेटर, क्विज़ और कोर्स उपलब्ध हैं${localReset ? ` · रीसेट ${localReset}` : ''}।`
                : `Free interactive lessons, quizzes & curated courses remain fully open${localReset ? ` · resets ${localReset}` : ''}.`}
            </span>
          </p>
        </div>
        <Link
          href={APP_ROUTES.profile}
          className="inline-flex min-h-10 shrink-0 items-center rounded-control px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted hover:underline"
        >
          {hi ? 'उपयोग देखें' : 'Usage details'}
        </Link>
      </div>
    )
  }

  if (allowance.mode === 'voice_paused') {
    return (
      <div
        role="status"
        data-testid="allowance-banner"
        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-pending/40 bg-surface-selected px-3.5 py-2 text-xs text-ink"
      >
        <div className="flex min-w-0 items-center gap-2">
          <VolumeX className="h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
          <p className="min-w-0 leading-snug">
            <strong className="font-semibold">
              {hi ? 'लाइव AI आवाज़ अस्थायी रूप से रुकी है' : 'Live AI voice paused at 80% demo cap'}
            </strong>
            <span className="text-ink-muted">
              {' · '}
              {hi
                ? 'कैश्ड ऑडियो, डिवाइस वॉइस और टेक्स्ट मेंटर चालू हैं।'
                : 'Cached replay, Device voice, diagrams & text mentor remain active.'}
            </span>
          </p>
        </div>
        <Link
          href={APP_ROUTES.profile}
          className="inline-flex min-h-10 shrink-0 items-center rounded-control px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted hover:underline"
        >
          {hi ? 'सीमा देखें' : 'Allowance'}
        </Link>
      </div>
    )
  }

  return (
    <div
      data-testid="allowance-banner"
      className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-surface px-3.5 py-2 text-xs text-ink-muted"
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="font-medium text-ink">
          {hi ? 'दैनिक AI सीमा:' : 'Daily AI allowance:'}
        </span>
        <span className="font-mono font-semibold tabular-nums text-ink">
          ₹{allowance.remainingInr.toFixed(2)}
        </span>
        <span>
          {hi
            ? `शेष (₹${allowance.dailyCapInr.toFixed(2)} में से)`
            : `left of ₹${allowance.dailyCapInr.toFixed(2)}`}
        </span>
        <div
          aria-hidden="true"
          className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-surface-muted sm:block"
        >
          <div
            className={cn(
              'h-full rounded-full transition-all',
              pct >= 80 ? 'bg-pending' : 'bg-healthy',
            )}
            style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
          />
        </div>
        {localReset && (
          <span className="hidden md:inline">
            · {hi ? `रीसेट ${localReset}` : `resets ${localReset}`}
          </span>
        )}
      </div>
      <Link
        href={APP_ROUTES.profile}
        className="inline-flex min-h-9 shrink-0 items-center rounded-control px-2 text-xs font-semibold text-ink hover:bg-surface-muted hover:underline"
      >
        {hi ? 'विवरण' : 'Details'}
      </Link>
    </div>
  )
}
