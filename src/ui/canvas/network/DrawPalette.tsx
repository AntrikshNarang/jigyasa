'use client'

import { GripVertical, Plus, Server } from 'lucide-react'
import type { Locale } from '../../../learning/contracts/index.ts'

export const PALETTE_DRAG_MIME = 'application/x-jigyasa-node'

export interface DrawPaletteProps {
  locale: Locale
  serverBLabel: string
  onAddServerB: () => void
}

export function DrawPalette({ locale, serverBLabel, onAddServerB }: DrawPaletteProps) {
  const heading = locale === 'hi' ? 'बैकअप सर्वर पैलेट' : 'Backup server palette'
  const helper =
    locale === 'hi'
      ? `${serverBLabel} को कैनवास पर खींचें या नीचे बटन दबाकर जोड़ें।`
      : `Drag ${serverBLabel} onto the canvas or tap Add to place it.`
  const buttonLabel = locale === 'hi' ? `${serverBLabel} जोड़ें` : `Add ${serverBLabel}`

  return (
    <div
      data-testid="draw-palette"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-canvas-bar px-4 py-3 text-on-canvas"
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-highlight">{heading}</p>
        <p className="mt-0.5 text-xs text-on-canvas-muted">{helper}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div
          draggable
          onDragStart={event => {
            event.dataTransfer.setData(PALETTE_DRAG_MIME, 'B')
            event.dataTransfer.effectAllowed = 'move'
          }}
          className="inline-flex min-h-11 cursor-grab items-center gap-2 rounded-control border border-dashed border-node bg-node px-3 py-2 text-sm font-medium text-on-canvas active:cursor-grabbing"
          title={helper}
        >
          <GripVertical className="h-4 w-4 text-on-canvas-muted" aria-hidden="true" />
          <Server className="h-4 w-4 text-signal" aria-hidden="true" />
          <span>{serverBLabel}</span>
        </div>
        <button
          type="button"
          onClick={onAddServerB}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-signal px-3.5 py-2 text-sm font-semibold text-ink hover:opacity-95"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {buttonLabel}
        </button>
      </div>
    </div>
  )
}
