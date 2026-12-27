'use client'

import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import {
  computeCompoundGrowth,
  GrowthInputSchema,
  type GrowthInput,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

const PRINCIPAL_PRESETS = [5_000, 10_000, 25_000, 50_000] as const

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

function GrowthSkillView({ initialInput, locale }: VisualSkillProps<GrowthInput>) {
  const [principalInr, setPrincipalInr] = useState(initialInput?.principalInr ?? 10_000)
  const [annualRatePercent, setAnnualRatePercent] = useState(initialInput?.annualRatePercent ?? 10)
  const [years, setYears] = useState(initialInput?.years ?? 3)
  const [compareSimple, setCompareSimple] = useState(true)

  const result = computeCompoundGrowth({ principalInr, annualRatePercent, years })
  const maxBalance = Math.max(result.endingBalanceInr, principalInr + 1)

  // SVG chart coordinates
  const chartLeft = 72
  const chartRight = 528
  const chartTop = 26
  const chartBottom = 166
  const chartWidth = chartRight - chartLeft
  const chartHeight = chartBottom - chartTop

  const minY = principalInr
  const maxY = Math.max(result.endingBalanceInr * 1.05, principalInr + 100)
  const spanY = Math.max(maxY - minY, 1)

  const xForYear = (yr: number) =>
    years === 0 ? chartLeft : chartLeft + (chartWidth * yr) / years
  const yForValue = (val: number) =>
    chartBottom - ((val - minY) / spanY) * chartHeight

  const compoundPath = result.rows
    .map((r, i) => `${i === 0 ? 'M' : 'L'}${xForYear(r.year).toFixed(1)},${yForValue(r.compoundAmount).toFixed(1)}`)
    .join(' ')

  const simplePath = result.rows
    .map((r, i) => `${i === 0 ? 'M' : 'L'}${xForYear(r.year).toFixed(1)},${yForValue(r.simpleAmount).toFixed(1)}`)
    .join(' ')

  return (
    <section
      data-testid="skill-growth"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi' ? 'वित्त · चक्रवृद्धि वृद्धि' : 'Finance · Compound growth'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'ब्याज पर ब्याज कैसे बढ़ता है — चक्रवृद्धि बनाम साधारण ब्याज'
              : 'See how interest earns interest — compound vs simple growth'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setPrincipalInr(10_000)
            setAnnualRatePercent(10)
            setYears(3)
            setCompareSimple(true)
          }}
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-3 py-1.5 text-sm text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        {/* Controls & Summary */}
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? 'त्वरित मूलधन चुनें' : 'Quick principal presets'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRINCIPAL_PRESETS.map(p => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={principalInr === p}
                  onClick={() => {
                    setPrincipalInr(p)
                    playSoundCue('tick')
                  }}
                  className={cn(
                    'min-h-11 rounded-control border px-3 py-2 font-mono text-sm font-semibold',
                    principalInr === p
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-page text-ink hover:bg-surface-muted',
                  )}
                >
                  {formatInr(p)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-control border border-border bg-page p-4">
            <label className="block text-sm">
              <span className="flex items-center justify-between font-medium text-ink">
                <span>{locale === 'hi' ? 'मूलधन (Principal)' : 'Principal'}</span>
                <strong className="font-mono">{formatInr(principalInr)}</strong>
              </span>
              <input
                type="range"
                min={1_000}
                max={100_000}
                step={1_000}
                value={principalInr}
                onChange={e => setPrincipalInr(Number(e.target.value))}
                className="mt-1 w-full accent-[var(--accent-primary)]"
              />
            </label>

            <label className="block text-sm">
              <span className="flex items-center justify-between font-medium text-ink">
                <span>{locale === 'hi' ? 'वार्षिक दर (Annual rate)' : 'Annual rate'}</span>
                <strong className="font-mono">{annualRatePercent}%</strong>
              </span>
              <input
                type="range"
                min={2}
                max={18}
                step={1}
                value={annualRatePercent}
                onChange={e => setAnnualRatePercent(Number(e.target.value))}
                className="mt-1 w-full accent-[var(--accent-primary)]"
              />
            </label>

            <label className="block text-sm">
              <span className="flex items-center justify-between font-medium text-ink">
                <span>{locale === 'hi' ? 'अवधि (वर्ष)' : 'Duration (years)'}</span>
                <strong className="font-mono">
                  {years} {locale === 'hi' ? 'वर्ष' : years === 1 ? 'yr' : 'yrs'}
                </strong>
              </span>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={years}
                onChange={e => setYears(Number(e.target.value))}
                className="mt-1 w-full accent-[var(--accent-primary)]"
              />
            </label>

            <button
              type="button"
              aria-pressed={compareSimple}
              onClick={() => {
                setCompareSimple(v => !v)
                playSoundCue('tick')
              }}
              className={cn(
                'min-h-11 w-full rounded-control border px-3.5 py-2 text-sm font-medium',
                compareSimple
                  ? 'border-accent bg-surface-selected text-ink'
                  : 'border-border bg-surface text-ink-muted hover:text-ink',
              )}
            >
              {compareSimple
                ? locale === 'hi'
                  ? 'साधारण ब्याज तुलना: चालू'
                  : 'Compare simple interest: On'
                : locale === 'hi'
                  ? 'साधारण ब्याज तुलना: बंद'
                  : 'Compare simple interest: Off'}
            </button>
          </div>

          {/* Summary KPI grid */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-control border border-border bg-page p-3">
              <p className="text-xs text-ink-muted">
                {locale === 'hi' ? 'अंतिम राशि' : 'Ending balance'}
              </p>
              <p data-testid="growth-ending" className="mt-0.5 font-mono text-base font-bold text-ink">
                {formatInr(result.endingBalanceInr)}
              </p>
            </div>
            <div className="rounded-control border border-border bg-page p-3">
              <p className="text-xs text-ink-muted">
                {locale === 'hi' ? 'चक्रवृद्धि ब्याज' : 'Compound interest'}
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-healthy">
                +{formatInr(result.totalCompoundInterestInr)}
              </p>
            </div>
            <div className="rounded-control border border-border bg-page p-3">
              <p className="text-xs text-ink-muted">
                {locale === 'hi' ? 'अतिरिक्त लाभ (vs साधारण)' : 'Extra vs simple'}
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-ink">
                +{formatInr(result.extraFromCompoundingInr)}
              </p>
            </div>
          </div>

          <p className="text-xs text-ink-muted">
            {locale === 'hi'
              ? 'शैक्षिक उदाहरण: यह केवल कक्षा-स्तर की अंकगणित है — कोई निवेश या रिटर्न सलाह नहीं।'
              : 'Classroom arithmetic illustration only — not investment or return advice.'}
          </p>
        </div>

        {/* Visual Stage: Year Bars + Compound vs Simple Curve */}
        <div className="space-y-4 rounded-control bg-canvas p-4 text-on-canvas">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-on-canvas-muted">
              <span>{locale === 'hi' ? 'हर वर्ष का संतुलन' : 'Year-by-year balance'}</span>
              <span className="font-mono text-highlight">
                {annualRatePercent}% / {locale === 'hi' ? 'वर्ष' : 'yr'}
              </span>
            </div>
            <div className="space-y-1.5">
              {result.rows.map(row => {
                const principalPct = (principalInr / maxBalance) * 100
                const interestPct = ((row.compoundAmount - principalInr) / maxBalance) * 100
                return (
                  <div
                    key={row.year}
                    className="grid grid-cols-[54px_1fr_92px] items-center gap-2 text-xs"
                  >
                    <span className="font-mono text-on-canvas-muted">
                      {locale === 'hi' ? `वर्ष ${row.year}` : `Yr ${row.year}`}
                    </span>
                    <div className="flex h-4 overflow-hidden rounded bg-node">
                      <div
                        className="h-full bg-signal"
                        style={{ width: `${principalPct.toFixed(2)}%` }}
                      />
                      <div
                        className="h-full bg-healthy"
                        style={{ width: `${interestPct.toFixed(2)}%` }}
                      />
                    </div>
                    <strong className="text-right font-mono text-on-canvas">
                      {formatInr(row.compoundAmount)}
                    </strong>
                  </div>
                )
              })}
            </div>
          </div>

          {/* SVG Curve Comparison */}
          <div className="border-t border-node/60 pt-3">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-on-canvas-muted">
              <span>
                {locale === 'hi' ? 'चक्रवृद्धि वक्र (Compound curve)' : 'Compound growth curve'}
              </span>
              <span className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 text-healthy">
                  <span className="inline-block h-2 w-2 rounded-full bg-healthy" />
                  {locale === 'hi' ? 'चक्रवृद्धि' : 'Compound'}
                </span>
                {compareSimple && (
                  <span className="inline-flex items-center gap-1 text-highlight">
                    <span className="inline-block h-2 w-2 rounded-full bg-signal" />
                    {locale === 'hi' ? 'साधारण' : 'Simple'}
                  </span>
                )}
              </span>
            </div>

            <svg
              viewBox="0 0 560 200"
              className="w-full"
              role="img"
              aria-label={`Compound growth from ${formatInr(principalInr)} to ${formatInr(result.endingBalanceInr)} over ${years} years at ${annualRatePercent}%`}
            >
              {/* Baseline & top grid */}
              <line x1={chartLeft} y1={chartTop} x2={chartRight} y2={chartTop} stroke="var(--border-node)" strokeOpacity="0.35" strokeDasharray="4 4" />
              <line x1={chartLeft} y1={(chartTop + chartBottom) / 2} x2={chartRight} y2={(chartTop + chartBottom) / 2} stroke="var(--border-node)" strokeOpacity="0.25" strokeDasharray="4 4" />
              <line x1={chartLeft} y1={chartBottom} x2={chartRight} y2={chartBottom} stroke="var(--border-node)" strokeWidth="2" />
              <line x1={chartLeft} y1={chartTop} x2={chartLeft} y2={chartBottom} stroke="var(--border-node)" strokeWidth="2" />

              <text x={chartLeft - 8} y={chartTop + 5} textAnchor="end" fill="var(--fg-on-canvas-muted)" fontSize="12">
                {formatInr(Math.round(maxY))}
              </text>
              <text x={chartLeft - 8} y={chartBottom + 4} textAnchor="end" fill="var(--fg-on-canvas-muted)" fontSize="12">
                {formatInr(principalInr)}
              </text>

              {compareSimple && (
                <path
                  d={simplePath}
                  fill="none"
                  stroke="var(--signal)"
                  strokeWidth="3"
                  strokeDasharray="6 4"
                />
              )}
              <path
                d={compoundPath}
                fill="none"
                stroke="var(--status-healthy)"
                strokeWidth="3.5"
              />

              {result.rows.map(r => (
                <g key={`pt-${r.year}`}>
                  <circle
                    cx={xForYear(r.year)}
                    cy={yForValue(r.compoundAmount)}
                    r="4.5"
                    fill="var(--status-healthy)"
                  />
                  {(years <= 6 || r.year === 0 || r.year === years || r.year % 2 === 0) && (
                    <text
                      x={xForYear(r.year)}
                      y={chartBottom + 20}
                      textAnchor="middle"
                      fill="var(--fg-on-canvas-muted)"
                      fontSize="12"
                    >
                      {r.year}y
                    </text>
                  )}
                </g>
              ))}
            </svg>
          </div>
        </div>
      </div>
    </section>
  )
}

export const growthVisualSkill: VisualSkillDefinition<GrowthInput> = {
  id: 'growth',
  version: 1,
  subject: 'finance',
  title: { en: 'Compound growth', hi: 'चक्रवृद्धि वृद्धि' },
  summary: {
    en: 'Compare compound and simple interest balances year by year.',
    hi: 'चक्रवृद्धि और साधारण ब्याज की वर्ष-दर-वर्ष तुलना करें।',
  },
  inputSchema: GrowthInputSchema,
  defaultInput: { principalInr: 10_000, annualRatePercent: 10, years: 3 },
  Component: GrowthSkillView,
  accessibleSummary: (input, locale) => {
    const r = computeCompoundGrowth(input)
    return locale === 'hi'
      ? `${formatInr(r.principalInr)} से ${r.years} वर्षों में ${r.annualRatePercent}% पर ${formatInr(r.endingBalanceInr)}`
      : `${formatInr(r.principalInr)} grows to ${formatInr(r.endingBalanceInr)} in ${r.years} years at ${r.annualRatePercent}%`
  },
}
