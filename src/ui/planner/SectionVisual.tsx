'use client'

import '@xyflow/react/dist/style.css'
import 'katex/dist/katex.min.css'
import '../canvas/network/canvas.css'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type NodeChange,
} from '@xyflow/react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Hand,
  Move,
  RotateCcw,
  Wrench,
} from 'lucide-react'
import type { Locale } from '../../learning/contracts/common'
import type { ExpandedSection } from '../../learning/contracts/course'
import { normalizeKatex } from '../../learning/latex'
import { APP_ROUTES } from '../../learning/contracts/registry'
import {
  computeAutoFlowPositions,
  type EquationStep,
  type InteractiveFlow,
} from '../../learning/skills/runtime-schema'
import { visualSkillRegistry } from '../canvas/registry'
import { VisualSkillRenderer } from '../canvas/SkillRenderer'
import { GENERIC_FLOW_NODE_TYPES, type GenericFlowNodeType } from '../canvas/sandbox/GenericFlowNode'

export const SANDBOX_HANDOFF_KEY = 'jigyasa.sandbox.handoff.v1'

function EquationStepLatex({ latex }: { latex: string }) {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    async function render() {
      try {
        const katexMod = await import('katex')
        await import('katex/contrib/mhchem')
        if (cancelled) return
        const normalized = normalizeKatex(latex)
        const expr = normalized.includes('\\ce{')
          ? normalized
          : normalized.includes('->')
            ? `\\ce{${normalized}}`
            : normalized
        setHtml(
          katexMod.default.renderToString(expr, {
            trust: false,
            throwOnError: false,
            displayMode: true,
          }),
        )
      } catch {
        if (!cancelled) setHtml(null)
      }
    }
    void render()
    return () => {
      cancelled = true
    }
  }, [latex])

  return html ? (
    <span dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <code className="font-mono text-sm">{latex}</code>
  )
}

function DraggableFlowCanvas({
  nodes,
  edges,
  onNodesChange,
  resetSignal,
  touchUnlocked,
}: {
  nodes: GenericFlowNodeType[]
  edges: Edge[]
  onNodesChange: (changes: NodeChange<GenericFlowNodeType>[]) => void
  resetSignal: number
  touchUnlocked: boolean
}) {
  const { fitView } = useReactFlow()
  useEffect(() => {
    if (resetSignal > 0) {
      const id = setTimeout(() => void fitView({ padding: 0.25, duration: 200 }), 30)
      return () => clearTimeout(id)
    }
  }, [resetSignal, fitView])

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={GENERIC_FLOW_NODE_TYPES}
      onNodesChange={onNodesChange}
      fitView
      fitViewOptions={{ padding: 0.25 }}
      minZoom={0.2}
      maxZoom={1.5}
      zoomOnScroll={false}
      panOnDrag={touchUnlocked}
      nodesDraggable={touchUnlocked}
      nodesConnectable={false}
    >
      <Background color="#514743" gap={22} size={1} />
      <Controls showInteractive={false} position="top-right" orientation="horizontal" />
    </ReactFlow>
  )
}

