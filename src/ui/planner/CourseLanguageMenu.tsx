'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Languages, Loader2 } from 'lucide-react'
import type { CourseLanguage } from '../../learning/contracts/course'
import {
  CONTENT_LANGUAGES,
  formatContentLanguageLabel,
} from '../../learning/contracts/languages'
import { cn } from '../cn'

export function CourseLanguageMenu({
  value,
  baseLanguage,
  cachedLanguages = [],
  busy = false,
  uiLocale = 'en',
  onSelect,
}: {
  value: CourseLanguage
  baseLanguage: CourseLanguage
  cachedLanguages?: readonly CourseLanguage[]
  busy?: boolean
  uiLocale?: 'en' | 'hi'
  onSelect: (lang: CourseLanguage) => void
}) {
  const hi = uiLocale === 'hi'
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(() =>
    Math.max(0, CONTENT_LANGUAGES.findIndex(item => item.code === value)),
  )
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listboxId = useId()
  const cachedSet = new Set(cachedLanguages)

  // Close on click outside or window blur
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  // Sync highlighted option to current value when opening and keep it scrolled into view
  useEffect(() => {
    if (!open) return
    const idx = Math.max(0, CONTENT_LANGUAGES.findIndex(item => item.code === value))
    setActiveIdx(idx)
    requestAnimationFrame(() => {
      const optionEl = listRef.current?.children.item(idx) as HTMLElement | null
      optionEl?.scrollIntoView({ block: 'nearest' })
    })
  }, [open, value])

  useEffect(() => {
    if (!open) return
    const optionEl = listRef.current?.children.item(activeIdx) as HTMLElement | null
    optionEl?.scrollIntoView({ block: 'nearest' })
  }, [activeIdx, open])

  function choose(code: CourseLanguage) {
    setOpen(false)
    triggerRef.current?.focus()
    if (code !== value) {
      onSelect(code)
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (busy) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      setActiveIdx(prev =>
        event.key === 'ArrowDown'
          ? (prev + 1) % CONTENT_LANGUAGES.length
          : (prev - 1 + CONTENT_LANGUAGES.length) % CONTENT_LANGUAGES.length,
      )
    } else if (event.key === 'Home' && open) {
      event.preventDefault()
      setActiveIdx(0)
    } else if (event.key === 'End' && open) {
      event.preventDefault()
      setActiveIdx(CONTENT_LANGUAGES.length - 1)
    } else if ((event.key === 'Enter' || event.key === ' ') && open) {
      event.preventDefault()
      const item = CONTENT_LANGUAGES[activeIdx]
      if (item) choose(item.code)
    }
  }

  const triggerLabel =
    value === baseLanguage
      ? `${formatContentLanguageLabel(value)} (${hi ? 'मूल' : 'Original'})`
      : formatContentLanguageLabel(value)

  const isTranslated = value !== baseLanguage

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        disabled={busy}
        data-testid="course-translate-select"
        aria-label="Read course in language"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        title={
          hi
            ? 'कोर्स की भाषा बदलें या अनुवाद करें'
            : 'Read or translate this course in another Indian language'
        }
        onClick={() => setOpen(prev => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'inline-flex min-h-10 items-center gap-2 rounded-control border px-3 text-xs font-semibold transition-colors disabled:opacity-60',
          open || isTranslated
            ? 'border-accent bg-surface-selected text-ink'
            : 'border-border bg-surface text-ink hover:bg-surface-muted',
        )}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" aria-hidden="true" />
        ) : (
          <Languages className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
        )}
        <span className="max-w-[180px] truncate">{triggerLabel}</span>
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150',
            open && 'rotate-180 text-ink',
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          data-testid="course-translate-menu"
          className="absolute left-0 top-[calc(100%+6px)] z-40 w-[min(300px,calc(100vw-2rem))] overflow-hidden rounded-card bg-surface shadow-[0_14px_34px_rgba(38,34,31,0.16)] ring-1 ring-border sm:left-auto sm:right-0 sm:w-[404px]"
        >
          <div className="flex items-center justify-between border-b border-border bg-page px-3.5 py-2.5">
            <span className="text-xs font-semibold text-ink">
              {hi ? 'कोर्स की भाषा चुनें' : 'Read course in'}
            </span>
            <span className="text-[11px] font-medium text-ink-muted">
              {hi ? '12 भाषाएँ · Sarvam' : '12 languages · Sarvam'}
            </span>
          </div>

          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Read course in language"
            className="grid max-h-[320px] grid-cols-1 gap-0.5 overflow-y-auto p-1.5 sm:max-h-[420px] sm:grid-cols-2 sm:gap-1"
          >
            {CONTENT_LANGUAGES.map((item, idx) => {
              const selected = item.code === value
              const highlighted = idx === activeIdx
              const isOriginal = item.code === baseLanguage
              const isCached = !isOriginal && cachedSet.has(item.code)
              const showEnglishSub =
                item.code !== 'en' && item.code !== 'hinglish' && item.nativeLabel !== item.englishLabel

              return (
                <li
                  key={item.code}
                  role="option"
                  aria-selected={selected}
                  data-testid={`course-translate-option-${item.code}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onMouseDown={event => {
                    // Prevent blur before click completes
                    event.preventDefault()
                  }}
                  onClick={() => choose(item.code)}
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs transition-colors',
                    selected
                      ? 'bg-surface-selected font-semibold text-ink'
                      : highlighted
                        ? 'bg-surface-muted text-ink'
                        : 'text-ink hover:bg-surface-muted',
                  )}
                >
                  <span className="flex min-w-0 flex-col">
                    <span lang={item.bcp47} className="truncate text-[13px] font-semibold leading-tight text-ink">
                      {item.nativeLabel}
                    </span>
                    {showEnglishSub && (
                      <span className="mt-0.5 truncate text-[11px] font-normal leading-tight text-ink-muted">
                        {item.englishLabel}
                      </span>
                    )}
                  </span>

                  <span className="flex shrink-0 items-center gap-1">
                    {isOriginal && (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                        {hi ? 'मूल' : 'Original'}
                      </span>
                    )}
                    {isCached && (
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-healthy">
                        {hi ? 'कैश्ड' : 'Ready'}
                      </span>
                    )}
                    {selected && <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
