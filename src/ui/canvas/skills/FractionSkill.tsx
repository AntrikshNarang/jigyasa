'use client'

import { useState } from 'react'
import { CheckCircle2, Eye, HelpCircle, RotateCcw } from 'lucide-react'
import {
  computeEquivalentFraction,
  FractionInputSchema,
  type FractionInput,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { emitLearningToast } from '../FeedbackToast.tsx'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

const PRESETS: readonly { label: string; numerator: number; denominator: number }[] = [
  { label: '1/2', numerator: 1, denominator: 2 },
  { label: '2/3', numerator: 2, denominator: 3 },
  { label: '3/4', numerator: 3, denominator: 4 },
  { label: '3/5', numerator: 3, denominator: 5 },
]

function FractionSkillView({ initialInput, locale, onComplete }: VisualSkillProps<FractionInput>) {
  const [numerator, setNumerator] = useState(initialInput?.numerator ?? 1)
  const [denominator, setDenominator] = useState(initialInput?.denominator ?? 2)
  const [splitFactor, setSplitFactor] = useState(initialInput?.splitFactor ?? 2)
  const [guess, setGuess] = useState<number>(initialInput?.numerator ?? 1)
  const [checked, setChecked] = useState(false)
  const [revealed, setRevealed] = useState(false)

  const result = computeEquivalentFraction({ numerator, denominator, splitFactor })
  const delta = guess - result.targetNumerator // negative = short, positive = over, 0 = exact
  const isCorrect = checked && delta === 0
  const isShort = checked && delta < 0
  const isOver = checked && delta > 0

  function selectFraction(n: number, d: number) {
    setNumerator(n)
    setDenominator(d)
    setGuess(n)
    setChecked(false)
    setRevealed(false)
    playSoundCue('tick')
  }

  function selectSplit(k: number) {
    setSplitFactor(k)
    setGuess(numerator)
    setChecked(false)
    setRevealed(false)
    playSoundCue('tick')
  }

  function pickGuess(nextGuess: number) {
    setGuess(nextGuess)
    setChecked(false)
    setRevealed(false)
    playSoundCue('tick')
  }

  function handleCheck() {
    setChecked(true)
    if (delta === 0) {
      playSoundCue('correct')
      emitLearningToast({
        tone: 'success',
        title: locale === 'hi' ? 'शाबाश! बिल्कुल सही ✓' : 'Great work! Exact match ✓',
        detail: `${numerator}/${denominator} = ${result.targetNumerator}/${result.targetDenominator}`,
      })
      onComplete?.({
        passed: true,
        summary: `${numerator}/${denominator} = ${result.targetNumerator}/${result.targetDenominator}`,
      })
    } else if (Math.abs(delta) === 1) {
      playSoundCue('close')
      emitLearningToast({
        tone: 'hint',
        title: locale === 'hi' ? 'बहुत करीब! बस 1 टुकड़े का अंतर है' : 'So close! Off by just 1 piece',
        detail: delta < 0 ? 'Look at the pulsing dashed +1 slot.' : 'Look at the red extra piece past the guide line.',
      })
    } else {
      playSoundCue('error')
      emitLearningToast({
        tone: 'hint',
        title: locale === 'hi' ? 'अंतर देखें और फिर कोशिश करें' : 'Compare with the dashed guide line',
        detail: delta < 0 ? `${Math.abs(delta)} pieces short of ${numerator}/${denominator}.` : `${Math.abs(delta)} pieces past ${numerator}/${denominator}.`,
      })
    }
  }

  const targetX = 54 + 472 * result.ratio
  const guessX = 54 + (472 * guess) / result.targetDenominator
  const diffAbs = Math.abs(delta)

  const diagnosticMessage = isCorrect
    ? locale === 'hi'
      ? `बिल्कुल सही! ${numerator}/${denominator} = ${result.targetNumerator}/${result.targetDenominator} — टुकड़े छोटे हुए, पर रंगा हुआ भाग बिल्कुल बराबर है।`
      : `Spot on! ${numerator}/${denominator} = ${result.targetNumerator}/${result.targetDenominator} — smaller pieces, exact same shaded length.`
    : isShort
      ? locale === 'hi'
        ? `आपने ${guess}/${result.targetDenominator} रंगा — यह ${numerator}/${denominator} से ${diffAbs} टुकड़ा कम है। ऊपर की पट्टी से सीध मिलाएँ और पारदर्शी (dashed) खाली हिस्सा देखें!`
        : `You shaded ${guess}/${result.targetDenominator} — that is ${diffAbs} piece${diffAbs > 1 ? 's' : ''} short of ${numerator}/${denominator}. Look at the translucent missing slot${diffAbs > 1 ? 's' : ''} aligned below the guide line!`
      : locale === 'hi'
        ? `आपने ${guess}/${result.targetDenominator} रंगा — यह ${numerator}/${denominator} से ${diffAbs} टुकड़ा ज़्यादा निकल गया! लाल छायांकित अतिरिक्त हिस्से देखें।`
        : `You shaded ${guess}/${result.targetDenominator} — that is ${diffAbs} piece${diffAbs > 1 ? 's' : ''} past ${numerator}/${denominator}. See the translucent red overshoot past the guide line!`

  return (
    <section
      data-testid="skill-fraction"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi' ? 'गणित · समतुल्य भिन्न' : 'Maths · Equivalent fractions'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'पट्टी के टुकड़ों पर क्लिक करके रंगें और अंतर तुरंत देखें'
              : 'Click pieces on the split strip to shade, then check visual gap'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            selectFraction(1, 2)
            setSplitFactor(2)
            playSoundCue('reset')
          }}
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-3 py-1.5 text-sm text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        {/* Controls & Diagnostic Feedback */}
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? '1. मूल भिन्न चुनें' : '1. Choose starting fraction'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESETS.map(p => (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={numerator === p.numerator && denominator === p.denominator}
                  onClick={() => selectFraction(p.numerator, p.denominator)}
                  className={cn(
                    'min-h-11 rounded-control border px-3.5 py-2 font-mono text-sm font-semibold',
                    numerator === p.numerator && denominator === p.denominator
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-page text-ink hover:bg-surface-muted',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? '2. हर हिस्से को कितने बराबर टुकड़ों में बाँटें?' : '2. Split each piece into'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {[2, 3, 4].map(k => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={splitFactor === k}
                  onClick={() => selectSplit(k)}
                  className={cn(
                    'min-h-11 rounded-control border px-3.5 py-2 text-sm font-semibold',
                    splitFactor === k
                      ? 'border-accent bg-surface-selected text-ink'
                      : 'border-border bg-page text-ink-muted hover:text-ink',
                  )}
                >
                  ×{k} ({denominator * k} {locale === 'hi' ? 'टुकड़े' : 'parts'})
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-control border border-border bg-page p-4">
            <label htmlFor="fraction-guess" className="block text-sm font-medium text-ink">
              {locale === 'hi'
                ? `दाईं ओर के टुकड़ों पर क्लिक करें या चुनें: ${result.targetDenominator} में से कितने हिस्से ${numerator}/${denominator} के बराबर हैं?`
                : `Click pieces on the split strip or pick: how many of ${result.targetDenominator} equal ${numerator}/${denominator}?`}
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                id="fraction-guess"
                value={guess}
                onChange={e => pickGuess(Number(e.target.value))}
                className="min-h-11 rounded-control border border-border bg-surface px-3 py-2 font-mono text-sm text-ink"
              >
                {Array.from({ length: result.targetDenominator }, (_, i) => i + 1).map(n => (
                  <option key={n} value={n}>
                    {n} / {result.targetDenominator}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCheck}
                className="min-h-11 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
              >
                {locale === 'hi' ? 'अनुमान जाँचें' : 'Check prediction'}
              </button>
              {checked && !isCorrect && !revealed && (
                <button
                  type="button"
                  onClick={() => {
                    setRevealed(true)
                    setGuess(result.targetNumerator)
                  }}
                  className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === 'hi' ? 'सही उत्तर दिखाएँ' : 'Show exact'}
                </button>
              )}
            </div>

            {checked && (
              <div
                role="status"
                data-testid="fraction-feedback"
                className={cn(
                  'mt-3 flex items-start gap-2 rounded-control border p-3 text-sm',
                  isCorrect
                    ? 'border-healthy/40 bg-surface text-healthy'
                    : isShort
                      ? 'border-pending/50 bg-surface-selected text-ink'
                      : 'border-offline/40 bg-red-50 text-ink',
                )}
              >
                {isCorrect ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-healthy" aria-hidden="true" />
                ) : (
                  <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
                )}
                <span>{diagnosticMessage}</span>
              </div>
            )}
          </div>
        </div>

        {/* Synchronized Visuals with Translucent Missing / Excess Highlight + Alignment Guide */}
        <div className="space-y-4 rounded-control bg-canvas p-4 text-on-canvas">
          <div className="relative space-y-4">
            {/* Vertical dashed reference guide dropping from original fraction edge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-6 bottom-0 z-10 border-l-2 border-dashed border-highlight/70"
              style={{ left: `${(result.ratio * 100).toFixed(2)}%` }}
            />

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-on-canvas-muted">
                <span>{locale === 'hi' ? 'मूल पट्टी' : 'Original strip'}</span>
                <strong className="font-mono text-highlight">
                  {numerator}/{denominator}
                </strong>
              </div>
              <div className="flex h-11 gap-1">
                {Array.from({ length: denominator }, (_, i) => (
                  <div
                    key={i}
                    className={cn(
                      'flex-1 rounded',
                      i < numerator ? 'bg-signal' : 'bg-node',
                    )}
                  />
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-on-canvas-muted">
                <span>
                  {locale === 'hi' ? 'विभाजित पट्टी (क्लिक करके रंगें)' : 'Split strip (click blocks to shade)'}
                </span>
                <strong className="font-mono text-highlight">
                  {guess}/{result.targetDenominator}
                  {checked && !isCorrect && (
                    <span className="ml-1.5 text-[11px] font-semibold text-on-canvas">
                      ({delta < 0 ? `${diffAbs} short` : `+${diffAbs} extra`})
                    </span>
                  )}
                </strong>
              </div>
              <div className="flex h-12 gap-1" role="group" aria-label="Interactive fraction blocks">
                {Array.from({ length: result.targetDenominator }, (_, i) => {
                  const isUserShaded = i < guess
                  const isMissingSlot = isShort && i >= guess && i < result.targetNumerator
                  const isExcessSlot = isOver && i >= result.targetNumerator && i < guess
                  const isExactCorrect = isCorrect && i < result.targetNumerator

                  return (
                    <button
                      key={i}
                      type="button"
                      aria-label={`Shade ${i + 1} of ${result.targetDenominator}`}
                      onClick={() => pickGuess(i + 1)}
                      className={cn(
                        'relative flex h-full flex-1 items-center justify-center rounded border text-[11px] font-mono font-bold transition-all',
                        isExactCorrect
                          ? 'border-healthy bg-healthy text-ink'
                          : isExcessSlot
                            ? 'border-2 border-dashed border-offline bg-offline/35 text-on-canvas'
                            : isUserShaded
                              ? 'border-signal bg-signal/85 text-ink'
                              : isMissingSlot
                                ? 'border-2 border-dashed border-healthy bg-healthy/25 text-healthy animate-pulse'
                                : 'border-node bg-node text-on-canvas-muted hover:border-highlight',
                      )}
                    >
                      {isMissingSlot ? '+1' : isExcessSlot ? '−1' : i + 1}
                    </button>
                  )
                })}
              </div>
              {checked && !isCorrect && (
                <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-on-canvas-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm bg-signal" />
                    {locale === 'hi' ? 'आपका चयन' : 'Your shaded pieces'}
                  </span>
                  {isShort && (
                    <span className="inline-flex items-center gap-1.5 text-healthy">
                      <span className="inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-healthy bg-healthy/30" />
                      {locale === 'hi' ? `कम हिस्से (+${diffAbs})` : `Missing to match (${diffAbs})`}
                    </span>
                  )}
                  {isOver && (
                    <span className="inline-flex items-center gap-1.5 text-offline">
                      <span className="inline-block h-2.5 w-2.5 rounded-sm border border-dashed border-offline bg-offline/35" />
                      {locale === 'hi' ? `अतिरिक्त हिस्से (+${diffAbs})` : `Extra past target (${diffAbs})`}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Synchronized SVG number line showing target vs user's guess */}
          <svg
            viewBox="0 0 580 156"
            className="w-full"
            role="img"
            aria-label={`Number line comparing ${numerator}/${denominator} and ${guess}/${result.targetDenominator}`}
          >
            {/* Vertical alignment line */}
            <line
              x1={targetX}
              y1="30"
              x2={targetX}
              y2="132"
              stroke="var(--accent-highlight)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              opacity="0.7"
            />

            {/* Top line: original fraction */}
            <line x1="54" y1="45" x2="526" y2="45" stroke="var(--border-node)" strokeWidth="3" />
            <line x1="54" y1="45" x2={targetX} y2="45" stroke="var(--signal)" strokeWidth="7" />
            {Array.from({ length: denominator + 1 }, (_, i) => (
              <line
                key={`t-${i}`}
                x1={54 + (472 * i) / denominator}
                y1="36"
                x2={54 + (472 * i) / denominator}
                y2="54"
                stroke="var(--fg-on-canvas)"
                strokeWidth="2"
              />
            ))}
            <circle cx={targetX} cy="45" r="8" fill="var(--signal)" />
            <text x={targetX} y="23" textAnchor="middle" fill="var(--accent-highlight)" fontSize="15" fontWeight="700">
              {numerator}/{denominator}
            </text>

            {/* Bottom line: user's split fraction + translucent delta band */}
            <line x1="54" y1="112" x2="526" y2="112" stroke="var(--border-node)" strokeWidth="3" />
            <line
              x1="54"
              y1="112"
              x2={guessX}
              y2="112"
              stroke={isCorrect ? 'var(--status-healthy)' : 'var(--signal)'}
              strokeWidth="7"
            />
            {checked && !isCorrect && (
              <line
                x1={Math.min(guessX, targetX)}
                y1="112"
                x2={Math.max(guessX, targetX)}
                y2="112"
                stroke={isShort ? 'var(--status-healthy)' : 'var(--status-offline)'}
                strokeWidth="9"
                strokeOpacity="0.45"
                strokeDasharray="6 4"
              />
            )}
            {Array.from({ length: result.targetDenominator + 1 }, (_, i) => (
              <line
                key={`b-${i}`}
                x1={54 + (472 * i) / result.targetDenominator}
                y1="104"
                x2={54 + (472 * i) / result.targetDenominator}
                y2="120"
                stroke="var(--fg-on-canvas)"
                strokeWidth="1.5"
              />
            ))}
            <circle
              cx={guessX}
              cy="112"
              r="8"
              fill={isCorrect ? 'var(--status-healthy)' : isOver ? 'var(--status-offline)' : 'var(--signal)'}
            />
            <text
              x={guessX}
              y="91"
              textAnchor="middle"
              fill={isCorrect ? 'var(--status-healthy)' : 'var(--fg-on-canvas)'}
              fontSize="15"
              fontWeight="700"
            >
              {guess}/{result.targetDenominator}
            </text>
            <text x="54" y="144" textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="14">0</text>
            <text x="526" y="144" textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="14">1</text>
          </svg>
        </div>
      </div>
    </section>
  )
}

export const fractionVisualSkill: VisualSkillDefinition<FractionInput> = {
  id: 'fraction',
  version: 1,
  subject: 'maths',
  title: { en: 'Equivalent fractions', hi: 'समतुल्य भिन्न' },
  summary: {
    en: 'Click-to-shade fraction strips with translucent missing/excess visual diff.',
    hi: 'भिन्न पट्टी पर क्लिक करके रंगें और कम/अतिरिक्त टुकड़ों का अंतर देखें।',
  },
  inputSchema: FractionInputSchema,
  defaultInput: { numerator: 1, denominator: 2, splitFactor: 2 },
  Component: FractionSkillView,
  accessibleSummary: (input, locale) => {
    const r = computeEquivalentFraction(input)
    return locale === 'hi'
      ? `${r.originalNumerator}/${r.originalDenominator} बराबर ${r.targetNumerator}/${r.targetDenominator}`
      : `${r.originalNumerator}/${r.originalDenominator} equals ${r.targetNumerator}/${r.targetDenominator}`
  },
}