function GeneratedFlowVisual({
  flow,
  title,
  locale,
  highlightedNodeIds = [],
  isModifiedByMentor = false,
  onResetFlow,
}: {
  flow: InteractiveFlow
  title: string
  locale: Locale
  highlightedNodeIds?: readonly string[]
  isModifiedByMentor?: boolean
  onResetFlow?: () => void
}) {
  const router = useRouter()
  const [stepIdx, setStepIdx] = useState(0)
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const [mobileTouchUnlocked, setMobileTouchUnlocked] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => setIsMobileViewport(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  const touchUnlocked = !isMobileViewport || mobileTouchUnlocked
  const clampedIdx = Math.min(stepIdx, Math.max(0, flow.steps.length - 1))
  const activeStep = flow.steps[clampedIdx]
  const activeNodeId = activeStep?.activeNodeId
  const defaultPositions = useMemo(() => computeAutoFlowPositions(flow, 'horizontal'), [flow])
  const [customPositions, setCustomPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [resetSignal, setResetSignal] = useState(0)
  const hasMoved = Object.keys(customPositions).length > 0 || isModifiedByMentor

  useEffect(() => {
    setCustomPositions({})
    setStepIdx(0)
    setResetSignal(s => s + 1)
  }, [flow])

  const stepNumberByNode = useMemo(() => {
    const map = new Map<string, number>()
    flow.steps.forEach((s, idx) => {
      if (!map.has(s.activeNodeId)) map.set(s.activeNodeId, idx + 1)
    })
    return map
  }, [flow.steps])

  const highlightSet = useMemo(() => new Set(highlightedNodeIds), [highlightedNodeIds])

  const handleNodesChange = useCallback((changes: NodeChange<GenericFlowNodeType>[]) => {
    let moved = false
    const updates: Record<string, { x: number; y: number }> = {}
    for (const ch of changes) {
      if (ch.type === 'position' && ch.position) {
        updates[ch.id] = ch.position
        moved = true
      }
    }
    if (moved) {
      setCustomPositions(prev => ({ ...prev, ...updates }))
    }
  }, [])

  const nodes: GenericFlowNodeType[] = useMemo(
    () =>
      flow.nodes.map(n => ({
        id: n.id,
        type: 'genericFlowNode',
        position: customPositions[n.id] ?? defaultPositions[n.id] ?? { x: 40, y: 100 },
        draggable: touchUnlocked,
        data: {
          kind: n.kind,
          label: n.label,
          detail: n.detail,
          active: n.id === activeNodeId,
          highlighted: highlightSet.has(n.id),
          stepNumber: stepNumberByNode.get(n.id),
        },
      })),
    [flow.nodes, customPositions, defaultPositions, touchUnlocked, activeNodeId, highlightSet, stepNumberByNode],
  )

  const edges: Edge[] = useMemo(
    () =>
      flow.edges.map((e, i) => {
        const isHot =
          e.from === activeNodeId ||
          e.to === activeNodeId ||
          highlightSet.has(e.from) ||
          highlightSet.has(e.to)
        const stroke = isHot ? 'var(--signal)' : 'var(--border-node)'
        return {
          id: `planner-flow-e-${i}`,
          source: e.from,
          target: e.to,
          label: e.label || undefined,
          animated: e.animated || isHot,
          type: 'smoothstep',
          style: { stroke, strokeWidth: isHot ? 3 : 2 },
          labelStyle: { fill: 'var(--fg-on-canvas)', fontSize: 11, fontWeight: 600 },
          labelBgStyle: { fill: 'var(--bg-canvas-bar)', fillOpacity: 0.92 },
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        }
      }),
    [flow.edges, activeNodeId, highlightSet],
  )

  function resetLayout() {
    setCustomPositions({})
    onResetFlow?.()
    setResetSignal(s => s + 1)
  }

  function openInSandbox() {
    try {
      sessionStorage.setItem(SANDBOX_HANDOFF_KEY, JSON.stringify({ title, flow }))
    } catch {
      // Fall back to empty sandbox if storage is blocked
    }
    router.push(`${APP_ROUTES.lab}?tab=sandbox`)
  }

  return (
    <div data-testid="planner-generated-flow" className="space-y-3">
      <div className="jigyasa-rf relative h-[300px] w-full overflow-hidden rounded-control border border-node bg-canvas sm:h-[340px]">
        <ReactFlowProvider>
          <DraggableFlowCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={handleNodesChange}
            resetSignal={resetSignal}
            touchUnlocked={touchUnlocked}
          />
        </ReactFlowProvider>

        {/* Scroll-safe toggle on narrow phones so vertical page scrolling isn't hijacked */}
        {isMobileViewport ? (
          <button
            type="button"
            aria-pressed={mobileTouchUnlocked}
            onClick={() => setMobileTouchUnlocked(v => !v)}
            className="absolute bottom-2 left-2.5 inline-flex min-h-10 items-center gap-1.5 rounded-control border border-node bg-canvas-bar/95 px-3 py-1 text-xs font-semibold text-on-canvas"
          >
            <Hand size={13} aria-hidden="true" />
            {mobileTouchUnlocked
              ? locale === 'hi'
                ? 'हो गया (स्क्रॉल लॉक)'
                : 'Done moving'
              : locale === 'hi'
                ? 'खींचने के लिए टैप करें'
                : 'Tap to drag / pan'}
          </button>
        ) : (
          <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-1.5 rounded bg-canvas-bar/90 px-2 py-1 text-[11px] text-on-canvas-muted">
            <Move size={12} aria-hidden="true" />
            <span>
              {locale === 'hi'
                ? 'बॉक्स खींचकर व्यवस्थित करें (केवल इस सत्र के लिए)'
                : 'Drag nodes to rearrange (session only)'}
            </span>
          </div>
        )}
      </div>

      {activeStep && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-page px-3.5 py-2.5">
          <p className="min-w-0 flex-1 text-sm text-ink">
            <strong className="mr-1.5 font-semibold">
              {locale === 'hi'
                ? `चरण ${clampedIdx + 1}/${flow.steps.length}:`
                : `Step ${clampedIdx + 1}/${flow.steps.length}:`}
            </strong>
            {activeStep.caption.replace(/^step\s*\d+\s*[:.\-–]\s*/i, '')}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={clampedIdx <= 0}
              onClick={() => setStepIdx(i => Math.max(0, i - 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-control border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-40"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              {locale === 'hi' ? 'पीछे' : 'Prev'}
            </button>
            <button
              type="button"
              disabled={clampedIdx >= flow.steps.length - 1}
              onClick={() => setStepIdx(i => Math.min(flow.steps.length - 1, i + 1))}
              className="inline-flex min-h-10 items-center gap-1 rounded-control border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-40"
            >
              {locale === 'hi' ? 'आगे' : 'Next'}
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={!hasMoved}
          data-testid="planner-reset-layout-btn"
          onClick={resetLayout}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-page px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-45"
        >
          <RotateCcw size={14} aria-hidden="true" />
          {isModifiedByMentor
            ? locale === 'hi'
              ? 'मूल आरेख रीसेट करें'
              : 'Reset diagram'
            : locale === 'hi'
              ? 'लेआउट रीसेट करें'
              : 'Reset layout'}
        </button>
        <button
          type="button"
          data-testid="planner-open-sandbox-btn"
          onClick={openInSandbox}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-accent hover:bg-surface-selected"
        >
          <Wrench size={14} aria-hidden="true" />
          {locale === 'hi' ? 'पूर्ण सैंडबॉक्स में खोलें' : 'Full Sandbox'}
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function GeneratedEquationStepper({
  steps,
  locale,
}: {
  steps: readonly EquationStep[]
  locale: Locale
}) {
  const [stepIdx, setStepIdx] = useState(0)
  const clamped = Math.min(stepIdx, Math.max(0, steps.length - 1))
  const current = steps[clamped]
  if (!current) return null

  return (
    <div data-testid="planner-equation-steps" className="space-y-3 rounded-control border border-border bg-page p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-muted">
          {locale === 'hi'
            ? `चरण ${clamped + 1} / ${steps.length}`
            : `Step ${clamped + 1} of ${steps.length}`}{' '}
          · {current.operationLabel}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={clamped <= 0}
            onClick={() => setStepIdx(i => Math.max(0, i - 1))}
            className="inline-flex min-h-10 items-center gap-1 rounded-control border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-40"
          >
            <ChevronLeft size={14} aria-hidden="true" />
            {locale === 'hi' ? 'पीछे' : 'Prev'}
          </button>
          <button
            type="button"
            disabled={clamped >= steps.length - 1}
            onClick={() => setStepIdx(i => Math.min(steps.length - 1, i + 1))}
            className="inline-flex min-h-10 items-center gap-1 rounded-control border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-40"
          >
            {locale === 'hi' ? 'आगे' : 'Next'}
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-control border border-border bg-surface px-4 py-3 text-center text-ink">
        <EquationStepLatex latex={current.expressionLatex} />
      </div>
      <p className="text-sm leading-relaxed text-ink-muted">{current.explanation}</p>
    </div>
  )
}

/**
 * Renders whichever interactive visual modality a Course Planner section carries:
 * 1) Verified specialist interactive widget (`section.visual`),
 * 2) Dynamically generated interactive flow diagram (`liveFlowOverride ?? section.flow`) with
 *    session-only dragging, Reset layout, and live in-place Flow Mentor highlights/edits,
 * 3) Dynamically generated KaTeX equation stepper (`section.equationSteps`).
 */
export default function SectionVisual({
  section,
  locale,
  liveFlowOverride,
  highlightedNodeIds,
  isModifiedByMentor,
  onResetFlow,
}: {
  section: ExpandedSection
  locale: Locale
  liveFlowOverride?: InteractiveFlow | null
  highlightedNodeIds?: readonly string[]
  isModifiedByMentor?: boolean
  onResetFlow?: () => void
}) {
  if (section.visual) {
    const skill = visualSkillRegistry.get(section.visual.skillId)
    const input = skill?.inputSchema.safeParse({
      ...(skill.defaultInput as object),
      ...section.visual.input,
    })
    if (skill && input?.success) {
      return (
        <VisualSkillRenderer
          skillId={skill.id}
          locale={locale}
          initialInput={input.data as Record<string, unknown>}
        />
      )
    }
  }

  const activeFlow = liveFlowOverride ?? section.flow
  if (activeFlow) {
    return (
      <GeneratedFlowVisual
        flow={activeFlow}
        title={section.title}
        locale={locale}
        highlightedNodeIds={highlightedNodeIds}
        isModifiedByMentor={isModifiedByMentor}
        onResetFlow={onResetFlow}
      />
    )
  }

  if (section.equationSteps && section.equationSteps.length >= 2) {
    return <GeneratedEquationStepper steps={section.equationSteps} locale={locale} />
  }

  return null
}
