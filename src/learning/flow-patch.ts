import type {
  FlowEdgeRef,
  FlowEdgeSnapshot,
  FlowNodeSnapshot,
  FlowNodeUpdate,
  FlowPatch,
  FlowSnapshot,
  Locale,
  ReplaceFlowProposal,
} from './contracts/index.ts'

export interface RawFlowPatchCandidate {
  summary: string | null
  addNodes: readonly FlowNodeSnapshot[]
  updateNodes: readonly FlowNodeUpdate[]
  removeNodeIds: readonly string[]
  addEdges: readonly FlowEdgeSnapshot[]
  removeEdges: readonly FlowEdgeRef[]
}

export interface RawReplaceFlowCandidate {
  title: string
  summary?: string | null
  nodes: readonly FlowNodeSnapshot[]
  edges: readonly FlowEdgeSnapshot[]
}

export interface AppliedFlowPatchResult {
  flow: FlowSnapshot
  addedNodeIds: string[]
  updatedNodeIds: string[]
  removedNodeIds: string[]
}

export interface FlowPatchDiffItem {
  kind: 'add-node' | 'update-node' | 'remove-node' | 'add-edge' | 'remove-edge'
  text: string
}

function edgeKey(from: string, to: string): string {
  return `${from}-->${to}`
}

