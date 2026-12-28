'use client'

import { Handle, Position, type Node, type NodeProps } from '@xyflow/react'
import { CheckCircle2, Clock, GitFork, Monitor, Server, XCircle } from 'lucide-react'
import type { Locale, NodeId, NodeKind } from '../../../learning/contracts/index.ts'
import { cn } from '../../cn.ts'

export interface NetworkNodeData extends Record<string, unknown> {
  nodeId: NodeId
  kind: NodeKind
  label: string
  locale: Locale
  online?: boolean
  eligible?: boolean
  served?: number
  active?: boolean
  failed?: boolean
  highlighted?: boolean
  editable?: boolean
}

export type NetworkFlowNode = Node<NetworkNodeData, 'networkNode'>

const handleClass =
  '!h-3.5 !w-3.5 !border-2 !border-canvas !bg-highlight hover:!bg-signal transition-colors'

export function NetworkNode({ data, selected }: NodeProps<NetworkFlowNode>) {
  const isServer = data.kind === 'server'
  const isBalancer = data.kind === 'balancer'
  const isClient = data.kind === 'client'
  const offline = isServer && data.online === false
  const pendingCheck = isServer && data.online !== data.eligible

  const Icon = isClient ? Monitor : isBalancer ? GitFork : Server

  const statusText = (() => {
    if (!isServer) return null
    if (offline && pendingCheck) {
      return data.locale === 'hi' ? 'ऑफ़लाइन · जाँच बाकी' : 'Offline · Check pending'
    }
    if (offline) {
      return data.locale === 'hi' ? 'ऑफ़लाइन · हटाया गया' : 'Offline · Removed'
    }
    if (pendingCheck) {
      return data.locale === 'hi' ? 'ऑनलाइन · जाँच बाकी' : 'Online · Check pending'
    }
    return data.locale === 'hi' ? 'स्वस्थ' : 'Healthy'
  })()

  const servedText =
    isServer && typeof data.served === 'number'
      ? data.locale === 'hi'
        ? `${data.served} सर्व`
        : `${data.served} served`
      : null

  return (
    <div
      data-canvas-node={data.nodeId}
      className={cn(
        'min-w-[136px] max-w-[178px] rounded-control border px-3 py-2.5 text-left shadow-sm transition-shadow',
        offline
          ? 'border-offline bg-offline-surface text-on-canvas'
          : isBalancer
            ? 'border-signal bg-node text-on-canvas'
            : 'border-node bg-node text-on-canvas',
        data.active && !data.failed && 'ring-2 ring-signal',
        data.failed && 'ring-2 ring-offline',
        data.highlighted && !data.failed && 'ring-2 ring-highlight ring-offset-2 ring-offset-canvas',
        selected && 'outline-2 outline-offset-2 outline-focus',
      )}
    >
      {!isClient && (
        <Handle
          id="in"
          type="target"
          position={Position.Left}
          aria-label={`${data.label} input port`}
          className={handleClass}
        />
      )}

      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
            isBalancer
              ? 'border-signal bg-signal text-ink'
              : offline
                ? 'border-offline bg-canvas text-offline'
                : data.active
                  ? 'border-signal bg-highlight text-ink'
                  : 'border-node bg-canvas text-on-canvas',
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-sm font-semibold leading-tight text-on-canvas">
            {data.label}
          </strong>
          {isBalancer && (
            <span className="mt-0.5 block text-[11px] text-on-canvas-muted">
              {data.locale === 'hi' ? 'राउंड रॉबिन' : 'Round robin'}
            </span>
          )}
          {isClient && (
            <span className="mt-0.5 block text-[11px] text-on-canvas-muted">
              {data.locale === 'hi' ? 'HTTP ट्रैफ़िक' : 'HTTP traffic'}
            </span>
          )}
        </div>
      </div>

      {isServer && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-white/10 pt-1.5 text-[11px]">
          <span
            className={cn(
              'inline-flex items-center gap-1 font-medium',
              offline ? 'text-offline' : pendingCheck ? 'text-pending' : 'text-healthy',
            )}
          >
            {offline ? (
              <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : pendingCheck ? (
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{statusText}</span>
          </span>
          {servedText && <span className="font-mono text-on-canvas-muted">{servedText}</span>}
        </div>
      )}

      {!isServer && (
        <Handle
          id="out"
          type="source"
          position={Position.Right}
          aria-label={`${data.label} output port`}
          className={handleClass}
        />
      )}
    </div>
  )
}

export const NETWORK_NODE_TYPES = {
  networkNode: NetworkNode,
}
