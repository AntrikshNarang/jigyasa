'use client'

/**
 * Lightweight zero-asset Web Audio API sound cue helper for interactive learning feedback.
 * Defaults to muted until the user enables sound (respects browser autoplay & classroom use).
 */
export type SoundCue = 'tick' | 'connect' | 'correct' | 'close' | 'error' | 'reset' | 'complete'

let soundEnabled = false
let audioCtx: AudioContext | null = null

export function isSoundEnabled(): boolean {
  return soundEnabled
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled
}

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!audioCtx) audioCtx = new Ctor()
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
) {
  const now = ctx.currentTime + startOffsetSec
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, now)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + durationSec + 0.02)
}

export function playSoundCue(cue: SoundCue): void {
  if (!soundEnabled) return
  try {
    const ctx = getContext()
    if (!ctx) return
    switch (cue) {
      case 'tick':
        playTone(ctx, 520, 0, 0.05, 0.06, 'triangle')
        break
      case 'connect':
        playTone(ctx, 440, 0, 0.07, 0.07, 'sine')
        playTone(ctx, 660, 0.05, 0.09, 0.07, 'sine')
        break
      case 'correct':
        playTone(ctx, 523.25, 0, 0.11, 0.09, 'sine')
        playTone(ctx, 659.25, 0.08, 0.12, 0.09, 'sine')
        playTone(ctx, 783.99, 0.16, 0.18, 0.1, 'sine')
        break
      case 'close':
        playTone(ctx, 440, 0, 0.1, 0.07, 'triangle')
        playTone(ctx, 493.88, 0.09, 0.12, 0.07, 'triangle')
        break
      case 'error':
        playTone(ctx, 260, 0, 0.11, 0.08, 'triangle')
        playTone(ctx, 210, 0.09, 0.14, 0.07, 'triangle')
        break
      case 'reset':
        playTone(ctx, 392, 0, 0.07, 0.06, 'sine')
        playTone(ctx, 329.6, 0.05, 0.08, 0.05, 'sine')
        break
      case 'complete':
        playTone(ctx, 523.25, 0, 0.12, 0.09, 'sine')
        playTone(ctx, 659.25, 0.09, 0.12, 0.09, 'sine')
        playTone(ctx, 783.99, 0.18, 0.14, 0.1, 'sine')
        playTone(ctx, 1046.5, 0.28, 0.28, 0.11, 'sine')
        break
    }
  } catch {
    // Ignore audio context errors in restricted environments
  }
}
