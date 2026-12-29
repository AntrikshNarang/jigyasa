'use client'

import '@xyflow/react/dist/style.css'
import 'katex/dist/katex.min.css'
import '../canvas/network/canvas.css'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  applyNodeChanges,
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Edge,
  type NodeChange,
} from '@xyflow/react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Hand,
  Maximize2,
  Minimize2,
  Move,
  Navigation,
  RotateCcw,
  Scan,
  Wrench,
  X,
} from 'lucide-react'
import type { Locale } from '../../learning/contracts/common'
import type { ExpandedSection } from '../../learning/contracts/course'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { normalizeKatex } from '../../learning/latex'
import {
  computeAutoFlowPositions,
  getStepFocusNodeIds,
  type EquationStep,
  type InteractiveFlow,
} from '../../learning/skills/runtime-schema'
import { cn } from '../cn'
import { visualSkillRegistry } from '../canvas/registry'
import { VisualSkillRenderer } from '../canvas/SkillRenderer'
import { GENERIC_FLOW_NODE_TYPES, type GenericFlowNodeType } from '../canvas/sandbox/GenericFlowNode'

export const SANDBOX_HANDOFF_KEY = 'jigyasa.sandbox.handoff.v1'

interface CameraCommand {
  type: 'fitAll' | 'focusStep'
  seq: number
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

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
  touchUnlocked,
  flowKey,
  focusNodeIds,
  totalNodeCount,
  followStep,
  cameraCommand,
  runIntroAnimation,
}: {
  nodes: GenericFlowNodeType[]
  edges: Edge[]
  onNodesChange: (changes: NodeChange<GenericFlowNodeType>[]) => void
  touchUnlocked: boolean
  flowKey: number
  focusNodeIds: readonly string[]
  totalNodeCount: number
  followStep: boolean
  cameraCommand: CameraCommand
  runIntroAnimation: boolean
}) {
  const { fitView } = useReactFlow()
  const nodesInitialized = useNodesInitialized()
  const introDoneForKey = useRef<number>(-1)
  const lastFocusKeyRef = useRef<string>('')
  const lastCommandSeqRef = useRef<number>(cameraCommand.seq)
  const focusKey = focusNodeIds.join(',')

  // 1. Opening choreography: frame the entire graph first so the learner grasps the full system,
  //    then smoothly zoom in to the first 3 focus nodes (when graph has >3 nodes and Follow is on).
  useEffect(() => {
    if (!nodesInitialized) return
    if (introDoneForKey.current === flowKey) return
    introDoneForKey.current = flowKey
    lastFocusKeyRef.current = focusKey

    const reduced = prefersReducedMotion()
    void fitView({ padding: 0.14, maxZoom: 1.05, duration: 0 })

    if (!followStep || totalNodeCount <= 3 || focusNodeIds.length === 0) {
      return
    }

    const delayMs = runIntroAnimation && !reduced ? 650 : 60
    const animMs = reduced ? 0 : 620
    const timer = window.setTimeout(() => {
      void fitView({
        nodes: focusNodeIds.map(id => ({ id })),
        padding: 0.22,
        minZoom: 0.55,
        maxZoom: 1.08,
        duration: animMs,
      })
    }, delayMs)

    return () => window.clearTimeout(timer)
  }, [nodesInitialized, flowKey, focusKey, focusNodeIds, totalNodeCount, followStep, runIntroAnimation, fitView])

  // 2. Step navigation panning: smoothly pan/zoom to the active step's 3-node neighborhood.
  useEffect(() => {
    if (!nodesInitialized) return
    if (introDoneForKey.current !== flowKey) return
    if (lastFocusKeyRef.current === focusKey) return
    lastFocusKeyRef.current = focusKey
    if (!followStep || focusNodeIds.length === 0) return

    const reduced = prefersReducedMotion()
    void fitView({
      nodes: focusNodeIds.map(id => ({ id })),
      padding: 0.22,
      minZoom: 0.55,
      maxZoom: 1.08,
      duration: reduced ? 0 : 420,
    })
  }, [nodesInitialized, flowKey, focusKey, focusNodeIds, followStep, fitView])

  // 3. Explicit user camera button commands ("Fit all" or "Focus step").
  useEffect(() => {
    if (!nodesInitialized) return
    if (cameraCommand.seq === lastCommandSeqRef.current) return
    lastCommandSeqRef.current = cameraCommand.seq

    const reduced = prefersReducedMotion()
    const duration = reduced ? 0 : 380
    if (cameraCommand.type === 'fitAll') {
      void fitView({ padding: 0.14, maxZoom: 1.05, duration })
    } else if (focusNodeIds.length > 0) {
      void fitView({
        nodes: focusNodeIds.map(id => ({ id })),
        padding: 0.22,
        minZoom: 0.55,
        maxZoom: 1.08,
        duration,
      })
    }
  }, [nodesInitialized, cameraCommand, focusNodeIds, fitView])

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={GENERIC_FLOW_NODE_TYPES}
      onNodesChange={onNodesChange}
      fitView
      fitViewOptions={{ padding: 0.14, maxZoom: 1.05 }}
      minZoom={0.25}
      maxZoom={1.6}
      zoomOnScroll={false}
      panOnDrag={touchUnlocked}
      nodesDraggable={touchUnlocked}
      nodesConnectable={false}
    >
      <Background color="#514743" gap={22} size={1} />
      <Controls showInteractive={false} position="bottom-right" orientation="horizontal" />
    </ReactFlow>
  )
}

