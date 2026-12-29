'use client'

import '@xyflow/react/dist/style.css'
import '../network/canvas.css'

import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react'
import {
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  ConnectionMode,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react'
import { ArrowLeftRight, Bot, ChevronDown, ChevronUp, Code2, Eraser, Plus, SlidersHorizontal, Trash2, Undo2 } from 'lucide-react'
import type {
  AuthSession,
  FlowPatch,
  FlowSnapshot,
  Locale,
  ReplaceFlowProposal,
} from '../../../learning/contracts/index.ts'
import { applyFlowPatch } from '../../../learning/flow-patch.ts'
import {
  computeAutoFlowPositions,
  GENERIC_PALETTE,
  type GenericNodeKind,
  type InteractiveFlow,
} from '../../../learning/skills/runtime-schema.ts'
import { cn } from '../../cn.ts'
import { FlowMentorPanel } from '../../mentor/FlowMentorPanel.tsx'
import { emitLearningToast } from '../FeedbackToast.tsx'
import { playSoundCue } from '../sound.ts'
import {
  GENERIC_FLOW_NODE_TYPES,
  KIND_ACCENT,
  KIND_ICON,
  type GenericFlowNodeType,
} from './GenericFlowNode.tsx'

const DRAG_MIME = 'application/x-jigyasa-sandbox-kind'

const SANDBOX_PRESETS: Record<string, { label: string; flow: InteractiveFlow }> = {
  loadBalancer: {
    label: 'Load Balancer',
    flow: {
      nodes: [
        { id: 'client', kind: 'client', label: 'Client', detail: 'HTTP requests' },
        { id: 'lb', kind: 'balancer', label: 'Load Balancer', detail: 'Round robin router' },
        { id: 'server-a', kind: 'server', label: 'Server A', detail: 'Healthy · primary backend' },
        { id: 'server-b', kind: 'server', label: 'Server B', detail: 'Healthy · backup backend' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS', animated: true },
        { from: 'lb', to: 'server-a', label: 'round robin', animated: true },
        { from: 'lb', to: 'server-b', label: 'round robin', animated: true },
      ],
      steps: [
        { activeNodeId: 'client', caption: 'Client sends HTTP traffic' },
        { activeNodeId: 'lb', caption: 'Load Balancer distributes requests' },
      ],
    },
  },
  youtube: {
    label: 'YouTube HLD',
    flow: {
      nodes: [
        { id: 'creator', kind: 'client', label: 'Creator App', detail: 'Uploads raw MP4 video' },
        { id: 'gw', kind: 'gateway', label: 'Upload API', detail: 'Auth + presigned URL' },
        { id: 'raw', kind: 'storage', label: 'Raw S3 Bucket', detail: 'Stores original upload' },
        { id: 'q', kind: 'queue', label: 'Transcode Queue', detail: 'Buffers async jobs' },
        { id: 'wrk', kind: 'worker', label: 'Transcode Workers', detail: '360p / 720p / 1080p' },
        { id: 'cdn', kind: 'cdn', label: 'CDN Edge', detail: 'Low-latency global playback' },
      ],
      edges: [
        { from: 'creator', to: 'gw', label: 'POST /upload', animated: true },
        { from: 'gw', to: 'raw', label: 'PUT video', animated: true },
        { from: 'raw', to: 'q', label: 'enqueue job', animated: true },
        { from: 'q', to: 'wrk', label: 'pull job', animated: true },
        { from: 'wrk', to: 'cdn', label: 'publish HLS', animated: true },
      ],
      steps: [
        { activeNodeId: 'creator', caption: 'Creator initiates upload' },
        { activeNodeId: 'cdn', caption: 'Viewers stream from CDN' },
      ],
    },
  },
  url: {
    label: 'URL Shortener LLD',
    flow: {
      nodes: [
        { id: 'c', kind: 'client', label: 'Browser', detail: 'GET /abc123' },
        { id: 'gw', kind: 'gateway', label: 'API Gateway', detail: 'Rate limiting' },
        { id: 'cache', kind: 'cache', label: 'Redis Cache', detail: 'Hot short-code lookup' },
        { id: 'svc', kind: 'service', label: 'Hash Service', detail: 'Base62 short-key gen' },
        { id: 'db', kind: 'database', label: 'Postgres DB', detail: 'Durable URL mappings' },
      ],
      edges: [
        { from: 'c', to: 'gw', label: 'HTTPS', animated: true },
        { from: 'gw', to: 'cache', label: 'lookup', animated: true },
        { from: 'cache', to: 'svc', label: 'cache miss', animated: false },
        { from: 'svc', to: 'db', label: 'read/write', animated: true },
      ],
      steps: [
        { activeNodeId: 'c', caption: 'Request arrives' },
        { activeNodeId: 'cache', caption: 'Check Redis first' },
      ],
    },
  },
  photosynthesis: {
    label: 'Photosynthesis',
    flow: {
      nodes: [
        { id: 'sun', kind: 'input', label: 'Sunlight', detail: 'Photons hit chlorophyll' },
        { id: 'h2o', kind: 'input', label: 'Water (H₂O)', detail: 'Absorbed by roots' },
        { id: 'co2', kind: 'input', label: 'CO₂', detail: 'Enters via stomata' },
        { id: 'chloro', kind: 'stage', label: 'Chloroplast', detail: 'Light rxns + Calvin cycle' },
        { id: 'gluc', kind: 'output', label: 'Glucose (C₆H₁₂O₆)', detail: 'Stored chemical energy' },
        { id: 'o2', kind: 'output', label: 'Oxygen (O₂)', detail: 'Released to air' },
      ],
      edges: [
        { from: 'sun', to: 'chloro', label: 'energy', animated: true },
        { from: 'h2o', to: 'chloro', label: 'photolysis', animated: true },
        { from: 'co2', to: 'chloro', label: 'carbon fix', animated: true },
        { from: 'chloro', to: 'gluc', label: 'synthesizes', animated: true },
        { from: 'chloro', to: 'o2', label: 'releases', animated: true },
      ],
      steps: [
        { activeNodeId: 'sun', caption: 'Sunlight energizes chlorophyll' },
        { activeNodeId: 'gluc', caption: 'Glucose & O₂ produced' },
      ],
    },
  },
  genericBoxes: {
    label: 'Generic 3-Box Flow',
    flow: {
      nodes: [
        { id: 'b1', kind: 'note', label: 'Box 1 · Trigger', detail: 'Start of any workflow' },
        { id: 'b2', kind: 'group', label: 'Box 2 · Transform', detail: 'Core subsystem or step' },
        { id: 'b3', kind: 'event', label: 'Box 3 · Outcome', detail: 'Event or final output' },
      ],
      edges: [
        { from: 'b1', to: 'b2', label: 'step 1', animated: true },
        { from: 'b2', to: 'b3', label: 'step 2', animated: true },
      ],
      steps: [
        { activeNodeId: 'b1', caption: 'Step 1' },
        { activeNodeId: 'b3', caption: 'Step 2' },
      ],
    },
  },
}

function flowToReactFlow(flow: InteractiveFlow): { nodes: GenericFlowNodeType[]; edges: Edge[] } {
  const positions = computeAutoFlowPositions(flow, 'horizontal')
  const nodes: GenericFlowNodeType[] = flow.nodes.map(n => ({
    id: n.id,
    type: 'genericFlowNode',
    position: positions[n.id] ?? { x: 40, y: 100 },
    data: { kind: n.kind, label: n.label, detail: n.detail },
  }))
  const edges: Edge[] = flow.edges.map((e, i) => ({
    id: `e-${e.from}-${e.to}-${i}`,
    source: e.from,
    target: e.to,
    label: e.label || undefined,
    animated: e.animated,
    type: 'smoothstep',
    style: { stroke: 'var(--signal)', strokeWidth: 2 },
    labelStyle: { fill: 'var(--fg-on-canvas)', fontSize: 11, fontWeight: 600 },
    labelBgStyle: { fill: 'var(--bg-canvas-bar)', fillOpacity: 0.92 },
    markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--signal)' },
  }))
  return { nodes, edges }
}

export interface OpenCanvasSandboxProps {
  locale: Locale
  importedFlow?: InteractiveFlow | null
  initialPresetKey?: keyof typeof SANDBOX_PRESETS
  session?: AuthSession
  onRequireAuth?: (reason: string) => void
}

function InnerOpenCanvasSandbox({
  locale,
  importedFlow,
  initialPresetKey = 'loadBalancer',
  session = { status: 'guest' },
  onRequireAuth,
}: OpenCanvasSandboxProps) {
  const { screenToFlowPosition, fitView } = useReactFlow()
  const initialPreset = SANDBOX_PRESETS[initialPresetKey] ?? SANDBOX_PRESETS.loadBalancer
  const initial = flowToReactFlow(importedFlow ?? initialPreset.flow)

  const [nodes, setNodes] = useState<GenericFlowNodeType[]>(initial.nodes)
  const [edges, setEdges] = useState<Edge[]>(initial.edges)
  const [domainTitle, setDomainTitle] = useState<string>(
    importedFlow ? 'Imported Interactive Flow' : initialPreset.label,
  )
  const [undoStack, setUndoStack] = useState<
    { nodes: GenericFlowNodeType[]; edges: Edge[]; domainTitle: string }[]
  >([])
  const [flowRevision, setFlowRevision] = useState(1)
  const [highlightedNodeIds, setHighlightedNodeIds] = useState<string[]>([])
  const [rightRailTab, setRightRailTab] = useState<'mentor' | 'inspector'>('mentor')
  const [paletteTab, setPaletteTab] = useState<'cloud' | 'concept' | 'generic'>('cloud')
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  const [showJson, setShowJson] = useState(false)
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false)
  const [counter, setCounter] = useState(1)

  useEffect(() => {
    if (!importedFlow) return
    const next = flowToReactFlow(importedFlow)
    setNodes(next.nodes)
    setEdges(next.edges)
    setDomainTitle('Imported Interactive Flow')
    setFlowRevision(r => r + 1)
    setHighlightedNodeIds([])
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setTimeout(() => void fitView({ padding: 0.14 }), 50)
  }, [importedFlow, fitView])

  const flowSnapshot = useMemo<FlowSnapshot>(
    () => ({
      nodes: nodes.map(n => ({
        id: n.id,
        kind: n.data.kind,
        label: n.data.label,
        detail: n.data.detail,
      })),
      edges: edges.map(e => ({
        from: e.source,
        to: e.target,
        label: typeof e.label === 'string' ? e.label : '',
        animated: Boolean(e.animated),
      })),
    }),
    [nodes, edges],
  )

  const displayNodes = useMemo<GenericFlowNodeType[]>(() => {
    if (highlightedNodeIds.length === 0) return nodes
    const set = new Set(highlightedNodeIds)
    return nodes.map(n => ({
      ...n,
      data: { ...n.data, highlighted: set.has(n.id) },
    }))
  }, [nodes, highlightedNodeIds])

  const onNodesChange = useCallback(
    (changes: NodeChange<GenericFlowNodeType>[]) => {
      setNodes(prev => applyNodeChanges(changes, prev))
    },
    [],
  )

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setEdges(prev => applyEdgeChanges(changes, prev))
  }, [])

  const onConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return
    playSoundCue('connect')
    setFlowRevision(r => r + 1)
    setHighlightedNodeIds([])
    setEdges(prev =>
      addEdge(
        {
          ...connection,
          type: 'smoothstep',
          animated: true,
          label: 'flow',
          style: { stroke: 'var(--signal)', strokeWidth: 2 },
          labelStyle: { fill: 'var(--fg-on-canvas)', fontSize: 11, fontWeight: 600 },
          labelBgStyle: { fill: 'var(--bg-canvas-bar)', fillOpacity: 0.92 },
          markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--signal)' },
        },
        prev,
      ),
    )
  }, [])

  function addPaletteNode(kind: GenericNodeKind, pos?: { x: number; y: number }) {
    const item = GENERIC_PALETTE.find(p => p.kind === kind) ?? GENERIC_PALETTE[0]
    const id = `${kind}-${Date.now().toString(36)}-${counter}`
    setCounter(c => c + 1)
    const position = pos ?? { x: 80 + ((nodes.length * 42) % 320), y: 70 + ((nodes.length * 36) % 200) }
    const newNode: GenericFlowNodeType = {
      id,
      type: 'genericFlowNode',
      position,
      data: {
        kind,
        label: item.label[locale],
        detail: item.defaultSubtitle,
      },
    }
    setNodes(prev => [...prev, newNode])
    setFlowRevision(r => r + 1)
    setHighlightedNodeIds([])
    setSelectedNodeId(id)
    setSelectedEdgeId(null)
    playSoundCue('tick')
  }

  function pushUndoSnapshot() {
    setUndoStack(prev => [...prev.slice(-9), { nodes, edges, domainTitle }])
  }

  function handleUndo() {
    const last = undoStack[undoStack.length - 1]
    if (!last) return
    setUndoStack(prev => prev.slice(0, -1))
    setNodes(last.nodes)
    setEdges(last.edges)
    setDomainTitle(last.domainTitle)
    setFlowRevision(r => r + 1)
    setHighlightedNodeIds([])
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    playSoundCue('reset')
    setTimeout(() => void fitView({ padding: 0.14, duration: 200 }), 50)
  }

  function handleApplyMentorPatch(patch: FlowPatch) {
    pushUndoSnapshot()
    const applied = applyFlowPatch(flowSnapshot, patch)
    const nextFlow: InteractiveFlow = {
      nodes: applied.flow.nodes.map(n => ({
        id: n.id,
        kind: n.kind,
        label: n.label,
        detail: n.detail || n.label,
      })),
      edges: applied.flow.edges,
      steps: applied.flow.nodes.slice(0, 2).map(n => ({ activeNodeId: n.id, caption: n.label })),
    }
    const autoPositions = computeAutoFlowPositions(nextFlow, 'horizontal')
    const prevPositions = new Map(nodes.map(n => [n.id, n.position]))
    const shouldRelayout = applied.addedNodeIds.length > 0 || patch.removeEdges.length > 0
    const nextReactNodes: GenericFlowNodeType[] = applied.flow.nodes.map(n => ({
      id: n.id,
      type: 'genericFlowNode',
      position: shouldRelayout
        ? autoPositions[n.id] ?? prevPositions.get(n.id) ?? { x: 80, y: 120 }
        : prevPositions.get(n.id) ?? autoPositions[n.id] ?? { x: 80, y: 120 },
      data: {
        kind: n.kind,
        label: n.label,
        detail: n.detail,
      },
    }))
    const nextReactEdges: Edge[] = applied.flow.edges.map((e, i) => ({
      id: `e-${e.from}-${e.to}-${i}`,
      source: e.from,
      target: e.to,
      label: e.label || undefined,
      animated: e.animated,
      type: 'smoothstep',
      style: { stroke: 'var(--signal)', strokeWidth: 2 },
      labelStyle: { fill: 'var(--fg-on-canvas)', fontSize: 11, fontWeight: 600 },
      labelBgStyle: { fill: 'var(--bg-canvas-bar)', fillOpacity: 0.92 },
      markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--signal)' },
    }))
    setNodes(nextReactNodes)
    setEdges(nextReactEdges)
    setFlowRevision(r => r + 1)
    setHighlightedNodeIds([...applied.addedNodeIds, ...applied.updatedNodeIds])
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    playSoundCue('connect')
    emitLearningToast({
      tone: 'success',
      title: locale === 'hi' ? 'आरेख अपडेट हो गया ✓' : 'Diagram updated ✓',
      detail: patch.summary,
    })
    setTimeout(() => void fitView({ padding: 0.14, duration: 200 }), 60)
  }

  function handleReplaceMentorFlow(proposal: ReplaceFlowProposal) {
    pushUndoSnapshot()
    const nextFlow: InteractiveFlow = {
      nodes: proposal.nodes.map(n => ({
        id: n.id,
        kind: n.kind,
        label: n.label,
        detail: n.detail || n.label,
      })),
      edges: proposal.edges,
      steps: proposal.nodes.slice(0, 2).map(n => ({ activeNodeId: n.id, caption: n.label })),
    }
    const next = flowToReactFlow(nextFlow)
    setNodes(next.nodes)
    setEdges(next.edges)
    setDomainTitle(proposal.title)
    setFlowRevision(r => r + 1)
    setHighlightedNodeIds(proposal.nodes.map(n => n.id))
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    playSoundCue('connect')
    emitLearningToast({
      tone: 'success',
      title: locale === 'hi' ? 'नया आरेख लागू हो गया ✓' : 'New diagram applied ✓',
      detail: proposal.title,
    })
    setTimeout(() => void fitView({ padding: 0.14, duration: 200 }), 60)
  }

  function handleDragStart(event: DragEvent<HTMLButtonElement>, kind: GenericNodeKind) {
    event.dataTransfer.setData(DRAG_MIME, kind)
    event.dataTransfer.effectAllowed = 'move'
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const kind = event.dataTransfer.getData(DRAG_MIME) as GenericNodeKind
    if (!kind) return
    const pos = screenToFlowPosition({ x: event.clientX, y: event.clientY })
    addPaletteNode(kind, pos)
  }

  function loadPreset(key: string) {
    pushUndoSnapshot()
    if (key === 'blank') {
      setNodes([])
      setEdges([])
      setDomainTitle('Custom Blank Canvas')
      setFlowRevision(r => r + 1)
      setHighlightedNodeIds([])
      setSelectedNodeId(null)
      setSelectedEdgeId(null)
      playSoundCue('reset')
      return
    }
    const preset = SANDBOX_PRESETS[key]
    if (!preset) return
    const next = flowToReactFlow(preset.flow)
    setNodes(next.nodes)
    setEdges(next.edges)
    setDomainTitle(preset.label)
    setFlowRevision(r => r + 1)
    setHighlightedNodeIds([])
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    playSoundCue('tick')
    setTimeout(() => void fitView({ padding: 0.14 }), 50)
  }

  const selectedNode = nodes.find(n => n.id === selectedNodeId) ?? null
  const selectedEdge = edges.find(e => e.id === selectedEdgeId) ?? null
  const paletteItems = GENERIC_PALETTE.filter(item => item.category === paletteTab)

  return (
    <section
      data-testid="open-canvas-sandbox"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      {/* Header & Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'इंटरैक्टिव डायग्राम सैंडबॉक्स'
              : 'Interactive Diagram Sandbox'}
          </h2>
          <p className="mt-0.5 text-xs text-on-canvas-muted">
            {locale === 'hi'
              ? 'घटक जोड़ें, हैंडल कनेक्ट करें, या फ्लो मेंटर से बदलाव पूछें'
              : 'Add components, connect handles, or ask Flow Mentor to edit this diagram'}
          </p>
        </div>
        <div className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0 [scrollbar-width:none]">
          {Object.entries(SANDBOX_PRESETS).map(([key, p]) => (
            <button
              key={key}
              type="button"
              onClick={() => loadPreset(key)}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-control border border-node bg-node px-2.5 py-1.5 text-xs font-medium text-on-canvas hover:border-highlight"
            >
              {p.label}
            </button>
          ))}
          <button
            type="button"
            disabled={undoStack.length === 0}
            data-testid="sandbox-undo-btn"
            onClick={handleUndo}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-control border border-node bg-canvas px-2.5 py-1.5 text-xs font-medium text-on-canvas hover:bg-node disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === 'hi' ? 'पूर्ववत (Undo)' : 'Undo'}
          </button>
          <button
            type="button"
            onClick={() => loadPreset('blank')}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-control border border-node bg-canvas px-2.5 py-1.5 text-xs font-medium text-on-canvas hover:bg-node"
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            {locale === 'hi' ? 'खाली करें' : 'Blank'}
          </button>
          {process.env.NODE_ENV !== 'production' && (
            <button
              type="button"
              aria-pressed={showJson}
              onClick={() => {
                setShowJson(v => !v)
                playSoundCue('tick')
              }}
              className="inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-control border border-node bg-canvas px-2.5 py-1.5 text-xs font-medium text-on-canvas hover:bg-node"
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              JSON
            </button>
          )}
        </div>
      </div>

      {/* Sectioned Component Palette Bar WITH Matching Canvas Icons (collapsible on mobile) */}
      <div className="border-b border-border bg-page px-4 py-2.5 md:py-3">
        <div className="flex items-center justify-between gap-2 md:hidden">
          <button
            type="button"
            aria-expanded={mobilePaletteOpen}
            onClick={() => setMobilePaletteOpen(v => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted"
          >
            <Plus className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            {locale === 'hi' ? 'घटक जोड़ें' : 'Add component'}
            {mobilePaletteOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            )}
          </button>
          <span className="font-mono text-xs text-ink-muted">
            {nodes.length} nodes · {edges.length} links
          </span>
        </div>

        <div className={cn(mobilePaletteOpen ? 'mt-2.5 block' : 'hidden md:block')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Component category">
              {(
                [
                  { id: 'cloud', en: 'Cloud & System Design (11)', hi: 'क्लाउड / सिस्टम डिज़ाइन (11)' },
                  { id: 'concept', en: 'Science / CS / Process (6)', hi: 'विज्ञान / CS / प्रक्रिया (6)' },
                  { id: 'generic', en: 'Generic Boxes & Notes (3)', hi: 'सामान्य बॉक्स / नोट्स (3)' },
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={paletteTab === tab.id}
                  onClick={() => {
                    setPaletteTab(tab.id)
                    playSoundCue('tick')
                  }}
                  className={cn(
                    'min-h-11 rounded-control border px-3 py-1.5 text-xs font-semibold',
                    paletteTab === tab.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-surface text-ink hover:bg-surface-muted',
                  )}
                >
                  {locale === 'hi' ? tab.hi : tab.en}
                </button>
              ))}
            </div>
            <span className="text-xs text-ink-muted">
              {locale === 'hi'
                ? 'जोड़ने के लिए क्लिक या ड्रैग करें · दाएँ हैंडल से बाएँ हैंडल जोड़ें'
                : 'Click or drag onto canvas · drag right handle → left handle to connect'}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-2">
            {paletteItems.map(item => {
              const Icon = KIND_ICON[item.kind]
              const accent = KIND_ACCENT[item.kind]
              return (
                <button
                  key={item.kind}
                  type="button"
                  draggable
                  onDragStart={e => handleDragStart(e, item.kind)}
                  onClick={() => addPaletteNode(item.kind)}
                  className="inline-flex min-h-11 cursor-grab items-center gap-2 rounded-control border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-accent hover:bg-surface-selected active:cursor-grabbing"
                >
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-canvas">
                    <Icon className={cn('h-3.5 w-3.5', accent)} />
                  </span>
                  <span>{item.label[locale]}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Main Canvas + Tabbed Right Rail (Flow Mentor | Selection Inspector) */}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_410px]">
        <div
          className="jigyasa-rf relative min-h-[420px] w-full bg-canvas lg:min-h-[500px]"
          onDragOver={e => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
          }}
          onDrop={handleDrop}
        >
          <div className="absolute inset-0">
            <ReactFlow
              nodes={displayNodes}
              edges={edges}
              nodeTypes={GENERIC_FLOW_NODE_TYPES}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, node) => {
                setSelectedNodeId(node.id)
                setSelectedEdgeId(null)
                playSoundCue('tick')
              }}
              onEdgeClick={(_, edge) => {
                setSelectedEdgeId(edge.id)
                setSelectedNodeId(null)
                playSoundCue('tick')
              }}
              onPaneClick={() => {
                setSelectedNodeId(null)
                setSelectedEdgeId(null)
              }}
              connectionMode={ConnectionMode.Loose}
              fitView
              fitViewOptions={{ padding: 0.14, maxZoom: 1.08 }}
              zoomOnScroll={false}
            >
              <Background color="#514743" gap={22} size={1} />
              <Controls showInteractive={false} position="bottom-left" />
            </ReactFlow>
          </div>
        </div>

        {/* Tabbed Side Rail: Flow Mentor (Default) + Selection Inspector */}
        <aside className="flex flex-col border-t border-border bg-surface lg:border-t-0 lg:border-l">
          <div
            role="tablist"
            aria-label="Sandbox side panel"
            className="grid grid-cols-2 border-b border-border bg-page p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={rightRailTab === 'mentor'}
              data-testid="sandbox-tab-mentor"
              onClick={() => setRightRailTab('mentor')}
              className={cn(
                'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors',
                rightRailTab === 'mentor'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === 'hi' ? 'फ्लो मेंटर' : 'Flow Mentor'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightRailTab === 'inspector'}
              data-testid="sandbox-tab-inspector"
              onClick={() => setRightRailTab('inspector')}
              className={cn(
                'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors',
                rightRailTab === 'inspector'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {locale === 'hi' ? 'इंस्पेक्टर' : 'Inspector'}
              {(selectedNode || selectedEdge) && (
                <span className="rounded-full bg-signal px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink">
                  1
                </span>
              )}
            </button>
          </div>

          {rightRailTab === 'mentor' ? (
            <div className="flex-1">
              <FlowMentorPanel
                flow={flowSnapshot}
                flowRevision={flowRevision}
                domainTitle={domainTitle}
                locale={locale}
                selectedNodeId={selectedNodeId}
                selectedNodeLabel={selectedNode?.data.label ?? null}
                session={session}
                onApplyPatch={handleApplyMentorPatch}
                onReplaceFlow={handleReplaceMentorFlow}
                onHighlightNodes={setHighlightedNodeIds}
                onRequireAuth={reason => {
                  if (onRequireAuth) {
                    onRequireAuth(reason)
                  } else {
                    emitLearningToast({
                      tone: 'hint',
                      title: locale === 'hi' ? 'साइन इन आवश्यक' : 'Sign in required',
                      detail: reason,
                    })
                  }
                }}
              />
            </div>
          ) : (
            <div className="space-y-4 bg-page p-4 flex-1">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  {locale === 'hi' ? 'इंस्पेक्टर (संपादित करें)' : 'Selection Inspector'}
                </h3>
                <span className="font-mono text-xs text-ink-muted">
                  {nodes.length}N · {edges.length}E
                </span>
              </div>

          {selectedNode ? (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-ink">
                {locale === 'hi' ? 'नाम (Label)' : 'Node Label'}
                <input
                  type="text"
                  value={selectedNode.data.label}
                  onChange={e =>
                    setNodes(prev =>
                      prev.map(n =>
                        n.id === selectedNode.id
                          ? { ...n, data: { ...n.data, label: e.target.value } }
                          : n,
                      ),
                    )
                  }
                  className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <label className="block text-xs font-medium text-ink">
                {locale === 'hi' ? 'विवरण (Detail)' : 'Subtitle / Detail'}
                <input
                  type="text"
                  value={selectedNode.data.detail}
                  onChange={e =>
                    setNodes(prev =>
                      prev.map(n =>
                        n.id === selectedNode.id
                          ? { ...n, data: { ...n.data, detail: e.target.value } }
                          : n,
                      ),
                    )
                  }
                  className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <div>
                <p className="text-xs font-medium text-ink">
                  {locale === 'hi' ? 'आइकन / प्रकार बदलें' : 'Icon & Component Kind'}
                </p>
                <div className="mt-1.5 grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                  {GENERIC_PALETTE.map(p => {
                    const Icon = KIND_ICON[p.kind]
                    const accent = KIND_ACCENT[p.kind]
                    const isPicked = selectedNode.data.kind === p.kind
                    return (
                      <button
                        key={p.kind}
                        type="button"
                        aria-pressed={isPicked}
                        onClick={() => {
                          setNodes(prev =>
                            prev.map(n =>
                              n.id === selectedNode.id
                                ? { ...n, data: { ...n.data, kind: p.kind } }
                                : n,
                            ),
                          )
                          playSoundCue('tick')
                        }}
                        className={cn(
                          'flex items-center gap-1.5 rounded-control border px-2 py-1.5 text-left text-[11px] font-medium',
                          isPicked
                            ? 'border-accent bg-surface-selected text-ink'
                            : 'border-border bg-surface text-ink-muted hover:text-ink',
                        )}
                      >
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-canvas">
                          <Icon className={cn('h-3 w-3', accent)} />
                        </span>
                        <span className="truncate">{p.label.en}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNodes(prev => prev.filter(n => n.id !== selectedNode.id))
                  setEdges(prev =>
                    prev.filter(e => e.source !== selectedNode.id && e.target !== selectedNode.id),
                  )
                  setFlowRevision(r => r + 1)
                  setSelectedNodeId(null)
                  playSoundCue('reset')
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-offline/40 bg-red-50 px-3 py-2 text-xs font-semibold text-offline hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'hi' ? 'नोड हटाएँ' : 'Delete node'}
              </button>
            </div>
          ) : selectedEdge ? (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-ink">
                {locale === 'hi' ? 'कनेक्शन लेबल' : 'Edge Label'}
                <input
                  type="text"
                  value={typeof selectedEdge.label === 'string' ? selectedEdge.label : ''}
                  onChange={e =>
                    setEdges(prev =>
                      prev.map(edge =>
                        edge.id === selectedEdge.id ? { ...edge, label: e.target.value } : edge,
                      ),
                    )
                  }
                  className="mt-1 min-h-11 w-full rounded-control border border-border bg-surface px-2.5 py-1.5 text-sm text-ink"
                />
              </label>

              {/* Edge style presets */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setEdges(prev =>
                      prev.map(edge =>
                        edge.id === selectedEdge.id
                          ? {
                              ...edge,
                              style: { stroke: 'var(--signal)', strokeWidth: 2 },
                              markerStart: undefined,
                              markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--signal)' },
                            }
                          : edge,
                      ),
                    )
                    playSoundCue('tick')
                  }}
                  className="min-h-11 rounded-control border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  Solid →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEdges(prev =>
                      prev.map(edge =>
                        edge.id === selectedEdge.id
                          ? {
                              ...edge,
                              style: { stroke: 'var(--signal)', strokeWidth: 2, strokeDasharray: '6 4' },
                              markerStart: undefined,
                              markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--signal)' },
                            }
                          : edge,
                      ),
                    )
                    playSoundCue('tick')
                  }}
                  className="min-h-11 rounded-control border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  Dashed ⇢
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEdges(prev =>
                      prev.map(edge =>
                        edge.id === selectedEdge.id
                          ? {
                              ...edge,
                              style: { stroke: 'var(--status-healthy)', strokeWidth: 2 },
                              markerStart: { type: MarkerType.ArrowClosed, color: 'var(--status-healthy)' },
                              markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--status-healthy)' },
                            }
                          : edge,
                      ),
                    )
                    playSoundCue('tick')
                  }}
                  className="min-h-11 rounded-control border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  Two-way ↔
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEdges(prev =>
                    prev.map(edge =>
                      edge.id === selectedEdge.id ? { ...edge, animated: !edge.animated } : edge,
                    ),
                  )
                  playSoundCue('tick')
                }}
                className="min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                {selectedEdge.animated
                  ? locale === 'hi'
                    ? 'एनीमेशन: चालू'
                    : 'Animated flow: On'
                  : locale === 'hi'
                    ? 'एनीमेशन: बंद'
                    : 'Animated flow: Off'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEdges(prev =>
                    prev.map(edge =>
                      edge.id === selectedEdge.id
                        ? { ...edge, source: edge.target, target: edge.source }
                        : edge,
                    ),
                  )
                  playSoundCue('connect')
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-border bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'hi' ? 'दिशा उलटें' : 'Reverse direction'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEdges(prev => prev.filter(e => e.id !== selectedEdge.id))
                  setFlowRevision(r => r + 1)
                  setSelectedEdgeId(null)
                  playSoundCue('reset')
                }}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-offline/40 bg-red-50 px-3 py-2 text-xs font-semibold text-offline hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'hi' ? 'कनेक्शन हटाएँ' : 'Delete edge'}
              </button>
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-ink-muted">
              {locale === 'hi'
                ? 'किसी नोड या तीर पर क्लिक करें — आप उसका नाम, आइकन, एनीमेशन या तीर शैली बदल सकते हैं।'
                : 'Click any node or edge on the canvas to rename it, swap its icon from the visual picker, switch to dashed/two-way arrows, or reverse direction.'}
            </p>
          )}
            </div>
          )}
        </aside>
      </div>

      {showJson && (
        <pre className="max-h-56 overflow-auto border-t border-border bg-canvas p-4 font-mono text-xs text-on-canvas-muted">
          {JSON.stringify(
            {
              nodes: nodes.map(n => ({ id: n.id, ...n.data })),
              edges: edges.map(e => ({ from: e.source, to: e.target, label: e.label ?? '', animated: !!e.animated })),
            },
            null,
            2,
          )}
        </pre>
      )}
    </section>
  )
}

export function OpenCanvasSandbox(props: OpenCanvasSandboxProps) {
  return (
    <ReactFlowProvider>
      <InnerOpenCanvasSandbox {...props} />
    </ReactFlowProvider>
  )
}
