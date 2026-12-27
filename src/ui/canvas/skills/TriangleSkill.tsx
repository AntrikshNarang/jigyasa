'use client'

import { useState } from 'react'
import { CheckCircle2, Eye, RotateCcw } from 'lucide-react'
import {
  computeRightTriangle,
  TriangleInputSchema,
  type TriangleInput,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { emitLearningToast } from '../FeedbackToast.tsx'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

const PRESETS: readonly { label: string; base: number; height: number }[] = [
  { label: '3–4–5', base: 4, height: 3 },
  { label: '5–12–13', base: 12, height: 5 },
  { label: '8–15–17', base: 8, height: 15 },
  { label: '7–24–25', base: 7, height: 24 },
]

function TriangleSkillView({ initialInput, locale, onComplete }: VisualSkillProps<TriangleInput>) {
  const [base, setBase] = useState(initialInput?.base ?? 4)
  const [height, setHeight] = useState(initialInput?.height ?? 3)
  const [guess, setGuess] = useState('')
  const [revealed, setRevealed] = useState(false)

  const tri = computeRightTriangle({ base, height })
  const parsedGuess = Number(guess)
  const isCorrect = revealed && guess.trim() !== '' && Math.abs(parsedGuess - tri.hypotenuse) < 0.05

  // Equal-axis scale inside 520x240 SVG viewport
  const scale = Math.min(300 / base, 145 / height)
  const w = base * scale
  const h = height * scale
  const x = 260 - w / 2
  const y = 118 + h / 2

  return (
    <section
      data-testid="skill-triangle"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi' ? 'ज्यामिति · समकोण त्रिभुज' : 'Geometry · Right triangles'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'आधार और ऊँचाई बदलें और कर्ण (Hypotenuse) की जाँच करें'
              : 'Adjust base & height and verify the hypotenuse'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setBase(4)
            setHeight(3)
            setGuess('')
            setRevealed(false)
          }}
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-3 py-1.5 text-sm text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(p => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setBase(p.base)
                  setHeight(p.height)
                  setGuess('')
                  setRevealed(false)
                }}
                className={cn(
                  'min-h-11 rounded-control border px-3 py-1.5 font-mono text-xs font-semibold',
                  base === p.base && height === p.height
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-page text-ink hover:bg-surface-muted',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          <label className="block text-sm font-medium text-ink">
            <span className="flex justify-between">
              <span>{locale === 'hi' ? 'आधार (Base a)' : 'Base (a)'}</span>
              <strong className="font-mono">{base} cm</strong>
            </span>
            <input
              type="range"
              min={3}
              max={24}
              value={base}
              onChange={e => {
                setBase(Number(e.target.value))
                setRevealed(false)
              }}
              className="mt-1 w-full accent-accent"
            />
          </label>

          <label className="block text-sm font-medium text-ink">
            <span className="flex justify-between">
              <span>{locale === 'hi' ? 'ऊँचाई (Height b)' : 'Height (b)'}</span>
              <strong className="font-mono">{height} cm</strong>
            </span>
            <input
              type="range"
              min={3}
              max={24}
              value={height}
              onChange={e => {
                setHeight(Number(e.target.value))
                setRevealed(false)
              }}
              className="mt-1 w-full accent-accent"
            />
          </label>

          <div className="rounded-control border border-border bg-page p-4">
            <label htmlFor="tri-guess" className="block text-sm font-medium text-ink">
              {locale === 'hi'
                ? 'कर्ण (c) कितना होगा? (अनुमान लिखें या सीधे देखें)'
                : 'Predict the hypotenuse c (cm), or reveal:'}
            </label>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <input
                id="tri-guess"
                type="number"
                step="0.01"
                placeholder="e.g. 5"
                value={guess}
                onChange={e => setGuess(e.target.value)}
                className="min-h-11 w-32 rounded-control border border-border bg-surface px-3 py-2 font-mono text-sm text-ink"
              />
              <button
                type="button"
                onClick={() => {
                  setRevealed(true)
                  const hasGuess = guess.trim() !== ''
                  const exact = hasGuess && Math.abs(Number(guess) - tri.hypotenuse) < 0.05
                  if (exact) {
                    playSoundCue('correct')
                    emitLearningToast({
                      tone: 'success',
                      title: locale === 'hi' ? 'सही कर्ण! ✓' : 'Exact hypotenuse! ✓',
                      detail: `${base}² + ${height}² = ${tri.hypotenuse}²`,
                    })
                    onComplete?.({ passed: true, summary: `${base}² + ${height}² = ${tri.hypotenuse}²` })
                  } else if (hasGuess) {
                    playSoundCue('error')
                    const diff = Number((Number(guess) - tri.hypotenuse).toFixed(2))
                    emitLearningToast({
                      tone: 'hint',
                      title: locale === 'hi' ? 'थोड़ा अंतर है' : `Off by ${Math.abs(diff)} cm`,
                      detail:
                        Math.abs(Number(guess) - (base + height)) < 0.05
                          ? 'Careful: c is shorter than walking along both legs (a + b)!'
                          : `Actual c = ${tri.hypotenuse} cm (√(${base * base + height * height})).`,
                    })
                  } else {
                    playSoundCue('tick')
                  }
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                {locale === 'hi' ? 'जाँचें / दिखाएँ' : 'Check / Reveal'}
              </button>
            </div>
            {revealed && (
              <p role="status" className="mt-3 flex items-center gap-1.5 font-mono text-sm text-healthy">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {base}² + {height}² = {base * base + height * height} → c = {tri.hypotenuse} cm
                  {isCorrect ? (locale === 'hi' ? ' (सही!)' : ' (Exact!)') : ''}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center rounded-control bg-canvas p-4">
          <svg
            viewBox="0 0 520 240"
            className="w-full"
            role="img"
            aria-label={`Right triangle with base ${base} cm and height ${height} cm`}
          >
            <path
              d={`M${x} ${y} h${w} L${x} ${y - h} Z`}
              fill="rgba(248, 204, 153, 0.14)"
              stroke="var(--fg-on-canvas)"
              strokeWidth="2.5"
            />
            <line x1={x + w} y1={y} x2={x} y2={y - h} stroke="var(--signal)" strokeWidth="4.5" />
            <path d={`M${x} ${y - 14} h14 v14`} fill="none" stroke="var(--border-node)" strokeWidth="2" />
            <text x={x + w / 2} y={y + 26} textAnchor="middle" fill="var(--fg-on-canvas)" fontSize="15" fontWeight="600">
              a = {base} cm
            </text>
            <text x={x - 16} y={y - h / 2 + 5} textAnchor="end" fill="var(--fg-on-canvas)" fontSize="15" fontWeight="600">
              b = {height} cm
            </text>
            <text
              x={x + w / 2 + 24}
              y={y - h / 2 - 10}
              textAnchor="start"
              fill="var(--signal)"
              fontSize="17"
              fontWeight="700"
            >
              c = {revealed ? `${tri.hypotenuse} cm` : '?'}
            </text>
          </svg>
        </div>
      </div>
    </section>
  )
}

export const triangleVisualSkill: VisualSkillDefinition<TriangleInput> = {
  id: 'triangle',
  version: 1,
  subject: 'geometry',
  title: { en: 'Right triangles', hi: 'समकोण त्रिभुज' },
  summary: {
    en: 'Explore perpendicular legs and compute the hypotenuse with a² + b² = c².',
    hi: 'लंबवत भुजाओं को बदलें और पाइथागोरस प्रमेय से कर्ण निकालें।',
  },
  inputSchema: TriangleInputSchema,
  defaultInput: { base: 4, height: 3 },
  Component: TriangleSkillView,
  accessibleSummary: (input, locale) => {
    const t = computeRightTriangle(input)
    return locale === 'hi'
      ? `आधार ${t.base} सेमी, ऊँचाई ${t.height} सेमी, कर्ण ${t.hypotenuse} सेमी`
      : `Base ${t.base} cm, height ${t.height} cm, hypotenuse ${t.hypotenuse} cm`
  },
}