function normalizeSymbol(text: string): string {
  return text.trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function buildSymbolResolver(nodes: readonly { id: string; label: string }[]) {
  const exactIds = new Set<string>()
  const byNormalized = new Map<string, string>()
  for (const n of nodes) {
    exactIds.add(n.id)
    const normId = normalizeSymbol(n.id)
    if (normId && !byNormalized.has(normId)) byNormalized.set(normId, n.id)
    const normLabel = normalizeSymbol(n.label)
    if (normLabel && !byNormalized.has(normLabel)) byNormalized.set(normLabel, n.id)
  }
  return (raw: string): string | null => {
    const trimmed = raw.trim()
    if (!trimmed) return null
    if (exactIds.has(trimmed)) return trimmed
    return byNormalized.get(normalizeSymbol(trimmed)) ?? null
  }
}

/**
 * Pure deterministic graph-patch validator & normalizer.
 * Enforces ONLY structural graph mathematics (zero NL regexes):
 * - Zero phantom removals/updates (every target ID exists in `flow.nodes`)
 * - Zero duplicate node IDs or self-loops (`from === to`)
 * - Referential integrity on every added edge (with pure ID/label symbol lookup)
 * - Bounded counts (<=4 addNodes, <=3 updateNodes, <=2 removeNodeIds, <=6 addEdges, <=5 removeEdges)
 * - Returns `null` if no valid effective operation remains.
 */
export function sanitizeAndValidateFlowPatch(
  flow: FlowSnapshot,
  candidate: RawFlowPatchCandidate,
  flowRevision: number,
): FlowPatch | null {
  const existingNodeIds = new Set(flow.nodes.map(n => n.id))
  const existingEdgeKeys = new Set(flow.edges.map(e => edgeKey(e.from, e.to)))
  const resolveExisting = buildSymbolResolver(flow.nodes)

  // 1. Validate removals (must exist in current graph, bounded to <=2)
  const removeNodeSet = new Set<string>()
  const removeNodeIds: string[] = []
  for (const rawId of candidate.removeNodeIds) {
    const id = resolveExisting(rawId)
    if (!id || !existingNodeIds.has(id) || removeNodeSet.has(id)) continue
    removeNodeSet.add(id)
    removeNodeIds.push(id)
    if (removeNodeIds.length >= 2) break
  }

  // 2. Validate surviving IDs and new nodes (unique IDs, non-empty labels, bounded <=4)
  const survivingNodes = flow.nodes.filter(n => !removeNodeSet.has(n.id))
  const validNodeIds = new Set<string>(survivingNodes.map(n => n.id))
  const addNodes: FlowNodeSnapshot[] = []
  for (const rawNode of candidate.addNodes) {
    const id = rawNode.id.trim().slice(0, 48)
    const label = rawNode.label.trim().slice(0, 80)
    const detail = rawNode.detail.trim().slice(0, 200)
    if (!id || !label || validNodeIds.has(id)) continue
    validNodeIds.add(id)
    addNodes.push({
      id,
      kind: rawNode.kind,
      label,
      detail: detail || label,
    })
    if (addNodes.length >= 4) break
  }

  const resolveAfterAdd = buildSymbolResolver([...survivingNodes, ...addNodes])

  // 3. Validate node updates (must target surviving existing node and change at least one field)
  const updatedIds = new Set<string>()
  const updateNodes: FlowNodeUpdate[] = []
  for (const rawUpd of candidate.updateNodes) {
    const id = resolveExisting(rawUpd.id)
    if (!id || !existingNodeIds.has(id) || removeNodeSet.has(id) || updatedIds.has(id)) continue
    const label = rawUpd.label?.trim().slice(0, 80) || null
    const detail = rawUpd.detail?.trim().slice(0, 200) || null
    const kind = rawUpd.kind ?? null
    if (!label && !detail && !kind) continue
    updatedIds.add(id)
    updateNodes.push({ id, label, detail, kind })
    if (updateNodes.length >= 3) break
  }

  // 4. Validate edge removals (must exist in current graph)
  const removedEdgeKeys = new Set<string>()
  const removeEdges: FlowEdgeRef[] = []
  for (const rawEdge of candidate.removeEdges) {
    const from = resolveExisting(rawEdge.from)
    const to = resolveExisting(rawEdge.to)
    if (!from || !to) continue
    const key = edgeKey(from, to)
    if (!existingEdgeKeys.has(key) || removedEdgeKeys.has(key)) continue
    removedEdgeKeys.add(key)
    removeEdges.push({ from, to })
    if (removeEdges.length >= 5) break
  }

  // 5. Validate added edges (no self-loops, both endpoints valid, no duplicate edges)
  const survivingEdgeKeys = new Set<string>()
  for (const e of flow.edges) {
    if (removeNodeSet.has(e.from) || removeNodeSet.has(e.to)) continue
    const key = edgeKey(e.from, e.to)
    if (removedEdgeKeys.has(key)) continue
    survivingEdgeKeys.add(key)
  }

  const addEdges: FlowEdgeSnapshot[] = []
  for (const rawEdge of candidate.addEdges) {
    const from = resolveAfterAdd(rawEdge.from)
    const to = resolveAfterAdd(rawEdge.to)
    if (!from || !to || from === to) continue
    if (!validNodeIds.has(from) || !validNodeIds.has(to)) continue
    const key = edgeKey(from, to)
    if (survivingEdgeKeys.has(key)) continue
    survivingEdgeKeys.add(key)
    addEdges.push({
      from,
      to,
      label: rawEdge.label.trim().slice(0, 60),
      animated: Boolean(rawEdge.animated),
    })
    if (addEdges.length >= 6) break
  }

  const totalOps =
    addNodes.length +
    updateNodes.length +
    removeNodeIds.length +
    addEdges.length +
    removeEdges.length
  if (totalOps === 0) return null

  const fallbackSummaryParts: string[] = []
  if (addNodes.length > 0) fallbackSummaryParts.push(`Add ${addNodes.map(n => n.label).join(', ')}`)
  if (updateNodes.length > 0) fallbackSummaryParts.push(`Update ${updateNodes.length} node(s)`)
  if (removeNodeIds.length > 0) fallbackSummaryParts.push(`Remove ${removeNodeIds.length} node(s)`)
  if (addEdges.length > 0 && addNodes.length === 0) {
    fallbackSummaryParts.push(`Connect ${addEdges.length} link(s)`)
  }
  if (removeEdges.length > 0 && addEdges.length === 0 && removeNodeIds.length === 0) {
    fallbackSummaryParts.push(`Remove ${removeEdges.length} link(s)`)
  }

  const summary =
    candidate.summary?.trim().slice(0, 240) ||
    fallbackSummaryParts.join(' & ') ||
    'Update diagram'

  return {
    flowRevision,
    summary,
    addNodes,
    updateNodes,
    removeNodeIds,
    addEdges,
    removeEdges,
  }
}

/**
 * Pure structural check: returns IDs of newly added nodes that have zero edges in the resulting graph.
 * Used to trigger one clean structural repair retry instead of dropping isolated orphan nodes onto the canvas.
 */
export function findAddedOrphanNodeIds(flow: FlowSnapshot, patch: FlowPatch): string[] {
  if (patch.addNodes.length === 0) return []
  const applied = applyFlowPatch(flow, patch)
  if (applied.flow.nodes.length <= 1) return []
  const connected = new Set<string>()
  for (const e of applied.flow.edges) {
    connected.add(e.from)
    connected.add(e.to)
  }
  return applied.addedNodeIds.filter(id => !connected.has(id))
}

/**
 * Pure structural validator for full-diagram replacement proposals (`propose_replace`).
 * Guarantees 2..8 unique nodes, 1..14 valid non-self-loop edges, and zero orphan nodes.
 */
export function sanitizeAndValidateReplaceFlow(
  candidate: RawReplaceFlowCandidate,
  flowRevision: number,
): { proposal: ReplaceFlowProposal | null; orphanIds: string[] } {
  const seenIds = new Set<string>()
  const nodes: FlowNodeSnapshot[] = []
  for (const raw of candidate.nodes) {
    const id = raw.id.trim().slice(0, 48)
    const label = raw.label.trim().slice(0, 80)
    const detail = raw.detail.trim().slice(0, 200)
    if (!id || !label || seenIds.has(id)) continue
    seenIds.add(id)
    nodes.push({ id, kind: raw.kind, label, detail: detail || label })
    if (nodes.length >= 8) break
  }
  if (nodes.length < 2) return { proposal: null, orphanIds: [] }

  const seenEdges = new Set<string>()
  const edges: FlowEdgeSnapshot[] = []
  for (const raw of candidate.edges) {
    const from = raw.from.trim()
    const to = raw.to.trim()
    if (!from || !to || from === to) continue
    if (!seenIds.has(from) || !seenIds.has(to)) continue
    const key = edgeKey(from, to)
    if (seenEdges.has(key)) continue
    seenEdges.add(key)
    edges.push({
      from,
      to,
      label: raw.label.trim().slice(0, 60),
      animated: Boolean(raw.animated),
    })
    if (edges.length >= 14) break
  }
  if (edges.length < 1) {
    return { proposal: null, orphanIds: nodes.map(n => n.id) }
  }

  const connected = new Set<string>()
  for (const e of edges) {
    connected.add(e.from)
    connected.add(e.to)
  }
  const orphanIds = nodes.map(n => n.id).filter(id => !connected.has(id))
  if (orphanIds.length > 0) {
    return { proposal: null, orphanIds }
  }

  const title = candidate.title.trim().slice(0, 100) || 'Generated Flow Diagram'
  const summary =
    candidate.summary?.trim().slice(0, 240) ||
    `Replace diagram with ${title} (${nodes.length} nodes, ${edges.length} links)`

  return {
    proposal: {
      flowRevision,
      title,
      summary,
      nodes,
      edges,
    },
    orphanIds: [],
  }
}

/**
 * Pure deterministic patch applicator. Returns a brand-new `FlowSnapshot` without mutating input.
 */
export function applyFlowPatch(flow: FlowSnapshot, patch: FlowPatch): AppliedFlowPatchResult {
  const removeNodeSet = new Set(patch.removeNodeIds)
  const updateMap = new Map(patch.updateNodes.map(u => [u.id, u]))
  const removedEdgeKeys = new Set(patch.removeEdges.map(e => edgeKey(e.from, e.to)))

  const updatedNodeIds: string[] = []
  const nextNodes: FlowNodeSnapshot[] = flow.nodes
    .filter(n => !removeNodeSet.has(n.id))
    .map(n => {
      const upd = updateMap.get(n.id)
      if (!upd) return n
      updatedNodeIds.push(n.id)
      return {
        id: n.id,
        kind: upd.kind ?? n.kind,
        label: upd.label ?? n.label,
        detail: upd.detail ?? n.detail,
      }
    })

  const existingIds = new Set(nextNodes.map(n => n.id))
  const addedNodeIds: string[] = []
  for (const node of patch.addNodes) {
    if (existingIds.has(node.id)) continue
    existingIds.add(node.id)
    addedNodeIds.push(node.id)
    nextNodes.push(node)
  }

  const nextEdges: FlowEdgeSnapshot[] = []
  const seenEdgeKeys = new Set<string>()
  for (const e of flow.edges) {
    if (removeNodeSet.has(e.from) || removeNodeSet.has(e.to)) continue
    const key = edgeKey(e.from, e.to)
    if (removedEdgeKeys.has(key) || seenEdgeKeys.has(key)) continue
    if (!existingIds.has(e.from) || !existingIds.has(e.to)) continue
    seenEdgeKeys.add(key)
    nextEdges.push(e)
  }

  for (const e of patch.addEdges) {
    if (e.from === e.to) continue
    if (!existingIds.has(e.from) || !existingIds.has(e.to)) continue
    const key = edgeKey(e.from, e.to)
    if (seenEdgeKeys.has(key)) continue
    seenEdgeKeys.add(key)
    nextEdges.push(e)
  }

  return {
    flow: { nodes: nextNodes, edges: nextEdges },
    addedNodeIds,
    updatedNodeIds,
    removedNodeIds: [...patch.removeNodeIds],
  }
}

/**
 * Formats a `FlowPatch` into concise learner-facing diff rows for the explicit Apply card.
 */
export function describeFlowPatchOps(
  patch: FlowPatch,
  flow: FlowSnapshot,
  locale: Locale,
): FlowPatchDiffItem[] {
  const labelById = new Map<string, string>()
  for (const n of flow.nodes) labelById.set(n.id, n.label)
  for (const n of patch.addNodes) labelById.set(n.id, n.label)
  const nameOf = (id: string) => labelById.get(id) ?? id

  const items: FlowPatchDiffItem[] = []
  for (const n of patch.addNodes) {
    items.push({
      kind: 'add-node',
      text: locale === 'hi' ? `+ जोड़ें: ${n.label} (${n.kind})` : `+ Add ${n.label} (${n.kind})`,
    })
  }
  for (const u of patch.updateNodes) {
    const target = nameOf(u.id)
    const nextName = u.label ? ` → ${u.label}` : ''
    items.push({
      kind: 'update-node',
      text: locale === 'hi' ? `~ अपडेट: ${target}${nextName}` : `~ Update ${target}${nextName}`,
    })
  }
  for (const id of patch.removeNodeIds) {
    items.push({
      kind: 'remove-node',
      text: locale === 'hi' ? `- हटाएँ: ${nameOf(id)}` : `- Remove ${nameOf(id)}`,
    })
  }
  for (const e of patch.addEdges) {
    const suffix = e.label ? ` (${e.label})` : ''
    items.push({
      kind: 'add-edge',
      text:
        locale === 'hi'
          ? `+ जोड़ें लिंक: ${nameOf(e.from)} → ${nameOf(e.to)}${suffix}`
          : `+ Connect ${nameOf(e.from)} → ${nameOf(e.to)}${suffix}`,
    })
  }
  for (const e of patch.removeEdges) {
    items.push({
      kind: 'remove-edge',
      text:
        locale === 'hi'
          ? `- हटाएँ लिंक: ${nameOf(e.from)} → ${nameOf(e.to)}`
          : `- Unlink ${nameOf(e.from)} → ${nameOf(e.to)}`,
    })
  }
  return items
}
