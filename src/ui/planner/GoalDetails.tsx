'use client'

import { Loader2 } from 'lucide-react'
import { CONTENT_LANGUAGES, isContentLanguage, toUiLocale } from '../../learning/contracts/languages'
import type { PlannerCopy } from './copy'
import { MAX_GOAL, STUDY_TIMES, type LearningGoal } from './storage'
import { field, primary, quiet } from './styles'

export function GoalDetails({ value, onChange, onSubmit, busy, error, t }: {
  value: LearningGoal
  onChange: (value: LearningGoal) => void
  onSubmit: () => void
  busy: boolean
  error: string
  t: PlannerCopy
}) {
  return <form className="mt-6 space-y-6 rounded-card border border-border bg-surface p-5 sm:p-6"
    onSubmit={event => { event.preventDefault(); if (!busy) onSubmit() }}>
    <div>
      <label htmlFor="plan-goal" className="mb-1.5 block font-semibold">{t.goalLabel}</label>
      <textarea id="plan-goal" rows={2} maxLength={MAX_GOAL} readOnly={busy} value={value.goal}
        onChange={event => onChange({ ...value, goal: event.target.value })} className={`${field} block p-3`} />
    </div>
    <div>
      <label htmlFor="plan-known" className="block font-semibold">
        {t.knownLabel} <span className="font-normal text-ink-muted">{t.optional}</span>
      </label>
      <p id="plan-known-help" className="mb-2 mt-0.5 text-sm text-ink-muted">{t.knownHelp}</p>
      <textarea id="plan-known" rows={2} maxLength={256} readOnly={busy} value={value.experience}
        aria-describedby="plan-known-help" placeholder={t.knownExample}
        onChange={event => onChange({ ...value, experience: event.target.value })}
        className={`${field} block p-3 placeholder:text-ink-muted`} />
      {!value.experience && <button type="button" disabled={busy} className={quiet}
        onClick={() => onChange({ ...value, experience: t.isNew })}>{t.isNew}</button>}
    </div>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="font-semibold">{t.language}
        <select
          value={value.courseLanguage ?? value.locale}
          disabled={busy}
          className={`${field} mt-1.5 px-3 font-normal`}
          onChange={event => {
            const v = event.target.value
            const nextLang = isContentLanguage(v) ? v : 'en'
            onChange({ ...value, locale: toUiLocale(nextLang), courseLanguage: nextLang })
          }}>
          {CONTENT_LANGUAGES.map(lang => (
            <option key={lang.code} value={lang.code} lang={lang.bcp47}>
              {lang.code === 'en' || lang.code === 'hinglish' || lang.code === 'hi'
                ? lang.nativeLabel
                : `${lang.nativeLabel} (${lang.englishLabel})`}
            </option>
          ))}
        </select>
      </label>
      <label className="font-semibold">{t.time}
        <select value={value.minutes} disabled={busy} className={`${field} mt-1.5 px-3 font-normal`}
          onChange={event => onChange({ ...value, minutes: Number(event.target.value) })}>
          {STUDY_TIMES.map(time => <option key={time} value={time}>{time} {t.min}</option>)}
        </select>
      </label>
    </div>
    <div>
      <p role="alert" className="mb-3 text-offline empty:hidden">{error}</p>
      <button
        disabled={busy}
        aria-disabled={busy}
        className={`${primary} inline-flex w-full items-center justify-center gap-2 disabled:opacity-65`}
      >
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        <span>{busy ? t.creating : t.create}</span>
      </button>
      {busy && (
        <div
          role="status"
          className="mt-4 space-y-2.5 rounded-control border border-border bg-page p-4"
        >
          <p className="text-xs font-medium text-ink-muted">{t.creatingHelp}</p>
          <div className="space-y-2 pt-0.5" aria-hidden="true">
            <div className="h-4 w-3/4 animate-pulse rounded bg-surface-muted" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-surface-muted" />
            <div className="h-4 w-2/3 animate-pulse rounded bg-surface-muted" />
          </div>
        </div>
      )}
    </div>
  </form>
}
