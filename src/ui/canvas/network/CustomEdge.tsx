'use client'

import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react'
import { ArrowLeftRight, Trash2 } from 'lucide-react'
import type { NodeId } from '../../../learning/contracts/index.ts'
import { cn } from '../../cn.ts'

export interface NetworkEdgeData extends Record<string, unknown> {
  from: NodeId
  to: NodeId
  active?: boolean
  failed?: boolean
  canRemove?: boolean
  canReverse?: boolean
  onRemove?: (from: NodeId, to: NodeId) => void
  onReverse?: (from: NodeId, to: NodeId) => void
}

export type NetworkFlowEdge = Edge<NetworkEdgeData, 'networkEdge'>

export function NetworkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data,
}: EdgeProps<NetworkFlowEdge>) {
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  })

  const stroke = data?.failed
    ? 'var(--status-offline)'
    : data?.active
      ? 'var(--signal)'
      : 'var(--border-node)'

  const showActions = Boolean(selected && (data?.canRemove || data?.canReverse))

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        className={cn(data?.active && 'jigyasa-rf-edge-active')}
        style={{
          stroke,
          strokeWidth: data?.active || selected ? 3 : 2,
          strokeDasharray: '6 5',
        }}
      />
      {showActions && data && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
            }}
            className="nodrag nopan flex items-center gap-1 rounded-control border border-node bg-canvas-bar px-1.5 py-1 shadow-md"
          >
            {data.canReverse && data.onReverse && (
              <button
                type="button"
                aria-label={`Reverse ${data.from} to ${data.to}`}
                onClick={() => data.onReverse?.(data.from, data.to)}
                className="inline-flex min-h-8 items-center gap-1 rounded px-2 py-1 text-xs font-medium text-on-canvas hover:bg-node"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                Reverse
              </button>
            )}
            {data.canRemove && data.onRemove && (
              <button
                type="button"
                aria-label={`Remove ${data.from} to ${data.to}`}
                onClick={() => data.onRemove?.(data.from, data.to)}
                className="inline-flex min-h-8 items-center gap-1 rounded px-2 py-1 text-xs font-medium text-offline hover:bg-offline-surface"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const NETWORK_EDGE_TYPES = {
  networkEdge: NetworkEdge,
}
