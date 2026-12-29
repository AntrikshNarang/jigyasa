'use client'

import { useCallback, useEffect, useState } from 'react'
import type { AllowanceSummary, AuthSession } from '../../learning/contracts/auth'
import type { Locale } from '../../learning/contracts/common'
import { AllowanceBanner } from './AllowanceBanner'

export const USAGE_UPDATED_EVENT = 'jigyasa:usage-updated'

/** Notify any mounted allowance banners to re-fetch fresh server totals after a paid AI call. */
export function notifyUsageUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(USAGE_UPDATED_EVENT))
  }
}

/**
 * Self-contained live daily-allowance strip for signed-in learners.
 * Strictly makes ZERO network calls for guests or unauthenticated local dev sessions.
 */
export function LiveAllowanceStrip({
  session,
  locale,
  className,
}: {
  session: AuthSession
  locale: Locale
  className?: string
}) {
  const isRealAuthenticated =
    session.status === 'authenticated' && !session.userId.startsWith('local-dev')
  const [allowance, setAllowance] = useState<AllowanceSummary | null>(null)

  const refresh = useCallback(async () => {
    if (!isRealAuthenticated) return
    try {
      const res = await fetch('/api/usage/summary', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      })
      if (!res.ok) return
      const data = (await res.json()) as { ok?: boolean; summary?: AllowanceSummary }
      if (data.ok && data.summary) {
        setAllowance(data.summary)
      }
    } catch {
      // Fail silently — allowance strip is purely informational; enforcement stays server-side.
    }
  }, [isRealAuthenticated])

  useEffect(() => {
    if (!isRealAuthenticated) {
      setAllowance(null)
      return
    }
    void refresh()
    const onUpdate = () => void refresh()
    window.addEventListener(USAGE_UPDATED_EVENT, onUpdate)
    return () => window.removeEventListener(USAGE_UPDATED_EVENT, onUpdate)
  }, [isRealAuthenticated, refresh])

  if (!isRealAuthenticated || !allowance) return null

  return (
    <div className={className}>
      <AllowanceBanner allowance={allowance} locale={locale} />
    </div>
  )
}
