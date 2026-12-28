'use client'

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
          value={value.courseLanguage === 'hinglish' ? 'hinglish' : value.locale}
          disabled={busy}
          className={`${field} mt-1.5 px-3 font-normal`}
          onChange={event => {
            const v = event.target.value
            if (v === 'hinglish') onChange({ ...value, locale: 'en', courseLanguage: 'hinglish' })
            else if (v === 'hi') onChange({ ...value, locale: 'hi', courseLanguage: 'hi' })
            else onChange({ ...value, locale: 'en', courseLanguage: 'en' })
          }}>
          <option value="en">English</option>
          <option value="hi" lang="hi">हिन्दी</option>
          <option value="hinglish">Hinglish</option>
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
      <button className={`${primary} w-full`} aria-disabled={busy}>{busy ? t.creating : t.create}</button>
      <p role="status" className="mt-2 text-center text-sm text-ink-muted empty:hidden">{busy ? t.creatingHelp : ''}</p>
    </div>
  </form>
}
