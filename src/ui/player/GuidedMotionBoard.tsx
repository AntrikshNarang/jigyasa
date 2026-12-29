'use client'

import { useEffect, useState } from 'react'
import { Flag, Pause, Play, RotateCcw } from 'lucide-react'
import type { Locale } from '../../learning/contracts/common'
import { gradeMotionTarget, type MotionStepConfig } from '../../learning/guided-skills'
import { computeMotion } from '../../learning/skills/calculators'
import { playSoundCue } from '../canvas/sound'
import { cn } from '../cn'

const TRACK_MAX_METERS = 120

export function GuidedMotionBoard({
  config,
  locale,
  revealed,
  onInteracted,
  onBuildPassed,
}: {
  config: MotionStepConfig
  locale: Locale
  revealed: boolean
  onInteracted: () => void
  onBuildPassed: () => void
}) {
  const [speed, setSpeed] = useState(config.initialSpeed)
  const [unit, setUnit] = useState<'m/s' | 'km/h'>(config.initialUnit)
  const [durationSeconds, setDurationSeconds] = useState(config.initialDurationSeconds)
  const [progress, setProgress] = useState(config.interaction === 'predict_distance' ? 0 : 1)
  const [playing, setPlaying] = useState(false)
  const [checkedTarget, setCheckedTarget] = useState(false)
  const [showConvertHint, setShowConvertHint] = useState(false)
  const hi = locale === 'hi'

  useEffect(() => {
    setSpeed(config.initialSpeed)
    setUnit(config.initialUnit)
    setDurationSeconds(config.initialDurationSeconds)
    setProgress(config.interaction === 'predict_distance' ? 0 : 1)
    setPlaying(false)
    setCheckedTarget(false)
    setShowConvertHint(false)
  }, [config])

  // Auto-run verification animation once learner submits prediction on Step 1 or Step 3
  useEffect(() => {
    if (!revealed || !config.verifyRun) return
    setSpeed(config.verifyRun.speed)
    setUnit(config.verifyRun.unit)
    setDurationSeconds(config.verifyRun.durationSeconds)
    setProgress(0)
    setPlaying(true)
  }, [revealed, config.verifyRun])

  useEffect(() => {
    if (!playing) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setProgress(1)
      setPlaying(false)
      return
    }
    const started = performance.now()
    const totalMs = 1500
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / totalMs)
      setProgress(p)
      if (p < 1) raf = requestAnimationFrame(tick)
      else setPlaying(false)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  const motion = computeMotion({ speed, unit, durationSeconds })
  const isBuild = config.interaction === 'hit_target'
  const isPredict = config.interaction === 'predict_distance'
  const hideResultDistance = isPredict && !revealed
  const targetMeters = config.targetDistanceMeters ?? null
  const targetEval =
    isBuild && targetMeters !== null
      ? gradeMotionTarget(speed, unit, durationSeconds, targetMeters)
      : null

  const trackX0 = 44
  const trackW = 472
  const toX = (meters: number) => trackX0 + (Math.min(TRACK_MAX_METERS, Math.max(0, meters)) / TRACK_MAX_METERS) * trackW
  const displayedMeters = hideResultDistance ? 0 : motion.distanceMeters * progress
  const carX = toX(displayedMeters)
  const targetX = targetMeters !== null ? toX(targetMeters) : null

  function handleLaunch() {
    onInteracted()
    setProgress(0)
    setPlaying(true)
    if (isBuild && targetEval) {
      setCheckedTarget(true)
      if (targetEval.passed) {
        playSoundCue('correct')
        onBuildPassed()
      } else {
        playSoundCue('error')
      }
    } else {
      playSoundCue('tick')
    }
  }

  function handleReset() {
    setSpeed(config.initialSpeed)
    setUnit(config.initialUnit)
    setDurationSeconds(config.initialDurationSeconds)
    setProgress(isPredict ? 0 : 1)
    setPlaying(false)
    setCheckedTarget(false)
    setShowConvertHint(false)
    playSoundCue('reset')
  }

  const traceMessage = hideResultDistance
    ? hi
      ? `ट्रेन की चाल: ${speed} km/h · समय: ${durationSeconds} s — अपना अनुमान सबमिट करें, फिर लाइव दौड़ देखें।`
      : `Train speed: ${speed} km/h · Time: ${durationSeconds} s — lock in your prediction to launch the live verification run.`
    : isBuild && checkedTarget && targetEval
      ? targetEval.passed
        ? hi
          ? `बिल्कुल सटीक! ${speed} km/h (= ${targetEval.speedMs} m/s) × ${durationSeconds} s = ${targetEval.distanceMeters} m — झंडे पर सटीक रुका!`
          : `Exact hit! ${speed} km/h (= ${targetEval.speedMs} m/s) × ${durationSeconds} s = ${targetEval.distanceMeters} m.`
        : targetEval.deltaMeters < 0
          ? hi
            ? `${targetEval.distanceMeters} m पर रुकी — 60 m झंडे से ${Math.abs(targetEval.deltaMeters)} m पहले।`
            : `Stopped at ${targetEval.distanceMeters} m — ${Math.abs(targetEval.deltaMeters)} m short of the 60 m flag.`
          : hi
            ? `${targetEval.distanceMeters} m तक गई — 60 m झंडे से ${targetEval.deltaMeters} m आगे निकल गई।`
            : `Overshot to ${targetEval.distanceMeters} m — ${targetEval.deltaMeters} m past the 60 m flag.`
      : hi
        ? `${motion.speedMs} m/s × ${durationSeconds} s = ${motion.distanceMeters} मीटर`
        : `${unit === 'km/h' ? `${speed} km/h (= ${motion.speedMs} m/s)` : `${motion.speedMs} m/s`} × ${durationSeconds} s = ${motion.distanceMeters} m`

  return (
    <section
      data-testid="guided-motion-board"
      className="flex flex-col overflow-hidden rounded-card border border-border bg-canvas text-on-canvas"
    >
      {/* Top Dark Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 pr-14">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {hi ? 'भौतिकी · गति और दूरी ट्रैक' : 'Physics · Speed & distance track'}
          </span>
          <span className="whitespace-nowrap rounded-full bg-node px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-on-canvas">
            {speed} {unit} · {durationSeconds} s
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

      {/* Interactive Road Track SVG + Sliders */}
      <div className="flex flex-1 flex-col justify-center px-4 py-5 sm:px-6">
        <svg
          viewBox="0 0 560 170"
          role="img"
          aria-label={hi ? 'दूरी और समय का लाइव ट्रैक' : 'Interactive constant-speed motion track'}
          className="mx-auto w-full max-w-[560px]"
        >
          {/* Distance baseline */}
          <line x1={trackX0} y1={118} x2={trackX0 + trackW} y2={118} stroke="var(--border-node)" strokeWidth="2.5" />

          {/* Graduated meter ticks */}
          {[0, 20, 40, 60, 80, 100, 120].map(m => {
            const x = toX(m)
            return (
              <g key={m}>
                <line x1={x} y1={112} x2={x} y2={125} stroke="var(--border-node)" strokeWidth="1.5" />
                <text x={x} y={145} textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="11" fontFamily="var(--font-mono)">
                  {m}m
                </text>
              </g>
            )
          })}

          {/* Target Flag on Step 2 (60 m) */}
          {targetX !== null && (
            <g>
              <line
                x1={targetX}
                y1={36}
                x2={targetX}
                y2={118}
                stroke={checkedTarget && targetEval?.passed ? 'var(--dark-status-healthy)' : 'var(--signal)'}
                strokeWidth="2"
                strokeDasharray="4 4"
              />
              <rect
                x={targetX - 24}
                y={18}
                width={48}
                height={22}
                rx={6}
                fill={checkedTarget && targetEval?.passed ? 'var(--dark-status-healthy)' : 'var(--signal)'}
              />
              <text
                x={targetX}
                y={33}
                textAnchor="middle"
                fill="#26221f"
                fontSize="11"
                fontWeight="700"
                fontFamily="var(--font-mono)"
              >
                {targetMeters}m
              </text>
            </g>
          )}

          {/* Per-second equal-interval trail dots */}
          {!hideResultDistance &&
            Array.from({ length: Math.min(10, durationSeconds) }, (_, i) => {
              const sec = i + 1
              const distAtSec = motion.speedMs * sec
              if (distAtSec > displayedMeters + 0.01) return null
              const dotX = toX(distAtSec)
              return (
                <g key={sec}>
                  <circle cx={dotX} cy={118} r={4.5} fill="var(--signal)" />
                  <text
                    x={dotX}
                    y={104}
                    textAnchor="middle"
                    fill="var(--accent-highlight)"
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {sec}s
                  </text>
                </g>
              )
            })}

          {/* Live Vehicle Glyph */}
          <g transform={`translate(${carX - 22}, 66)`}>
            <rect
              x={0}
              y={12}
              width={44}
              height={18}
              rx={6}
              fill={
                checkedTarget && targetEval
                  ? targetEval.passed
                    ? 'var(--dark-status-healthy)'
                    : 'var(--dark-status-offline)'
                  : 'var(--signal)'
              }
            />
            <rect x={8} y={3} width={24} height={11} rx={4} fill="var(--fg-on-canvas)" fillOpacity="0.9" />
            <circle cx={11} cy={31} r={5} fill="#26221f" stroke="var(--fg-on-canvas-muted)" strokeWidth="2" />
            <circle cx={33} cy={31} r={5} fill="#26221f" stroke="var(--fg-on-canvas-muted)" strokeWidth="2" />
          </g>
        </svg>

        {/* Controls */}
        <div
          data-testid="canvas-accessible-controls"
          className="mt-4 space-y-3 rounded-control border border-node/60 bg-canvas-bar/70 p-4"
        >
          {!isPredict ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-on-canvas-muted">
                <span className="flex items-center justify-between">
                  <span>{hi ? 'चाल (Speed)' : 'Speed'}</span>
                  <strong className="font-mono text-sm text-signal">
                    {speed} {unit}
                    {unit === 'km/h' ? ` (= ${motion.speedMs} m/s)` : ''}
                  </strong>
                </span>
                <input
                  type="range"
                  aria-label={hi ? 'चाल' : 'Speed'}
                  min={unit === 'km/h' ? 18 : 2}
                  max={unit === 'km/h' ? 90 : 20}
                  step={unit === 'km/h' ? 9 : 1}
                  value={speed}
                  onChange={e => {
                    setSpeed(Number(e.target.value))
                    setCheckedTarget(false)
                    setProgress(1)
                    setPlaying(false)
                    onInteracted()
                  }}
                  className="mt-1.5 w-full accent-signal"
                />
              </label>

              <label className="block text-xs font-semibold text-on-canvas-muted">
                <span className="flex items-center justify-between">
                  <span>{hi ? 'समय (Time)' : 'Time'}</span>
                  <strong className="font-mono text-sm text-signal">{durationSeconds} s</strong>
                </span>
                <input
                  type="range"
                  aria-label={hi ? 'समय' : 'Time'}
                  min={1}
                  max={isBuild ? 8 : 6}
                  step={1}
                  value={durationSeconds}
                  onChange={e => {
                    setDurationSeconds(Number(e.target.value))
                    setCheckedTarget(false)
                    setProgress(1)
                    setPlaying(false)
                    onInteracted()
                  }}
                  className="mt-1.5 w-full accent-signal"
                />
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-canvas-muted">
              <p className="font-mono text-sm font-semibold text-on-canvas">
                {hi ? 'ट्रेन की चाल: 72 km/h · समय: 5 s' : 'Train speed: 72 km/h · Time: 5 s'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowConvertHint(v => !v)
                  onInteracted()
                }}
                className="min-h-11 rounded-control border border-node bg-node px-3 py-1.5 text-xs font-semibold text-on-canvas hover:bg-canvas"
              >
                {showConvertHint
                  ? hi ? 'रूपांतरण सूत्र छिपाएँ' : 'Hide conversion formula'
                  : hi ? 'km/h → m/s नियम देखें' : 'Inspect km/h → m/s rule'}
              </button>
              {showConvertHint && (
                <p className="w-full rounded-control bg-canvas px-3 py-2 font-mono text-xs text-highlight">
                  {hi
                    ? 'नियम: m/s = (km/h) ÷ 3.6  →  दूरी = चाल (m/s) × समय (s)'
                    : 'Rule: m/s = (km/h) ÷ 3.6  →  distance = speed (m/s) × time (s)'}
                </p>
              )}
            </div>
          )}

          {!isPredict && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                data-testid={isBuild ? 'motion-test-run-btn' : 'motion-run-btn'}
                onClick={handleLaunch}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-control px-5 py-2 text-sm font-semibold transition-colors',
                  'bg-signal text-ink hover:opacity-95',
                )}
              >
                {playing ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : isBuild ? (
                  <Flag className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                {isBuild
                  ? hi ? 'परीक्षण चलाएँ (60 m जाँचें)' : 'Launch test run (check 60 m)'
                  : hi ? 'कार चलाएँ' : 'Run car'}
              </button>
              <span className="font-mono text-xs text-on-canvas-muted">
                {unit === 'km/h'
                  ? `v = ${speed} ÷ 3.6 = ${motion.speedMs} m/s`
                  : `d = ${motion.speedMs} × ${durationSeconds} = ${motion.distanceMeters} m`}
              </span>
            </div>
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
