'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, HelpCircle, Sparkles, X } from 'lucide-react'
import { cn } from '../cn.ts'

export interface LearningToastPayload {
  tone: 'success' | 'hint' | 'error'
  title: string
  detail?: string
}

type Listener = (toast: LearningToastPayload) => void
const listeners = new Set<Listener>()

export function emitLearningToast(payload: LearningToastPayload): void {
  for (const fn of listeners) fn(payload)
}

/**
 * Minimal, Duolingo-inspired learning feedback toast mounted once in LabDemo.
 * Non-blocking, keyboard-dismissible, and safe under prefers-reduced-motion.
 */
export function LearningFeedbackToast() {
  const [toast, setToast] = useState<(LearningToastPayload & { id: number }) | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const handler: Listener = payload => {
      if (timer) clearTimeout(timer)
      const next = { ...payload, id: Date.now() }
      setToast(next)
      timer = setTimeout(() => {
        setToast(curr => (curr?.id === next.id ? null : curr))
      }, 3600)
    }
    listeners.add(handler)
    return () => {
      listeners.delete(handler)
      if (timer) clearTimeout(timer)
    }
  }, [])

  if (!toast) return null

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="learning-toast"
      className={cn(
        'fixed right-4 bottom-4 z-50 flex max-w-sm items-start gap-2.5 rounded-card border-2 px-4 py-3 shadow-lg',
        toast.tone === 'success'
          ? 'border-healthy bg-surface text-ink'
          : toast.tone === 'hint'
            ? 'border-pending bg-surface-selected text-ink'
            : 'border-offline bg-red-50 text-ink',
      )}
    >
      {toast.tone === 'success' ? (
        <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-healthy" aria-hidden="true" />
      ) : toast.tone === 'hint' ? (
        <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-pending" aria-hidden="true" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-offline" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold text-ink">{toast.title}</p>
        {toast.detail && <p className="mt-0.5 text-xs text-ink-muted">{toast.detail}</p>}
      </div>
      <button
        type="button"
        aria-label="Dismiss feedback"
        onClick={() => setToast(null)}
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-muted hover:text-ink"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )
}