function buildInitialRfNodes(
  flow: InteractiveFlow,
  defaultPositions: Record<string, { x: number; y: number }>,
  opts: {
    touchUnlocked: boolean
    activeNodeId?: string
    highlightSet: ReadonlySet<string>
    stepNumberByNode: ReadonlyMap<string, number>
  },
): GenericFlowNodeType[] {
  return flow.nodes.map(n => ({
    id: n.id,
    type: 'genericFlowNode',
    position: defaultPositions[n.id] ?? { x: 40, y: 100 },
    draggable: opts.touchUnlocked,
    data: {
      kind: n.kind,
      label: n.label,
      detail: n.detail,
      active: n.id === opts.activeNodeId,
      highlighted: opts.highlightSet.has(n.id),
      stepNumber: opts.stepNumberByNode.get(n.id),
    },
  }))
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
  const hi = locale === 'hi'
  const [stepIdx, setStepIdx] = useState(0)
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const [mobileTouchUnlocked, setMobileTouchUnlocked] = useState(false)
  const [followStep, setFollowStep] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [hasMovedPositions, setHasMovedPositions] = useState(false)
  const [flowKey, setFlowKey] = useState(0)
  const [cameraCommand, setCameraCommand] = useState<CameraCommand>({ type: 'focusStep', seq: 0 })
  const playedIntroForKeyRef = useRef<number>(-1)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => setIsMobileViewport(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Lock body scroll & close cleanly on Escape while fullscreen lightbox is open
  useEffect(() => {
    if (!isFullscreen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isFullscreen])

  const inlineTouchUnlocked = !isMobileViewport || mobileTouchUnlocked
  const effectiveTouchUnlocked = isFullscreen ? true : inlineTouchUnlocked
  const clampedIdx = Math.min(stepIdx, Math.max(0, flow.steps.length - 1))
  const activeStep = flow.steps[clampedIdx]
  const activeNodeId = activeStep?.activeNodeId
  const defaultPositions = useMemo(() => computeAutoFlowPositions(flow, 'horizontal'), [flow])

  const stepNumberByNode = useMemo(() => {
    const map = new Map<string, number>()
    flow.steps.forEach((s, idx) => {
      if (!map.has(s.activeNodeId)) map.set(s.activeNodeId, idx + 1)
    })
    return map
  }, [flow.steps])

  const highlightSet = useMemo(() => new Set(highlightedNodeIds), [highlightedNodeIds])

  const focusNodeIds = useMemo(
    () => getStepFocusNodeIds(flow, activeNodeId, 3),
    [flow, activeNodeId],
  )

  // Official React Flow controlled node state via `applyNodeChanges` so node `measured`
  // dimensions stay initialized (fixes React Flow error#015 during drag).
  const [rfNodes, setRfNodes] = useState<GenericFlowNodeType[]>(() =>
    buildInitialRfNodes(flow, defaultPositions, {
      touchUnlocked: effectiveTouchUnlocked,
      activeNodeId,
      highlightSet,
      stepNumberByNode,
    }),
  )

  // Rebuild nodes & run intro animation whenever the underlying `flow` changes
  const prevFlowRef = useRef<InteractiveFlow>(flow)
  useEffect(() => {
    if (prevFlowRef.current === flow) return
    prevFlowRef.current = flow
    setHasMovedPositions(false)
    setStepIdx(0)
    setFollowStep(true)
    setFlowKey(k => k + 1)
    setRfNodes(
      buildInitialRfNodes(flow, defaultPositions, {
        touchUnlocked: effectiveTouchUnlocked,
        activeNodeId: flow.steps[0]?.activeNodeId,
        highlightSet,
        stepNumberByNode,
      }),
    )
  }, [flow, defaultPositions, effectiveTouchUnlocked, highlightSet, stepNumberByNode])

  // Update active/highlight/draggable flags IN PLACE without stripping `measured` or dragged positions
  useEffect(() => {
    setRfNodes(prev =>
      prev.map(node => {
        const nextActive = node.id === activeNodeId
        const nextHighlighted = highlightSet.has(node.id)
        const nextStepNum = stepNumberByNode.get(node.id)
        if (
          node.draggable === effectiveTouchUnlocked &&
          node.data.active === nextActive &&
          node.data.highlighted === nextHighlighted &&
          node.data.stepNumber === nextStepNum
        ) {
          return node
        }
        return {
          ...node,
          draggable: effectiveTouchUnlocked,
          data: {
            ...node.data,
            active: nextActive,
            highlighted: nextHighlighted,
            stepNumber: nextStepNum,
          },
        }
      }),
    )
  }, [effectiveTouchUnlocked, activeNodeId, highlightSet, stepNumberByNode])

  const handleNodesChange = useCallback((changes: NodeChange<GenericFlowNodeType>[]) => {
    setRfNodes(prev => applyNodeChanges(changes, prev))
    if (changes.some(ch => ch.type === 'position' && ch.dragging)) {
      setHasMovedPositions(true)
    }
  }, [])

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
          labelStyle: { fill: 'var(--fg-on-canvas)', fontSize: 12, fontWeight: 600 },
          labelBgStyle: { fill: 'var(--bg-canvas-bar)', fillOpacity: 0.94 },
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        }
      }),
    [flow.edges, activeNodeId, highlightSet],
  )

  const hasMoved = hasMovedPositions || isModifiedByMentor

  function triggerFitAll() {
    setFollowStep(false)
    setCameraCommand(c => ({ type: 'fitAll', seq: c.seq + 1 }))
  }

  function triggerFocusStep() {
    setFollowStep(true)
    setCameraCommand(c => ({ type: 'focusStep', seq: c.seq + 1 }))
  }

  function toggleFollowStep() {
    setFollowStep(prev => {
      const next = !prev
      if (next) {
        setCameraCommand(c => ({ type: 'focusStep', seq: c.seq + 1 }))
      }
      return next
    })
  }

  function resetLayout() {
    setHasMovedPositions(false)
    setRfNodes(
      buildInitialRfNodes(flow, defaultPositions, {
        touchUnlocked: effectiveTouchUnlocked,
        activeNodeId,
        highlightSet,
        stepNumberByNode,
      }),
    )
    onResetFlow?.()
    setCameraCommand(c => ({ type: followStep ? 'focusStep' : 'fitAll', seq: c.seq + 1 }))
  }

  function openInSandbox() {
    try {
      sessionStorage.setItem(SANDBOX_HANDOFF_KEY, JSON.stringify({ title, flow }))
    } catch {
      // Fall back to empty sandbox if storage is blocked
    }
    router.push(`${APP_ROUTES.lab}?tab=sandbox`)
  }

  const cameraToolbar = (inFullscreen: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-node bg-canvas-bar px-2.5 py-1.5 text-xs text-on-canvas">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-testid={inFullscreen ? 'planner-fs-focus-step-btn' : 'planner-focus-step-btn'}
          onClick={triggerFocusStep}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-node bg-canvas px-2.5 py-1 text-xs font-semibold text-on-canvas hover:border-highlight"
        >
          <Crosshair size={14} className="text-signal" aria-hidden="true" />
          <span className="hidden sm:inline">{hi ? 'वर्तमान चरण पर फ़ोकस' : 'Focus step'}</span>
          <span className="sm:hidden">{hi ? 'फ़ोकस' : 'Focus'}</span>
        </button>

        <button
          type="button"
          data-testid={inFullscreen ? 'planner-fs-fit-all-btn' : 'planner-fit-all-btn'}
          onClick={triggerFitAll}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-node bg-canvas px-2.5 py-1 text-xs font-semibold text-on-canvas hover:border-highlight"
        >
          <Scan size={14} className="text-highlight" aria-hidden="true" />
          <span>{hi ? 'पूरा ग्राफ़' : 'Fit all'}</span>
        </button>

        <button
          type="button"
          aria-pressed={followStep}
          data-testid={inFullscreen ? 'planner-fs-follow-toggle' : 'planner-follow-toggle'}
          onClick={toggleFollowStep}
          className={cn(
            'inline-flex min-h-10 items-center gap-1.5 rounded-control border px-2.5 py-1 text-xs font-semibold transition-colors',
            followStep
              ? 'border-signal bg-signal text-ink'
              : 'border-node bg-canvas text-on-canvas-muted hover:text-on-canvas',
          )}
        >
          <Navigation size={13} aria-hidden="true" />
          <span className="hidden sm:inline">
            {hi
              ? followStep
                ? 'ऑटो-फ़ोकस: चालू'
                : 'ऑटो-फ़ोकस: बंद'
              : followStep
                ? 'Follow: On'
                : 'Follow: Off'}
          </span>
          <span className="sm:hidden">{followStep ? 'Auto' : 'Manual'}</span>
        </button>
      </div>

      <button
        type="button"
        data-testid={inFullscreen ? 'planner-close-fullscreen-btn' : 'planner-fullscreen-btn'}
        aria-label={inFullscreen ? 'Exit fullscreen diagram' : 'Expand diagram to fullscreen'}
        onClick={() => {
          playedIntroForKeyRef.current = flowKey
          setIsFullscreen(v => !v)
        }}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-node bg-canvas px-2.5 py-1 text-xs font-semibold text-on-canvas hover:border-highlight"
      >
        {inFullscreen ? (
          <>
            <Minimize2 size={14} aria-hidden="true" />
            <span>{hi ? 'बंद करें' : 'Close'}</span>
          </>
        ) : (
          <>
            <Maximize2 size={14} aria-hidden="true" />
            <span className="hidden sm:inline">{hi ? 'बड़ा करें' : 'Fullscreen'}</span>
          </>
        )}
      </button>
    </div>
  )

  const stepBar = activeStep ? (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-page px-3.5 py-2.5">
      <p className="min-w-0 flex-1 text-sm text-ink">
        <strong className="mr-1.5 font-semibold">
          {hi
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
          {hi ? 'पीछे' : 'Prev'}
        </button>
        <button
          type="button"
          disabled={clampedIdx >= flow.steps.length - 1}
          onClick={() => setStepIdx(i => Math.min(flow.steps.length - 1, i + 1))}
          className="inline-flex min-h-10 items-center gap-1 rounded-control border border-border bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-40"
        >
          {hi ? 'आगे' : 'Next'}
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  ) : null

  return (
    <div data-testid="planner-generated-flow" className="space-y-3">
      <div className="overflow-hidden rounded-control border border-node bg-canvas">
        {cameraToolbar(false)}

        <div className="jigyasa-rf relative h-[340px] w-full bg-canvas sm:h-[400px]">
          {isFullscreen ? (
            <div className="flex h-full items-center justify-center px-4 text-center text-xs text-on-canvas-muted">
              {hi ? 'आरेख पूर्ण स्क्रीन में खुला है।' : 'Diagram is open in fullscreen.'}
            </div>
          ) : (
            <ReactFlowProvider>
              <DraggableFlowCanvas
                nodes={rfNodes}
                edges={edges}
                onNodesChange={handleNodesChange}
                touchUnlocked={inlineTouchUnlocked}
                flowKey={flowKey}
                focusNodeIds={focusNodeIds}
                totalNodeCount={flow.nodes.length}
                followStep={followStep}
                cameraCommand={cameraCommand}
                runIntroAnimation={playedIntroForKeyRef.current !== flowKey}
              />
            </ReactFlowProvider>
          )}

          {/* Scroll-safe toggle on narrow phones so vertical page scrolling isn't hijacked */}
          {!isFullscreen &&
            (isMobileViewport ? (
              <button
                type="button"
                aria-pressed={mobileTouchUnlocked}
                onClick={() => setMobileTouchUnlocked(v => !v)}
                className="absolute bottom-2 left-2.5 z-10 inline-flex min-h-10 items-center gap-1.5 rounded-control border border-node bg-canvas-bar/95 px-3 py-1 text-xs font-semibold text-on-canvas"
              >
                <Hand size={13} aria-hidden="true" />
                {mobileTouchUnlocked
                  ? hi
                    ? 'हो गया (स्क्रॉल लॉक)'
                    : 'Done moving'
                  : hi
                    ? 'खींचने के लिए टैप करें'
                    : 'Tap to drag / pan'}
              </button>
            ) : (
              <div className="pointer-events-none absolute bottom-2 left-2.5 z-10 flex items-center gap-1.5 rounded bg-canvas-bar/90 px-2 py-1 text-[11px] text-on-canvas-muted">
                <Move size={12} aria-hidden="true" />
                <span>
                  {hi
                    ? 'बॉक्स खींचकर व्यवस्थित करें (केवल इस सत्र के लिए)'
                    : 'Drag nodes to rearrange (session only)'}
                </span>
              </div>
            ))}
        </div>
      </div>

      {stepBar}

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
            ? hi
              ? 'मूल आरेख रीसेट करें'
              : 'Reset diagram'
            : hi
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
          {hi ? 'पूर्ण सैंडबॉक्स में खोलें' : 'Full Sandbox'}
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Fullscreen Interactive Lightbox */}
      {isFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          data-testid="planner-fullscreen-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/75 p-2 sm:p-5"
          onClick={e => {
            if (e.target === e.currentTarget) setIsFullscreen(false)
          }}
        >
          <div className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-card border border-node bg-surface shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-border bg-page px-4 py-2.5">
              <div className="min-w-0">
                <h3 className="truncate font-display text-lg font-medium text-ink">{title}</h3>
                <p className="text-xs text-ink-muted">
                  {hi
                    ? 'ज़ूम करें, बॉक्स खींचें, या चरण दर चरण आगे बढ़ें (Esc से बंद करें)'
                    : 'Drag nodes, zoom freely, or step through the diagram (press Esc to close)'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close fullscreen diagram"
                onClick={() => setIsFullscreen(false)}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-control border border-border bg-surface text-ink hover:bg-surface-muted"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col bg-canvas">
              {cameraToolbar(true)}
              <div className="jigyasa-rf relative min-h-0 flex-1 w-full bg-canvas">
                <ReactFlowProvider>
                  <DraggableFlowCanvas
                    nodes={rfNodes}
                    edges={edges}
                    onNodesChange={handleNodesChange}
                    touchUnlocked={true}
                    flowKey={flowKey}
                    focusNodeIds={focusNodeIds}
                    totalNodeCount={flow.nodes.length}
                    followStep={followStep}
                    cameraCommand={cameraCommand}
                    runIntroAnimation={false}
                  />
                </ReactFlowProvider>
              </div>
            </div>

            {stepBar && <div className="border-t border-border bg-surface p-3">{stepBar}</div>}
          </div>
        </div>
      )}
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
 *    opening overview → 3-node step-focus camera, Focus/Fit-all/Follow/Fullscreen controls,
 *    session-only dragging (`applyNodeChanges`), Reset layout, and live Flow Mentor highlights/edits,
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
