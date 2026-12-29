'use client'

import { useEffect, useState } from 'react'
import { Check, Minus, Plus, RotateCcw } from 'lucide-react'
import type { Locale } from '../../learning/contracts/common'
import { gradeFractionBuild, type FractionStepConfig } from '../../learning/guided-skills'
import { computeEquivalentFraction } from '../../learning/skills/calculators'
import { playSoundCue } from '../canvas/sound'
import { cn } from '../cn'

export function GuidedFractionBoard({
  config,
  locale,
  revealed,
  onInteracted,
  onBuildPassed,
}: {
  config: FractionStepConfig
  locale: Locale
  revealed: boolean
  onInteracted: () => void
  onBuildPassed: () => void
}) {
  const [splitFactor, setSplitFactor] = useState(config.lockedSplitFactor ?? config.initialSplitFactor)
  const [shaded, setShaded] = useState(config.initialGuess)
  const [checked, setChecked] = useState(false)
  const hi = locale === 'hi'

  useEffect(() => {
    setSplitFactor(config.lockedSplitFactor ?? config.initialSplitFactor)
    setShaded(config.initialGuess)
    setChecked(false)
  }, [config])

  useEffect(() => {
    if (revealed && config.revealGuess !== undefined) {
      setShaded(config.revealGuess)
      setChecked(true)
    }
  }, [revealed, config.revealGuess])

  const safeSplit = Math.max(2, splitFactor)
  const equiv = computeEquivalentFraction({
    numerator: config.numerator,
    denominator: config.denominator,
    splitFactor: safeSplit,
  })
  const isExplore = config.interaction === 'explore_splits'
  const isBuild = config.interaction === 'shade_match'
  const activeShaded = isExplore ? equiv.targetNumerator : shaded
  const buildResult = gradeFractionBuild(config.numerator, config.denominator, safeSplit, activeShaded)
  const isExact = checked && buildResult.passed
  const isShort = checked && buildResult.delta < 0
  const isOver = checked && buildResult.delta > 0

  function handleSplit(k: number) {
    setSplitFactor(k)
    playSoundCue('tick')
    onInteracted()
  }

  function pickShaded(next: number) {
    const clamped = Math.max(0, Math.min(equiv.targetDenominator, next))
    setShaded(clamped)
    setChecked(false)
    playSoundCue('tick')
    onInteracted()
  }

  function handleCheckStrip() {
    setChecked(true)
    onInteracted()
    if (buildResult.passed) {
      playSoundCue('correct')
      onBuildPassed()
    } else if (Math.abs(buildResult.delta) === 1) {
      playSoundCue('close')
    } else {
      playSoundCue('error')
    }
  }

  function handleReset() {
    setSplitFactor(config.lockedSplitFactor ?? config.initialSplitFactor)
    setShaded(config.initialGuess)
    setChecked(false)
    playSoundCue('reset')
  }

  const barX = 48
  const barW = 464
  const guideX = barX + barW * equiv.ratio
  const topPieceW = barW / config.denominator
  const botPieceW = barW / equiv.targetDenominator

  const traceMessage = isExplore
    ? hi
      ? `${config.numerator}/${config.denominator} को ×${splitFactor} में बाँटा गया → ${equiv.targetNumerator}/${equiv.targetDenominator} (कुल रंगी लंबाई बराबर है)`
      : `${config.numerator}/${config.denominator} sliced ×${splitFactor} → ${equiv.targetNumerator}/${equiv.targetDenominator} (exact same shaded length)`
    : isExact
      ? hi
        ? `बिल्कुल सही! ${config.numerator}/${config.denominator} = ${activeShaded}/${equiv.targetDenominator} — कोई अंतर नहीं।`
        : `Exact match! ${config.numerator}/${config.denominator} = ${activeShaded}/${equiv.targetDenominator} — zero visual gap.`
      : isShort
        ? hi
          ? `आपने ${activeShaded}/${equiv.targetDenominator} रंगा — यह ${config.numerator}/${config.denominator} से ${Math.abs(buildResult.delta)} टुकड़ा कम है।`
          : `Shaded ${activeShaded}/${equiv.targetDenominator} — ${Math.abs(buildResult.delta)} piece${Math.abs(buildResult.delta) > 1 ? 's' : ''} short of ${config.numerator}/${config.denominator}.`
        : isOver
          ? hi
            ? `आपने ${activeShaded}/${equiv.targetDenominator} रंगा — यह ${config.numerator}/${config.denominator} से ${buildResult.delta} टुकड़ा आगे निकल गया।`
            : `Shaded ${activeShaded}/${equiv.targetDenominator} — ${buildResult.delta} piece${buildResult.delta > 1 ? 's' : ''} past ${config.numerator}/${config.denominator}.`
          : hi
            ? `वर्तमान चयन: ${activeShaded}/${equiv.targetDenominator} (लक्ष्य: ${config.numerator}/${config.denominator} की डैश रेखा)`
            : `Current strip: ${activeShaded}/${equiv.targetDenominator} (compare with the ${config.numerator}/${config.denominator} dashed line)`

  return (
    <section
      data-testid="guided-fraction-board"
      className="flex flex-col overflow-hidden rounded-card border border-border bg-canvas text-on-canvas"
    >
      {/* Top Dark Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 pr-14">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {hi ? 'गणित · भिन्न पट्टी सिम्युलेटर' : 'Maths · Visual fraction strips'}
          </span>
          <span className="whitespace-nowrap rounded-full bg-node px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-on-canvas">
            {config.numerator}/{config.denominator} {isExplore ? `= ${equiv.targetNumerator}/${equiv.targetDenominator}` : `vs ${activeShaded}/${equiv.targetDenominator}`}
          </span>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {hi ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      {/* Main Interactive SVG Canvas */}
      <div className="flex flex-1 flex-col justify-center px-4 py-6 sm:px-6">
        <svg
          viewBox="0 0 560 220"
          role="img"
          aria-label={
            hi
              ? `${config.numerator}/${config.denominator} और ${activeShaded}/${equiv.targetDenominator} की तुलना पट्टियाँ`
              : `Fraction comparison strips for ${config.numerator}/${config.denominator} and ${activeShaded}/${equiv.targetDenominator}`
          }
          className="mx-auto w-full max-w-[560px]"
        >
          {/* Top Bar Label */}
          <text x={barX} y={26} fill="var(--fg-on-canvas-muted)" fontSize="13" fontWeight="600">
            {hi ? `मूल भिन्न: ${config.numerator}/${config.denominator}` : `Reference strip: ${config.numerator}/${config.denominator}`}
          </text>

          {/* Top Bar Segments */}
          {Array.from({ length: config.denominator }, (_, idx) => {
            const x = barX + idx * topPieceW
            const filled = idx < config.numerator
            return (
              <rect
                key={`top-${idx}`}
                x={x + 1.5}
                y={38}
                width={Math.max(4, topPieceW - 3)}
                height={46}
                rx={7}
                fill={filled ? 'var(--signal)' : 'var(--bg-node)'}
                stroke={filled ? 'var(--signal)' : 'var(--border-node)'}
                strokeWidth="1.5"
              />
            )
          })}

          {/* Vertical Dashed Alignment Guide Line */}
          <line
            x1={guideX}
            y1={32}
            x2={guideX}
            y2={192}
            stroke="var(--accent-highlight)"
            strokeWidth="2"
            strokeDasharray="6 5"
          />
          <text
            x={Math.min(508, Math.max(58, guideX))}
            y={104}
            textAnchor="middle"
            fill="var(--accent-highlight)"
            fontSize="12"
            fontWeight="700"
          >
            {config.numerator}/{config.denominator}
          </text>

          {/* Bottom Bar Label */}
          <text x={barX} y={126} fill="var(--fg-on-canvas-muted)" fontSize="13" fontWeight="600">
            {isExplore
              ? hi
                ? `×${splitFactor} में बँटी पट्टी: ${equiv.targetNumerator}/${equiv.targetDenominator}`
                : `Sliced ×${splitFactor}: ${equiv.targetNumerator}/${equiv.targetDenominator}`
              : hi
                ? `आपकी पट्टी (${equiv.targetDenominator} बराबर टुकड़े): ${activeShaded}/${equiv.targetDenominator}`
                : `Your strip (${equiv.targetDenominator} equal parts): ${activeShaded}/${equiv.targetDenominator}`}
          </text>

          {/* Bottom Bar Interactive Segments */}
          {Array.from({ length: equiv.targetDenominator }, (_, idx) => {
            const x = barX + idx * botPieceW
            const filled = idx < activeShaded
            const isMissingHighlight =
              isShort && idx >= activeShaded && idx < equiv.targetNumerator
            const isOvershootHighlight =
              isOver && idx >= equiv.targetNumerator && idx < activeShaded
            const interactive = !isExplore
            return (
              <g key={`bot-${idx}`}>
                <rect
                  x={x + 1.5}
                  y={138}
                  width={Math.max(4, botPieceW - 3)}
                  height={48}
                  rx={7}
                  fill={
                    isOvershootHighlight
                      ? 'var(--dark-status-offline)'
                      : isExact && filled
                        ? 'var(--dark-status-healthy)'
                        : filled
                          ? 'var(--signal)'
                          : 'var(--bg-node)'
                  }
                  fillOpacity={isOvershootHighlight ? 0.85 : 1}
                  stroke={
                    isMissingHighlight
                      ? 'var(--signal)'
                      : isOvershootHighlight
                        ? 'var(--dark-status-offline)'
                        : filled
                          ? 'var(--accent-highlight)'
                          : 'var(--border-node)'
                  }
                  strokeWidth={isMissingHighlight ? 2.5 : 1.5}
                  strokeDasharray={isMissingHighlight ? '5 4' : undefined}
                  className={interactive ? 'cursor-pointer transition-opacity hover:opacity-90' : undefined}
                  onClick={interactive ? () => pickShaded(idx + 1 === activeShaded ? idx : idx + 1) : undefined}
                />
                <text
                  x={x + botPieceW / 2}
                  y={166}
                  textAnchor="middle"
                  pointerEvents="none"
                  fill={filled && !isOvershootHighlight ? '#26221f' : 'var(--fg-on-canvas-muted)'}
                  fontSize="12"
                  fontWeight="700"
                >
                  {idx + 1}
                </text>
              </g>
            )
          })}
        </svg>

        {/* Accessible Controls Row */}
        <div
          data-testid="canvas-accessible-controls"
          className="mt-5 flex flex-wrap items-center justify-center gap-2.5"
        >
          {isExplore && (
            <>
              {[2, 3, 4, 5].map(k => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={safeSplit === k}
                  onClick={() => handleSplit(k)}
                  className={cn(
                    'min-h-11 rounded-control border px-4 py-2 font-mono text-sm font-semibold transition-colors',
                    safeSplit === k
                      ? 'border-signal bg-signal text-ink'
                      : 'border-node bg-node text-on-canvas hover:bg-canvas-bar',
                  )}
                >
                  ×{k} ({config.denominator * k}ths)
                </button>
              ))}
            </>
          )}

          {!isExplore && (
            <>
              <button
                type="button"
                aria-label={hi ? 'एक टुकड़ा घटाएँ' : 'Remove one shaded piece'}
                disabled={activeShaded <= 0}
                onClick={() => pickShaded(activeShaded - 1)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-node bg-node px-3.5 py-2 text-xs font-semibold text-on-canvas hover:bg-canvas-bar disabled:opacity-45"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
                {hi ? '1 घटाएँ' : '-1 piece'}
              </button>
              <span className="min-w-[72px] text-center font-mono text-sm font-bold tabular-nums text-signal">
                {activeShaded} / {equiv.targetDenominator}
              </span>
              <button
                type="button"
                aria-label={hi ? 'एक टुकड़ा जोड़ें' : 'Add one shaded piece'}
                disabled={activeShaded >= equiv.targetDenominator}
                onClick={() => pickShaded(activeShaded + 1)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-node bg-node px-3.5 py-2 text-xs font-semibold text-on-canvas hover:bg-canvas-bar disabled:opacity-45"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {hi ? '1 जोड़ें' : '+1 piece'}
              </button>
              {isBuild && (
                <button
                  type="button"
                  data-testid="fraction-check-btn"
                  onClick={handleCheckStrip}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-signal px-5 py-2 text-sm font-semibold text-ink hover:opacity-95"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {hi ? 'पट्टी जाँचें' : 'Check strip'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Bottom Trace Strip */}
      <div
        data-testid="canvas-trace"
        role="status"
        className="flex items-center gap-2 bg-canvas-bar px-4 py-3 text-sm text-on-canvas-muted"
      >
        <span className="font-mono font-bold text-signal" aria-hidden="true">&gt;</span>
        <span>{traceMessage}</span>
      </div>
    </section>
  )
}
