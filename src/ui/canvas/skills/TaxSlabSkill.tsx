'use client'

import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import {
  computeIndiaTaxSlabs,
  TaxSlabInputSchema,
  type TaxSlabInput,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

const INCOME_PRESETS: readonly { label: string; value: number }[] = [
  { label: '₹8L', value: 800_000 },
  { label: '₹14L', value: 1_400_000 },
  { label: '₹18L', value: 1_800_000 },
  { label: '₹25L', value: 2_500_000 },
]

// Distinct high-contrast warm/cool band fills readable on dark canvas
const SLAB_COLORS = [
  '#7e8a97', // 0%
  '#4f9e95', // 5%
  '#2c8c7e', // 10%
  '#6c78d4', // 15%
  '#b47db8', // 20%
  '#e08d4f', // 25%
  '#d95d4c', // 30%
] as const

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function formatLakhs(amount: number): string {
  const lakhs = amount / 100_000
  return Number.isInteger(lakhs) ? `₹${lakhs}L` : `₹${lakhs.toFixed(1)}L`
}

function TaxSlabSkillView({ initialInput, locale }: VisualSkillProps<TaxSlabInput>) {
  const [taxableIncomeInr, setTaxableIncomeInr] = useState(
    initialInput?.taxableIncomeInr ?? 1_400_000,
  )

  const result = computeIndiaTaxSlabs({ taxableIncomeInr })
  const maxBandTax = Math.max(...result.bands.map(b => b.taxInr), 1)

  // Compute proportional SVG strip geometry
  const stripX = 24
  const stripWidth = 532
  let cursor = stripX
  const segments = result.bands.map((band, index) => {
    const width = (stripWidth * band.portionInr) / taxableIncomeInr
    const x = cursor
    cursor += width
    return {
      ...band,
      x,
      width,
      color: SLAB_COLORS[Math.min(index, SLAB_COLORS.length - 1)],
    }
  })

  return (
    <section
      data-testid="skill-slab"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi'
              ? 'कराधान · भारत AY 2026–27 नई व्यवस्था स्लैब'
              : 'Taxation · India AY 2026–27 new-regime slabs'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'सीमांत कर स्लैब: ऊँचे स्लैब का अर्थ पूरी आय पर वही दर नहीं है'
              : 'Marginal tax slabs: entering a higher slab only taxes the slice inside it'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setTaxableIncomeInr(1_400_000)}
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-3 py-1.5 text-sm text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        {/* Controls & Key Metrics */}
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? 'उदाहरण कर-योग्य आय चुनें' : 'Choose sample taxable income'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {INCOME_PRESETS.map(p => (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={taxableIncomeInr === p.value}
                  onClick={() => {
                    setTaxableIncomeInr(p.value)
                    playSoundCue('tick')
                  }}
                  className={cn(
                    'min-h-11 rounded-control border px-3.5 py-2 font-mono text-sm font-semibold',
                    taxableIncomeInr === p.value
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-page text-ink hover:bg-surface-muted',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-control border border-border bg-page p-4">
            <label className="block text-sm">
              <span className="flex items-center justify-between font-medium text-ink">
                <span>{locale === 'hi' ? 'कर-योग्य आय' : 'Taxable income'}</span>
                <strong className="font-mono">
                  {formatInr(taxableIncomeInr)} ({formatLakhs(taxableIncomeInr)})
                </strong>
              </span>
              <input
                type="range"
                min={400_000}
                max={3_000_000}
                step={50_000}
                value={taxableIncomeInr}
                onChange={e => setTaxableIncomeInr(Number(e.target.value))}
                className="mt-2 w-full accent-[var(--accent-primary)]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-control border border-border bg-page p-3">
              <p className="text-xs text-ink-muted">
                {locale === 'hi' ? 'कुल स्लैब कर' : 'Total slab tax'}
              </p>
              <p data-testid="tax-total" className="mt-0.5 font-mono text-base font-bold text-ink">
                {formatInr(result.totalSlabTaxInr)}
              </p>
            </div>
            <div className="rounded-control border border-border bg-page p-3">
              <p className="text-xs text-ink-muted">
                {locale === 'hi' ? 'सीमांत दर (Top slab)' : 'Marginal rate'}
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-pending">
                {result.marginalRate}%
              </p>
            </div>
            <div className="rounded-control border border-border bg-page p-3">
              <p className="text-xs text-ink-muted">
                {locale === 'hi' ? 'प्रभावी दर (Effective)' : 'Effective rate'}
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-healthy">
                {result.effectiveRate}%
              </p>
            </div>
          </div>

          <p className="rounded-control border border-border bg-surface-muted/50 p-3 text-xs leading-relaxed text-ink-muted">
            {locale === 'hi'
              ? 'शैक्षिक अस्वीकरण: यह केवल भारत AY 2026–27 नई व्यवस्था के सामान्य आय स्लैब का उदाहरण है — छूट (rebate), मानक कटौती, सरचार्ज और सेस से पहले। यह कर-फ़ाइलिंग सलाह नहीं है।'
              : 'Educational disclaimer: India AY 2026–27 new-regime ordinary-income slab illustration only — before section 87A rebates, standard deduction, surcharge, and cess. Not tax-filing advice.'}
          </p>
        </div>

        {/* Visual Stage: Proportional Band Strip + Per-Slab Tax Contribution Bars */}
        <div className="space-y-4 rounded-control bg-canvas p-4 text-on-canvas">
          <div>
            <div className="mb-1 flex items-center justify-between text-xs text-on-canvas-muted">
              <span>{locale === 'hi' ? 'आय के टुकड़े और दर' : 'Income slices by marginal rate'}</span>
              <span className="font-mono text-highlight">{formatLakhs(taxableIncomeInr)}</span>
            </div>

            <svg
              viewBox="0 0 580 156"
              className="w-full"
              role="img"
              aria-label={`Tax slabs for ${formatInr(taxableIncomeInr)} totaling ${formatInr(result.totalSlabTaxInr)} slab tax`}
            >
              {segments.map(seg => {
                const centerX = seg.x + seg.width / 2
                const showInside = seg.width >= 48
                return (
                  <g key={seg.label}>
                    <rect
                      x={seg.x}
                      y={50}
                      width={Math.max(seg.width - 2, 2)}
                      height={54}
                      rx={4}
                      fill={seg.color}
                    />
                    {showInside && (
                      <>
                        <text
                          x={centerX}
                          y={36}
                          textAnchor="middle"
                          fill="var(--fg-on-canvas)"
                          fontSize="14"
                          fontWeight="700"
                        >
                          {seg.rate}%
                        </text>
                        <text
                          x={centerX}
                          y={128}
                          textAnchor="middle"
                          fill="var(--fg-on-canvas-muted)"
                          fontSize="13"
                        >
                          {(seg.portionInr / 100_000).toFixed(seg.portionInr % 100_000 === 0 ? 0 : 1)}L
                        </text>
                      </>
                    )}
                  </g>
                )
              })}
            </svg>
          </div>

          <div className="space-y-2 border-t border-node/60 pt-3">
            <p className="text-xs text-on-canvas-muted">
              {locale === 'hi' ? 'हर स्लैब से कर योगदान' : 'Tax contributed by each slice'}
            </p>
            {result.bands.map((band, index) => {
              const barPct = band.taxInr === 0 ? 0 : Math.max(4, (band.taxInr / maxBandTax) * 100)
              return (
                <div
                  key={band.label}
                  className="grid grid-cols-[120px_1fr_88px] items-center gap-2 text-xs"
                >
                  <span className="truncate font-mono text-on-canvas-muted">
                    {band.label} ({band.rate}%)
                  </span>
                  <div className="h-3.5 overflow-hidden rounded bg-node">
                    <div
                      className="h-full rounded"
                      style={{
                        width: `${barPct.toFixed(1)}%`,
                        backgroundColor: SLAB_COLORS[Math.min(index, SLAB_COLORS.length - 1)],
                      }}
                    />
                  </div>
                  <strong className="text-right font-mono text-on-canvas">
                    {formatInr(band.taxInr)}
                  </strong>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}

export const taxSlabVisualSkill: VisualSkillDefinition<TaxSlabInput> = {
  id: 'slab',
  version: 1,
  subject: 'taxation',
  title: { en: 'India tax slabs', hi: 'भारत कर स्लैब' },
  summary: {
    en: 'Split taxable income across India AY 2026–27 new-regime marginal bands.',
    hi: 'भारत AY 2026–27 नई व्यवस्था के सीमांत स्लैब में कर-योग्य आय को बाँटें।',
  },
  inputSchema: TaxSlabInputSchema,
  defaultInput: { taxableIncomeInr: 1_400_000 },
  Component: TaxSlabSkillView,
  accessibleSummary: (input, locale) => {
    const r = computeIndiaTaxSlabs(input)
    return locale === 'hi'
      ? `${formatInr(r.taxableIncomeInr)} पर कुल स्लैब कर ${formatInr(r.totalSlabTaxInr)} (प्रभावी दर ${r.effectiveRate}%)`
      : `${formatInr(r.taxableIncomeInr)} yields ${formatInr(r.totalSlabTaxInr)} slab tax (${r.effectiveRate}% effective rate)`
  },
}
