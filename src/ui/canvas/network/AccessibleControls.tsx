'use client'

import {
  Activity,
  ArrowLeftRight,
  Link2,
  Power,
  Send,
  Unlink2,
} from 'lucide-react'
import type {
  BilingualText,
  CanvasIntent,
  GraphScene,
  LessonMode,
  Locale,
  NodeId,
} from '../../../learning/contracts/index.ts'

export interface AccessibleControlsProps {
  scene: GraphScene
  mode: LessonMode
  locale: Locale
  nodeLabels: Record<NodeId, BilingualText>
  allowedIntents: readonly CanvasIntent['type'][]
  onIntent: (intent: CanvasIntent) => void
}

const CANONICAL_LINKS: readonly [NodeId, NodeId][] = [
  ['client', 'lb'],
  ['lb', 'A'],
  ['lb', 'B'],
]

export function AccessibleControls({
  scene,
  mode,
  locale,
  nodeLabels,
  allowedIntents,
  onIntent,
}: AccessibleControlsProps) {
  const can = (t: CanvasIntent['type']) => allowedIntents.includes(t)
  const isPresent = (id: NodeId) => scene.nodes.some(n => n.id === id && n.present)
  const hasLink = (from: NodeId, to: NodeId) => scene.edges.some(e => e.from === from && e.to === to)

  const missingCanonicalLinks = CANONICAL_LINKS.filter(
    ([from, to]) => isPresent(from) && isPresent(to) && !hasLink(from, to),
  )

  const isEditMode = mode === 'draw' || mode === 'test'
  const bPresent = isPresent('B')

  return (
    <div
      data-testid="canvas-accessible-controls"
      aria-label={locale === 'hi' ? 'कीबोर्ड और टैप नियंत्रण' : 'Keyboard and tap controls'}
      className="border-t border-white/10 bg-canvas-bar px-4 py-3 text-on-canvas"
    >
      <div className="flex flex-wrap items-center gap-2">
        {can('sendRequest') && (
          <button
            type="button"
            onClick={() => onIntent({ type: 'sendRequest', sceneRevision: scene.revision })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {locale === 'hi' ? 'रिक्वेस्ट भेजें' : 'Send request'}
          </button>
        )}

        {can('checkHealth') && (
          <button
            type="button"
            onClick={() => onIntent({ type: 'checkHealth', sceneRevision: scene.revision })}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-node bg-node px-3 py-2 text-sm font-medium text-on-canvas hover:opacity-90"
          >
            <Activity className="h-4 w-4 text-highlight" aria-hidden="true" />
            {locale === 'hi' ? 'हेल्थ चेक चलाएँ' : 'Run health check'}
          </button>
        )}

        {can('setAvailability') && (
          <button
            type="button"
            onClick={() =>
              onIntent({
                type: 'setAvailability',
                sceneRevision: scene.revision,
                target: 'A',
                online: !scene.online.A,
              })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-node bg-node px-3 py-2 text-sm font-medium text-on-canvas hover:opacity-90"
          >
            <Power className="h-4 w-4 text-offline" aria-hidden="true" />
            {scene.online.A
              ? locale === 'hi'
                ? 'Server A ऑफ़लाइन करें'
                : 'Take Server A offline'
              : locale === 'hi'
                ? 'Server A ऑनलाइन करें'
                : 'Restore Server A'}
          </button>
        )}

        {isEditMode &&
          can('connectEdge') &&
          missingCanonicalLinks.map(([from, to]) => (
            <button
              key={`connect-${from}-${to}`}
              type="button"
              onClick={() =>
                onIntent({ type: 'connectEdge', sceneRevision: scene.revision, from, to })
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-signal px-3 py-2 text-sm font-semibold text-ink hover:opacity-95"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {locale === 'hi'
                ? `${nodeLabels[from][locale]} → ${nodeLabels[to][locale]} जोड़ें`
                : `Connect ${nodeLabels[from][locale]} → ${nodeLabels[to][locale]}`}
            </button>
          ))}

        {mode === 'draw' && can('connectEdge') && bPresent && !hasLink('lb', 'B') && (
          <button
            type="button"
            onClick={() =>
              onIntent({ type: 'connectEdge', sceneRevision: scene.revision, from: 'B', to: 'lb' })
            }
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-node bg-canvas px-3 py-2 text-xs font-medium text-on-canvas-muted hover:text-on-canvas"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === 'hi' ? 'उल्टा B → LB आज़माएँ' : 'Try reversed B → LB'}
          </button>
        )}

        {isEditMode &&
          can('removeEdge') &&
          scene.edges.map(edge => (
            <button
              key={`remove-${edge.id}`}
              type="button"
              onClick={() =>
                onIntent({
                  type: 'removeEdge',
                  sceneRevision: scene.revision,
                  from: edge.from,
                  to: edge.to,
                })
              }
              className="inline-flex min-h-11 items-center gap-1 rounded-control border border-white/15 bg-canvas px-2.5 py-1.5 text-xs font-medium text-on-canvas-muted hover:border-offline hover:text-offline"
            >
              <Unlink2 className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === 'hi'
                ? `${edge.from.toUpperCase()}→${edge.to.toUpperCase()} हटाएँ`
                : `Remove ${edge.from}→${edge.to}`}
            </button>
          ))}
      </div>
    </div>
  )
}
