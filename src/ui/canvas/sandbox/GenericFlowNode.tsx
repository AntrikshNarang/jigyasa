'use client'

import type { ComponentType } from 'react'
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import {
  ArrowRightCircle,
  BellRing,
  Box,
  Boxes,
  CheckCircle2,
  Cog,
  Cpu,
  Database,
  GitBranch,
  Globe,
  HardDrive,
  Layers,
  LayoutGrid,
  Monitor,
  Scale,
  Server,
  Shield,
  Sparkles,
  StickyNote,
  Zap,
} from 'lucide-react'
import type { GenericNodeKind } from '../../../learning/skills/runtime-schema.ts'
import { cn } from '../../cn.ts'

export interface GenericFlowNodeData extends Record<string, unknown> {
  kind: GenericNodeKind
  label: string
  detail: string
  active?: boolean
  highlighted?: boolean
  stepNumber?: number
}

export type GenericFlowNodeType = Node<GenericFlowNodeData, 'genericFlowNode'>

export const KIND_ICON: Record<GenericNodeKind, ComponentType<{ className?: string }>> = {
  client: Monitor,
  cdn: Globe,
  balancer: Scale,
  gateway: Shield,
  server: Server,
  cache: Zap,
  queue: Layers,
  worker: Cpu,
  database: Database,
  storage: HardDrive,
  service: Boxes,
  input: ArrowRightCircle,
  process: Cog,
  stage: Sparkles,
  decision: GitBranch,
  output: CheckCircle2,
  entity: Box,
  note: StickyNote,
  group: LayoutGrid,
  event: BellRing,
}

export const KIND_ACCENT: Record<GenericNodeKind, string> = {
  client: 'text-highlight',
  cdn: 'text-healthy',
  balancer: 'text-highlight',
  gateway: 'text-mentor',
  server: 'text-healthy',
  cache: 'text-pending',
  queue: 'text-mentor',
  worker: 'text-pending',
  database: 'text-healthy',
  storage: 'text-on-canvas-muted',
  service: 'text-mentor',
  input: 'text-highlight',
  process: 'text-healthy',
  stage: 'text-mentor',
  decision: 'text-pending',
  output: 'text-healthy',
  entity: 'text-on-canvas-muted',
  note: 'text-highlight',
  group: 'text-mentor',
  event: 'text-signal',
}

export function GenericFlowNode({ data, selected }: NodeProps<GenericFlowNodeType>) {
  const Icon = KIND_ICON[data.kind] ?? Box
  const accentClass = KIND_ACCENT[data.kind] ?? 'text-highlight'

  return (
    <div
      data-generic-node-kind={data.kind}
      className={cn(
        'relative w-[214px] rounded-control border-2 bg-node px-3.5 py-3 text-on-canvas shadow-md transition-all',
        data.active
          ? 'border-signal ring-2 ring-signal/60'
          : data.highlighted
            ? 'border-highlight ring-2 ring-highlight ring-offset-2 ring-offset-canvas'
            : selected
              ? 'border-highlight ring-2 ring-highlight/40'
              : 'border-node hover:border-highlight/60',
      )}
    >
      {typeof data.stepNumber === 'number' && (
        <span
          className={cn(
            'absolute -top-2.5 -right-2 inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold shadow',
            data.active ? 'bg-signal text-ink' : 'border border-node bg-canvas text-on-canvas',
          )}
        >
          {data.stepNumber}
        </span>
      )}
      <Handle
        type="target"
        position={Position.Left}
        className="!h-3 !w-3 !border-2 !border-canvas !bg-highlight"
      />
      <div className="flex items-start gap-2.5">
        <span className={cn('mt-0.5 shrink-0', accentClass)} aria-hidden="true">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[13px] font-semibold leading-tight text-on-canvas">
              {data.label}
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-xs leading-snug text-on-canvas-muted">
            {data.detail}
          </p>
          <span className="mt-1.5 inline-block rounded bg-canvas px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-on-canvas-muted">
            {data.kind}
          </span>
        </div>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-3 !w-3 !border-2 !border-canvas !bg-healthy"
      />
    </div>
  )
}

export const GENERIC_FLOW_NODE_TYPES = {
  genericFlowNode: GenericFlowNode,
}
