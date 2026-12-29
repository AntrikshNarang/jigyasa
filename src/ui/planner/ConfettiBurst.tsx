'use client'

import { useEffect, useRef } from 'react'

const COLORS = ['#d97706', '#15803d', '#c2410c', '#eab308', '#0284c7', '#7c3aed']
const DURATION_MS = 2600

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  w: number
  h: number
  rot: number
  vRot: number
  color: string
}

/**
 * Lightweight, zero-dependency celebration confetti overlay.
 * Automatically disables itself under `prefers-reduced-motion: reduce` and unmounts after 2.6s.
 */
export function ConfettiBurst({
  active,
  onDone,
}: {
  active: boolean
  onDone?: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!active) return
    if (typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onDone?.()
      return
    }
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    ctx.scale(dpr, dpr)

    const particles: Particle[] = Array.from({ length: 56 }, (_, i) => {
      const fromLeft = i % 2 === 0
      const startX = fromLeft ? width * (0.18 + Math.random() * 0.25) : width * (0.57 + Math.random() * 0.25)
      const startY = Math.min(240, height * 0.28) + (Math.random() - 0.5) * 40
      return {
        x: startX,
        y: startY,
        vx: (Math.random() - 0.5) * 7.5 + (fromLeft ? 1.2 : -1.2),
        vy: -5.5 - Math.random() * 5.5,
        w: 6 + Math.random() * 5,
        h: 4 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        color: COLORS[i % COLORS.length],
      }
    })

    const started = performance.now()
    let raf = 0

    const frame = (now: number) => {
      const elapsed = now - started
      if (elapsed >= DURATION_MS) {
        ctx.clearRect(0, 0, width, height)
        onDone?.()
        return
      }
      const alpha = elapsed > DURATION_MS * 0.65
        ? Math.max(0, 1 - (elapsed - DURATION_MS * 0.65) / (DURATION_MS * 0.35))
        : 1

      ctx.clearRect(0, 0, width, height)
      ctx.save()
      ctx.globalAlpha = alpha
      for (const p of particles) {
        p.vy += 0.22
        p.vx *= 0.992
        p.x += p.vx
        p.y += p.vy
        p.rot += p.vRot
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        ctx.restore()
      }
      ctx.restore()
      raf = requestAnimationFrame(frame)
    }

    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [active, onDone])

  if (!active) return null
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="confetti-burst"
      className="pointer-events-none fixed inset-0 z-50"
    />
  )
}
