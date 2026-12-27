'use client'

import 'katex/dist/katex.min.css'

import { useEffect, useState } from 'react'
import { CheckCircle2, HelpCircle, Minus, Plus, RotateCcw } from 'lucide-react'
import {
  BalanceInputSchema,
  evaluateBalanceAttempt,
  REACTIONS,
  type BalanceInput,
  type ReactionId,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { emitLearningToast } from '../FeedbackToast.tsx'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
}

function formatFormulaPlain(formula: string): string {
  return formula.replace(/[0-9]/g, digit => SUBSCRIPT_MAP[digit] ?? digit)
}

function buildMhchemString(
  species: readonly [string, string, string],
  coeffs: readonly [number, number, number],
): string {
  const term = (c: number, f: string) => (c === 1 ? f : `${c}${f}`)
  return `${term(coeffs[0], species[0])} + ${term(coeffs[1], species[1])} -> ${term(coeffs[2], species[2])}`
}

function BalanceSkillView({ initialInput, locale, onComplete }: VisualSkillProps<BalanceInput>) {
  const [reactionId, setReactionId] = useState<ReactionId>(initialInput?.reactionId ?? 'water')
  const [coeffs, setCoeffs] = useState<[number, number, number]>([1, 1, 1])
  const [katexHtml, setKatexHtml] = useState<string | null>(null)

  const evaluation = evaluateBalanceAttempt(reactionId, coeffs)
  const mhchemEq = buildMhchemString(evaluation.reaction.species, coeffs)

  useEffect(() => {
    let cancelled = false
    async function renderEquation() {
      try {
        const katexMod = await import('katex')
        await import('katex/contrib/mhchem')
        if (cancelled) return
        const html = katexMod.default.renderToString(`\\ce{${mhchemEq}}`, {
          trust: false,
          throwOnError: false,
          displayMode: false,
        })
        setKatexHtml(html)
      } catch {
        if (!cancelled) setKatexHtml(null)
      }
    }
    void renderEquation()
    return () => {
      cancelled = true
    }
  }, [mhchemEq])

  function selectReaction(nextId: ReactionId) {
    setReactionId(nextId)
    setCoeffs([1, 1, 1])
    playSoundCue('tick')
  }

  function stepCoeff(index: 0 | 1 | 2, delta: -1 | 1) {
    const next: [number, number, number] = [...coeffs]
    next[index] = Math.min(6, Math.max(1, next[index] + delta))
    setCoeffs(next)
    const nextEval = evaluateBalanceAttempt(reactionId, next)
    if (nextEval.isSmallestWholeNumbers) {
      playSoundCue('correct')
      emitLearningToast({
        tone: 'success',
        title: locale === 'hi' ? 'समीकरण संतुलित! ✓' : 'Balanced in smallest whole numbers! ✓',
        detail: `${nextEval.reaction.name[locale]} (${next.join(' : ')})`,
      })
      onComplete?.({
        passed: true,
        summary: `${nextEval.reaction.id}: ${next.join(':')}`,
      })
    } else if (nextEval.balanced) {
      playSoundCue('close')
      emitLearningToast({
        tone: 'hint',
        title: locale === 'hi' ? 'संतुलित है — थोड़ा छोटा करें!' : 'Balanced — can you reduce the ratio?',
        detail: `Try dividing all three counts by ${nextEval.commonFactor}.`,
      })
    } else {
      playSoundCue('tick')
    }
  }

  const plainEq = `${coeffs[0] === 1 ? '' : coeffs[0]}${formatFormulaPlain(evaluation.reaction.species[0])} + ${
    coeffs[1] === 1 ? '' : coeffs[1]
  }${formatFormulaPlain(evaluation.reaction.species[1])} → ${
    coeffs[2] === 1 ? '' : coeffs[2]
  }${formatFormulaPlain(evaluation.reaction.species[2])}`

  const feedbackText = evaluation.isSmallestWholeNumbers
    ? locale === 'hi'
      ? `बिल्कुल संतुलित (न्यूनतम पूर्णांक अनुपात ${coeffs.join(' : ')})! दोनों ओर हर तत्व के परमाणु बराबर हैं।`
      : `Balanced in smallest whole numbers (${coeffs.join(' : ')})! Every element is conserved on both sides.`
    : evaluation.balanced
      ? locale === 'hi'
        ? `परमाणु संतुलित हैं, पर क्या आप तीनों गुणांकों को ${evaluation.commonFactor} से भाग देकर छोटा कर सकते हैं?`
        : `Balanced! Can you divide all three coefficients by ${evaluation.commonFactor} to get the smallest whole numbers?`
      : locale === 'hi'
        ? `${evaluation.firstUnbalanced} परमाणुओं की संख्या दोनों ओर अलग है — केवल आगे के गुणांक बदलें, सबस्क्रिप्ट नहीं।`
        : `${evaluation.firstUnbalanced} atom counts differ on left vs right — adjust only the front coefficients, keeping subscripts locked.`

  return (
    <section
      data-testid="skill-balance"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi' ? 'रसायन विज्ञान · समीकरण संतुलन' : 'Chemistry · Equation balancing'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'केवल गुणांक बदलें ताकि दोनों ओर परमाणु बराबर हों'
              : 'Adjust coefficients to conserve every element (keep subscripts fixed)'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setCoeffs([1, 1, 1])}
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-3 py-1.5 text-sm text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        {/* Controls & Coaching */}
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? '1. अभिक्रिया चुनें' : '1. Choose reaction'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {REACTIONS.map(rxn => (
                <button
                  key={rxn.id}
                  type="button"
                  aria-pressed={reactionId === rxn.id}
                  onClick={() => selectReaction(rxn.id)}
                  className={cn(
                    'min-h-11 rounded-control border px-3 py-2 text-sm font-medium',
                    reactionId === rxn.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-page text-ink hover:bg-surface-muted',
                  )}
                >
                  {rxn.name[locale]}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-control border border-border bg-page p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? '2. गुणांक सेट करें (1–6)' : '2. Set coefficients (1–6)'}
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {evaluation.reaction.species.map((formula, idx) => {
                const slot = idx as 0 | 1 | 2
                const plain = formatFormulaPlain(formula)
                return (
                  <div
                    key={`${reactionId}-${formula}-${idx}`}
                    className="flex flex-col items-center gap-2 rounded-control border border-border bg-surface p-3"
                  >
                    <span className="font-mono text-sm font-semibold text-ink">{plain}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Decrease ${formula} coefficient`}
                        disabled={coeffs[slot] <= 1}
                        onClick={() => stepCoeff(slot, -1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-border bg-page text-ink hover:bg-surface-muted disabled:opacity-40"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <span
                        data-testid={`coeff-${slot}`}
                        className="w-6 text-center font-mono text-base font-bold text-ink"
                      >
                        {coeffs[slot]}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${formula} coefficient`}
                        disabled={coeffs[slot] >= 6}
                        onClick={() => stepCoeff(slot, 1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-border bg-page text-ink hover:bg-surface-muted disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div
            role="status"
            data-testid="balance-feedback"
            className={cn(
              'flex items-start gap-2 rounded-control border p-3.5 text-sm',
              evaluation.isSmallestWholeNumbers
                ? 'border-healthy/40 bg-surface text-healthy'
                : 'border-pending/40 bg-surface-selected text-ink',
            )}
          >
            {evaluation.isSmallestWholeNumbers ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-healthy" aria-hidden="true" />
            ) : (
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
            )}
            <span>{feedbackText}</span>
          </div>
        </div>

        {/* Visual Stage: KaTeX Equation + Atom-Conservation Dots */}
        <div className="space-y-4 rounded-control bg-canvas p-4 text-on-canvas">
          <div
            data-testid="balance-equation"
            className="flex min-h-16 items-center justify-center rounded-control border border-node bg-node/70 px-4 py-3 text-center text-2xl font-semibold text-on-canvas"
          >
            {katexHtml ? (
              <span
                className="katex-chem"
                dangerouslySetInnerHTML={{ __html: katexHtml }}
              />
            ) : (
              <span className="font-mono">{plainEq}</span>
            )}
          </div>

          {/* Atom-conservation SVG */}
          <svg
            viewBox="0 0 580 196"
            className="w-full"
            role="img"
            aria-label={`Atom conservation tally for ${plainEq}`}
          >
            <text x="136" y="28" textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="14" fontWeight="600">
              {locale === 'hi' ? 'अभिकारक (Reactants)' : 'Reactants (Left)'}
            </text>
            <text x="290" y="28" textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="13">
              {locale === 'hi' ? 'तत्व' : 'Element'}
            </text>
            <text x="444" y="28" textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="14" fontWeight="600">
              {locale === 'hi' ? 'उत्पाद (Products)' : 'Products (Right)'}
            </text>

            {evaluation.elementCounts.map((row, rowIdx) => {
              const y = 84 + rowIdx * 74
              const dotColor = rowIdx === 0 ? 'var(--signal)' : 'var(--status-healthy)'
              const renderDots = (cx: number, count: number) => {
                const capped = Math.min(count, 12)
                const spacing = Math.min(26, 178 / Math.max(capped, 1))
                const radius = Math.min(11, 70 / Math.max(capped, 1))
                return Array.from({ length: capped }, (_, i) => (
                  <circle
                    key={`${row.element}-${cx}-${i}`}
                    cx={cx + spacing * (i - (capped - 1) / 2)}
                    cy={y}
                    r={radius}
                    fill={dotColor}
                  />
                ))
              }

              return (
                <g key={row.element}>
                  {renderDots(136, row.left)}
                  <text x="136" y={y + 30} textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="13">
                    {row.left} {row.element}
                  </text>

                  <circle
                    cx="290"
                    cy={y}
                    r="21"
                    fill="var(--bg-node)"
                    stroke={row.equal ? 'var(--status-healthy)' : 'var(--status-offline)'}
                    strokeWidth="2.5"
                  />
                  <text
                    x="290"
                    y={y + 6}
                    textAnchor="middle"
                    fill="var(--fg-on-canvas)"
                    fontSize="16"
                    fontWeight="700"
                  >
                    {row.element}
                  </text>
                  <text
                    x="290"
                    y={y + 32}
                    textAnchor="middle"
                    fill={row.equal ? 'var(--status-healthy)' : 'var(--status-offline)'}
                    fontSize="13"
                    fontWeight="700"
                  >
                    {row.equal ? '=' : '≠'}
                  </text>

                  {renderDots(444, row.right)}
                  <text x="444" y={y + 30} textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="13">
                    {row.right} {row.element}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      </div>
    </section>
  )
}

export const balanceVisualSkill: VisualSkillDefinition<BalanceInput> = {
  id: 'balance',
  version: 1,
  subject: 'chemistry',
  title: { en: 'Chemical balancing', hi: 'समीकरण संतुलन' },
  summary: {
    en: 'Balance chemical equations with KaTeX mhchem rendering and live atom dots.',
    hi: 'KaTeX mhchem और परमाणु बिंदुओं के साथ रासायनिक समीकरण संतुलित करें।',
  },
  inputSchema: BalanceInputSchema,
  defaultInput: { reactionId: 'water' },
  Component: BalanceSkillView,
  accessibleSummary: (input, locale) => {
    const evalRes = evaluateBalanceAttempt(input.reactionId, [1, 1, 1])
    return locale === 'hi'
      ? `${evalRes.reaction.name.hi}: संतुलित गुणांक ${evalRes.solution.join(' : ')}`
      : `${evalRes.reaction.name.en}: balanced coefficients ${evalRes.solution.join(' : ')}`
  },
}
