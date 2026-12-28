'use client'

import '@xyflow/react/dist/style.css'
import './canvas.css'

import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react'
import {
  applyNodeChanges,
  Background,
  ConnectionMode,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type NodeChange,
} from '@xyflow/react'
import { AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react'
import {
  formatEngineMessage,
  type CanvasViewProps,
  type NodeId,
} from '../../../learning/contracts/index.ts'
import { gradeDraw } from '../../../learning/grading.ts'
import { describeGraphScene } from '../../../learning/simulation.ts'
import { cn } from '../../cn.ts'
import { AccessibleControls } from './AccessibleControls.tsx'
import { NETWORK_EDGE_TYPES, type NetworkFlowEdge } from './CustomEdge.tsx'
import { NETWORK_NODE_TYPES, type NetworkFlowNode } from './CustomNodes.tsx'
import { DrawPalette, PALETTE_DRAG_MIME } from './DrawPalette.tsx'

const DEFAULT_POSITIONS: Record<NodeId, { x: number; y: number }> = {
  client: { x: 24, y: 120 },
  lb: { x: 240, y: 120 },
  A: { x: 470, y: 36 },
  B: { x: 470, y: 204 },
}

const VALID_NODE_IDS = new Set<string>(['client', 'lb', 'A', 'B'])

function isNodeId(value: string | null | undefined): value is NodeId {
  return typeof value === 'string' && VALID_NODE_IDS.has(value)
}

function InnerNetworkCanvas({
  scene,
  mode,
  locale,
  nodeLabels,
  allowedIntents,
  lastTrace,
  lastRejection,
  onIntent,
  highlightedNode = null,
}: CanvasViewProps) {
  const { screenToFlowPosition, fitView } = useReactFlow()
  const [dropPositions, setDropPositions] = useState<Partial<Record<NodeId, { x: number; y: number }>>>({})

  const canConnect = allowedIntents.includes('connectEdge')
  const canRemove = allowedIntents.includes('removeEdge')
  const canReverse = allowedIntents.includes('reverseEdge')
  const canAddNode = allowedIntents.includes('addNode')
  const canReset = allowedIntents.includes('reset')

  const drawRubric = useMemo(() => (mode === 'draw' ? gradeDraw(scene) : null), [mode, scene])
  const serverBPresent = scene.nodes.some(n => n.id === 'B' && n.present)

  const handleRemoveEdge = useCallback(
    (from: NodeId, to: NodeId) => {
      onIntent({ type: 'removeEdge', sceneRevision: scene.revision, from, to })
    },
    [onIntent, scene.revision],
  )

  const handleReverseEdge = useCallback(
    (from: NodeId, to: NodeId) => {
      onIntent({ type: 'reverseEdge', sceneRevision: scene.revision, from, to })
    },
    [onIntent, scene.revision],
  )

  const buildNodes = useCallback(
    (prev: NetworkFlowNode[]): NetworkFlowNode[] => {
      const prevById = new Map(prev.map(n => [n.id, n]))
      const tracePath = lastTrace?.path ?? []
      return scene.nodes
        .filter(n => n.present)
        .map(node => {
          const existing = prevById.get(node.id)
          const serverId = node.id === 'A' || node.id === 'B' ? node.id : null
          const pos =
            dropPositions[node.id] ?? existing?.position ?? node.position ?? DEFAULT_POSITIONS[node.id]
          const active =
            (serverId !== null && scene.lastRoutedTo === serverId) ||
            (tracePath.includes(node.id) && lastTrace?.kind === 'route')
          const failed = Boolean(
            serverId !== null && scene.lastRoutedTo === serverId && scene.lastRequestFailed,
          )
          return {
            ...(existing ?? {}),
            id: node.id,
            type: 'networkNode',
            position: pos,
            draggable: true,
            data: {
              nodeId: node.id,
              kind: node.kind,
              label: nodeLabels[node.id][locale],
              locale,
              online: serverId ? scene.online[serverId] : undefined,
              eligible: serverId ? scene.eligible[serverId] : undefined,
              served: serverId ? scene.counts[serverId] : undefined,
              active,
              failed,
              highlighted: highlightedNode === node.id,
              editable: canConnect || canRemove,
            },
          }
        })
    },
    [scene, dropPositions, nodeLabels, locale, lastTrace, canConnect, canRemove, highlightedNode],
  )

  const [flowNodes, setFlowNodes] = useState<NetworkFlowNode[]>(() => buildNodes([]))

  const presentNodeIds = scene.nodes
    .filter(n => n.present)
    .map(n => n.id)
    .join(',')

  useEffect(() => {
    setFlowNodes(prev => buildNodes(prev))
  }, [buildNodes])

  // Re-center diagram cleanly when switching modes (e.g. Draw -> Learn adds Server B) or resetting.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      void fitView({ padding: 0.22, duration: 0 })
    })
    return () => cancelAnimationFrame(id)
  }, [mode, presentNodeIds, fitView])

  const flowEdges = useMemo<NetworkFlowEdge[]>(() => {
    const routePath = lastTrace?.kind === 'route' ? lastTrace.path : []
    return scene.edges.map(edge => {
      const active =
        routePath.length >= 2 &&
        routePath.some((node, idx) => node === edge.from && routePath[idx + 1] === edge.to)
      const failed = Boolean(active && scene.lastRequestFailed)
      const color = failed
        ? 'var(--status-offline)'
        : active
          ? 'var(--signal)'
          : 'var(--border-node)'
      return {
        id: edge.id,
        type: 'networkEdge',
        source: edge.from,
        target: edge.to,
        sourceHandle: edge.sourcePort,
        targetHandle: edge.targetPort,
        markerEnd: { type: MarkerType.ArrowClosed, color },
        data: {
          from: edge.from,
          to: edge.to,
          active,
          failed,
          canRemove,
          canReverse,
          onRemove: handleRemoveEdge,
          onReverse: handleReverseEdge,
        },
      }
    })
  }, [scene.edges, scene.lastRequestFailed, lastTrace, canRemove, canReverse, handleRemoveEdge, handleReverseEdge])

  const handleNodesChange = useCallback((changes: NodeChange<NetworkFlowNode>[]) => {
    setFlowNodes(prev => applyNodeChanges(changes, prev))
    for (const change of changes) {
      if (change.type === 'position' && change.position && isNodeId(change.id)) {
        const nextPos = change.position
        const id = change.id
        setDropPositions(prev => ({ ...prev, [id]: nextPos }))
      }
    }
  }, [])

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!canConnect) return
      if (!isNodeId(connection.source) || !isNodeId(connection.target)) return
      onIntent({
        type: 'connectEdge',
        sceneRevision: scene.revision,
        from: connection.source,
        to: connection.target,
      })
    },
    [canConnect, onIntent, scene.revision],
  )

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    if (!canAddNode) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [canAddNode])

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      if (!canAddNode) return
      event.preventDefault()
      const dragged = event.dataTransfer.getData(PALETTE_DRAG_MIME)
      if (dragged !== 'B' || serverBPresent) return
      const dropPos = screenToFlowPosition({ x: event.clientX, y: event.clientY })
      setDropPositions(prev => ({ ...prev, B: dropPos }))
      onIntent({ type: 'addNode', sceneRevision: scene.revision, nodeId: 'B' })
    },
    [canAddNode, serverBPresent, screenToFlowPosition, onIntent, scene.revision],
  )

  const modeLabel =
    mode === 'learn'
      ? locale === 'hi'
        ? 'सीखें · राउंड रॉबिन'
        : 'Learn · Round robin'
      : mode === 'draw'
        ? locale === 'hi'
          ? 'बनाएँ · बैकअप जोड़ें'
          : 'Draw · Add backup server'
        : locale === 'hi'
          ? 'जाँच · मरम्मत करें'
          : 'Test · Repair & predict'

  const traceText = lastTrace
    ? formatEngineMessage(lastTrace.messageKey, locale, lastTrace.params)
    : formatEngineMessage('trace.waiting', locale)

  return (
    <section
      aria-label={locale === 'hi' ? 'इंटरैक्टिव नेटवर्क सिम्युलेटर' : 'Interactive network simulator'}
      data-testid="network-canvas"
      className="jigyasa-rf flex h-full flex-col overflow-hidden rounded-card border border-border bg-canvas text-on-canvas"
    >
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-2.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="font-semibold text-on-canvas">{modeLabel}</strong>
          {drawRubric && (
            <span
              data-testid="draw-rubric-badge"
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                drawRubric.passed
                  ? 'border-healthy bg-canvas text-healthy'
                  : 'border-node bg-canvas text-on-canvas-muted',
              )}
            >
              {drawRubric.passed && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
              {locale === 'hi'
                ? `जाँच: ${drawRubric.score}/${drawRubric.maxScore}`
                : `Checks: ${drawRubric.score}/${drawRubric.maxScore}`}
            </span>
          )}
        </div>

        {canReset && (
          <button
            type="button"
            onClick={() => {
              setDropPositions({})
              setFlowNodes([])
              onIntent({ type: 'reset', sceneRevision: scene.revision })
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-3 py-1.5 text-sm font-medium text-on-canvas hover:bg-node"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {locale === 'hi' ? 'रीसेट' : 'Reset'}
          </button>
        )}
      </div>

      {/* Interactive React Flow viewport */}
      <div
        className="relative min-h-[300px] w-full flex-1 bg-canvas sm:min-h-[330px] lg:min-h-[355px]"
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <p className="sr-only">{describeGraphScene(scene, locale)}</p>
        <div className="absolute inset-0">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={NETWORK_NODE_TYPES}
            edgeTypes={NETWORK_EDGE_TYPES}
            onNodesChange={handleNodesChange}
            onConnect={handleConnect}
            connectionMode={ConnectionMode.Loose}
            nodesConnectable={canConnect}
            elementsSelectable
            panOnScroll={false}
            zoomOnScroll={false}
            preventScrolling={false}
            fitView
            fitViewOptions={{ padding: 0.22 }}
          >
            <Background gap={18} size={1} color="rgba(255,255,255,0.12)" />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow>
        </div>
      </div>

      {/* Draw mode Server B palette when Server B has not been placed yet */}
      {mode === 'draw' && canAddNode && !serverBPresent && (
        <DrawPalette
          locale={locale}
          serverBLabel={nodeLabels.B[locale]}
          onAddServerB={() => onIntent({ type: 'addNode', sceneRevision: scene.revision, nodeId: 'B' })}
        />
      )}

      {/* Keyboard & touch parity bar (always visible so mobile/keyboard learners never depend on drag) */}
      <AccessibleControls
        scene={scene}
        mode={mode}
        locale={locale}
        nodeLabels={nodeLabels}
        allowedIntents={allowedIntents}
        onIntent={onIntent}
      />

      {/* Live event trace */}
      <div
        role="status"
        data-testid="canvas-trace"
        className="flex min-h-[52px] items-center gap-2.5 border-t border-white/10 bg-canvas-bar px-4 py-2.5 font-mono text-xs text-on-canvas sm:text-sm"
      >
        <span aria-hidden="true" className="text-lg leading-none text-highlight">
          ›
        </span>
        <span>{traceText}</span>
      </div>

      {/* Rejection & specific coaching hint banner */}
      {lastRejection && (
        <div
          role="alert"
          data-testid="canvas-rejection"
          className="flex items-start gap-2.5 border-t border-offline/40 bg-offline-surface px-4 py-3 text-xs text-on-canvas sm:text-sm"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-offline" aria-hidden="true" />
          <div>
            <p className="font-medium text-offline">
              {formatEngineMessage(lastRejection.reasonKey, locale)}
            </p>
            {lastRejection.hintKey && (
              <p className="mt-0.5 text-on-canvas-muted">
                {formatEngineMessage(lastRejection.hintKey, locale)}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export function NetworkCanvas(props: CanvasViewProps) {
  return (
    <ReactFlowProvider>
      <InnerNetworkCanvas {...props} />
    </ReactFlowProvider>
  )
}
