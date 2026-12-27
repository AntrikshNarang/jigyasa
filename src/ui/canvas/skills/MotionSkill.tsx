'use client'

import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import {
  computeMotion,
  MotionInputSchema,
  type MotionInput,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

function MotionSkillView({ initialInput, locale }: VisualSkillProps<MotionInput>) {
  const [speed, setSpeed] = useState(initialInput?.speed ?? 10)
  const [unit, setUnit] = useState<'m/s' | 'km/h'>(initialInput?.unit ?? 'm/s')
  const [durationSeconds, setDurationSeconds] = useState(initialInput?.durationSeconds ?? 5)
  const [progress, setProgress] = useState(1)
  const [playing, setPlaying] = useState(false)

  const motion = computeMotion({ speed, unit, durationSeconds })

  useEffect(() => {
    if (!playing) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduced) {
      setProgress(1)
      setPlaying(false)
      return
    }
    const start = performance.now()
    const totalMs = 1800
    let raf = 0
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / totalMs)
      setProgress(p)
      if (p < 1) {
        raf = requestAnimationFrame(step)
      } else {
        setPlaying(false)
      }
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  function handleUnitSwitch(nextUnit: 'm/s' | 'km/h') {
    if (nextUnit === unit) return
    const converted = nextUnit === 'km/h' ? Math.min(120, Math.round(speed * 3.6)) : Math.max(1, Math.round(speed / 3.6))
    setUnit(nextUnit)
    setSpeed(converted)
    setPlaying(false)
    setProgress(1)
    playSoundCue('tick')
  }

  const carX = 48 + 474 * progress

  return (
    <section
      data-testid="skill-motion"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi' ? 'भौतिकी · एकसमान गति' : 'Physics · Constant speed & distance'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'चाल (m/s या km/h) और समय बदलें, तय दूरी देखें'
              : 'Convert speed units and trace distance over time'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setSpeed(10)
            setUnit('m/s')
            setDurationSeconds(5)
            setPlaying(false)
            setProgress(1)
          }}
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-3 py-1.5 text-sm text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['m/s', 'km/h'] as const).map(u => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => handleUnitSwitch(u)}
                className={cn(
                  'min-h-11 rounded-control border px-3.5 py-2 font-mono text-sm font-semibold',
                  unit === u
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-page text-ink hover:bg-surface-muted',
                )}
              >
                {u}
              </button>
            ))}
          </div>

          <label className="block text-sm font-medium text-ink">
            <span className="flex justify-between">
              <span>{locale === 'hi' ? 'चाल (Speed)' : 'Speed'}</span>
              <strong className="font-mono">
                {speed} {unit}
                {unit === 'km/h' ? ` (= ${motion.speedMs} m/s)` : ''}
              </strong>
            </span>
            <input
              type="range"
              min={unit === 'km/h' ? 9 : 1}
              max={unit === 'km/h' ? 108 : 30}
              step={unit === 'km/h' ? 9 : 1}
              value={speed}
              onChange={e => {
                setSpeed(Number(e.target.value))
                setPlaying(false)
                setProgress(1)
              }}
              className="mt-1 w-full accent-accent"
            />
          </label>

          <label className="block text-sm font-medium text-ink">
            <span className="flex justify-between">
              <span>{locale === 'hi' ? 'समय (Time)' : 'Time'}</span>
              <strong className="font-mono">{durationSeconds} s</strong>
            </span>
            <input
              type="range"
              min={1}
              max={30}
              value={durationSeconds}
              onChange={e => {
                setDurationSeconds(Number(e.target.value))
                setPlaying(false)
                setProgress(1)
              }}
              className="mt-1 w-full accent-accent"
            />
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (playing) {
                  setPlaying(false)
                  playSoundCue('tick')
                } else {
                  setProgress(0)
                  setPlaying(true)
                  playSoundCue('connect')
                }
              }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              {playing ? (locale === 'hi' ? 'रोकें' : 'Pause') : locale === 'hi' ? 'यात्रा चलाएँ' : 'Play motion'}
            </button>
            <output className="font-mono text-sm font-semibold text-ink">
              {motion.speedMs} m/s × {durationSeconds} s = {motion.distanceMeters} m
            </output>
          </div>
        </div>

        <div className="flex flex-col justify-center rounded-control bg-canvas p-4 text-on-canvas">
          <svg
            viewBox="0 0 570 190"
            className="w-full"
            role="img"
            aria-label={`Uniform motion track: ${motion.speedMs} m/s for ${durationSeconds} s equals ${motion.distanceMeters} m`}
          >
            {motion.points.map((pt, idx) => {
              const x = 48 + (474 * idx) / (motion.points.length - 1)
              return (
                <g key={idx}>
                  <text x={x} y="34" textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="13">
                    {pt.timeSec}s
                  </text>
                  <line x1={x} y1="48" x2={x} y2="128" stroke="rgba(255,255,255,0.2)" strokeWidth="1.5" />
                  <circle cx={x} cy="92" r="5" fill="var(--status-healthy)" />
                  <text x={x} y="156" textAnchor="middle" fill="var(--fg-on-canvas)" fontSize="13" fontWeight="600">
                    {pt.distanceM} m
                  </text>
                </g>
              )
            })}
            <line x1="48" y1="92" x2="522" y2="92" stroke="var(--border-node)" strokeWidth="4" />
            <line x1="48" y1="92" x2={carX} y2="92" stroke="var(--signal)" strokeWidth="5" />
            <g transform={`translate(${carX - 22}, 62)`}>
              <rect x="0" y="6" width="44" height="18" rx="6" fill="var(--signal)" />
              <rect x="10" y="0" width="22" height="10" rx="4" fill="var(--accent-highlight)" />
              <circle cx="11" cy="24" r="5" fill="var(--fg-primary)" stroke="var(--fg-on-canvas)" strokeWidth="2" />
              <circle cx="33" cy="24" r="5" fill="var(--fg-primary)" stroke="var(--fg-on-canvas)" strokeWidth="2" />
            </g>
          </svg>
        </div>
      </div>
    </section>
  )
}

export const motionVisualSkill: VisualSkillDefinition<MotionInput> = {
  id: 'motion',
  version: 1,
  subject: 'physics',
  title: { en: 'Speed & distance', hi: 'चाल और दूरी' },
  summary: {
    en: 'Toggle km/h and m/s, animate constant speed, and verify distance = speed × time.',
    hi: 'km/h और m/s बदलें, एकसमान गति देखें और दूरी = चाल × समय जाँचें।',
  },
  inputSchema: MotionInputSchema,
  defaultInput: { speed: 10, unit: 'm/s', durationSeconds: 5 },
  Component: MotionSkillView,
  accessibleSummary: (input, locale) => {
    const m = computeMotion(input)
    return locale === 'hi'
      ? `${m.speedMs} m/s पर ${m.durationSeconds} सेकंड = ${m.distanceMeters} मीटर`
      : `${m.speedMs} m/s for ${m.durationSeconds} seconds = ${m.distanceMeters} meters`
  },
}
