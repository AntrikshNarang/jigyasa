import { z } from 'zod'
import {
  BalanceInputSchema,
  CellInputSchema,
  FractionInputSchema,
  GrowthInputSchema,
  MOLECULES,
  MoleculeInputSchema,
  MotionInputSchema,
  REACTIONS,
  TaxSlabInputSchema,
  TriangleInputSchema,
} from './calculators.ts'
import type { BilingualText } from '../contracts/index.ts'

// ============================================================================
// Expanded Generic Component Palette (Cloud + Science/CS + Generic Boxes)
// Shared by the Open Architecture Sandbox AND Runtime Mini-Agent Graphs
// ============================================================================

export const GenericNodeKindSchema = z.enum([
  // System design & cloud architecture (11)
  'client',
  'cdn',
  'balancer',
  'gateway',
  'server',
  'cache',
  'queue',
  'database',
  'worker',
  'storage',
  'service',
  // General science, CS, math & process flows (6)
  'input',
  'process',
  'stage',
  'decision',
  'output',
  'entity',
  // Generic freeform canvas blocks (3)
  'note',
  'group',
  'event',
])
export type GenericNodeKind = z.infer<typeof GenericNodeKindSchema>

export interface GenericPaletteItem {
  kind: GenericNodeKind
  category: 'cloud' | 'concept' | 'generic'
  label: BilingualText
  defaultSubtitle: string
  accent: 'signal' | 'healthy' | 'mentor' | 'pending' | 'neutral'
}

export const GENERIC_PALETTE: readonly GenericPaletteItem[] = [
  // Cloud & System Design
  { kind: 'client', category: 'cloud', label: { en: 'Client / User', hi: 'क्लाइंट / यूज़र' }, defaultSubtitle: 'Browser / App', accent: 'signal' },
  { kind: 'cdn', category: 'cloud', label: { en: 'CDN / Edge', hi: 'CDN / एज' }, defaultSubtitle: 'Static & video cache', accent: 'healthy' },
  { kind: 'balancer', category: 'cloud', label: { en: 'Load Balancer', hi: 'लोड बैलेंसर' }, defaultSubtitle: 'Routes traffic', accent: 'signal' },
  { kind: 'gateway', category: 'cloud', label: { en: 'API Gateway', hi: 'API गेटवे' }, defaultSubtitle: 'Auth & rate limit', accent: 'mentor' },
  { kind: 'server', category: 'cloud', label: { en: 'Server / VPS', hi: 'सर्वर / VPS' }, defaultSubtitle: 'App compute', accent: 'healthy' },
  { kind: 'cache', category: 'cloud', label: { en: 'Cache (Redis)', hi: 'कैश (Redis)' }, defaultSubtitle: 'Low-latency reads', accent: 'pending' },
  { kind: 'queue', category: 'cloud', label: { en: 'Message Queue', hi: 'मैसेज क्यू' }, defaultSubtitle: 'Async buffer', accent: 'mentor' },
  { kind: 'worker', category: 'cloud', label: { en: 'Async Worker', hi: 'बैकग्राउंड वर्कर' }, defaultSubtitle: 'Transcode / jobs', accent: 'pending' },
  { kind: 'database', category: 'cloud', label: { en: 'Database', hi: 'डेटाबेस' }, defaultSubtitle: 'Persistent SQL/NoSQL', accent: 'healthy' },
  { kind: 'storage', category: 'cloud', label: { en: 'Object Storage', hi: 'ऑब्जेक्ट स्टोरेज' }, defaultSubtitle: 'Blobs / media (S3)', accent: 'neutral' },
  { kind: 'service', category: 'cloud', label: { en: 'Microservice', hi: 'माइक्रोसर्विस' }, defaultSubtitle: 'Domain logic', accent: 'mentor' },
  // Science, CS & Concept Flows
  { kind: 'input', category: 'concept', label: { en: 'Input / Source', hi: 'इनपुट / स्रोत' }, defaultSubtitle: 'Starting trigger', accent: 'signal' },
  { kind: 'process', category: 'concept', label: { en: 'Process / Step', hi: 'प्रक्रिया / चरण' }, defaultSubtitle: 'Transforms data/matter', accent: 'healthy' },
  { kind: 'stage', category: 'concept', label: { en: 'Stage / Organ', hi: 'चरण / भाग' }, defaultSubtitle: 'Key phase', accent: 'mentor' },
  { kind: 'decision', category: 'concept', label: { en: 'Decision / Check', hi: 'निर्णय / जाँच' }, defaultSubtitle: 'If / branch', accent: 'pending' },
  { kind: 'output', category: 'concept', label: { en: 'Output / Result', hi: 'आउटपुट / परिणाम' }, defaultSubtitle: 'Final product', accent: 'healthy' },
  { kind: 'entity', category: 'concept', label: { en: 'Concept / Entity', hi: 'तत्व / इकाई' }, defaultSubtitle: 'General node', accent: 'neutral' },
  // Generic Eraser-style Blocks
  { kind: 'note', category: 'generic', label: { en: 'Generic Box / Note', hi: 'सामान्य बॉक्स / नोट' }, defaultSubtitle: 'Any idea or annotation', accent: 'neutral' },
  { kind: 'group', category: 'generic', label: { en: 'Module / Subsystem', hi: 'मॉड्यूल / समूह' }, defaultSubtitle: 'Logical boundary', accent: 'mentor' },
  { kind: 'event', category: 'generic', label: { en: 'Event / Signal', hi: 'इवेंट / सिग्नल' }, defaultSubtitle: 'Webhook / trigger', accent: 'signal' },
] as const

// ============================================================================
// Runtime Mini-Agent Structured Lesson Schema (Zod 4, strict JSON-Schema safe)
// Note: `correctConcept` and `correctOptionId` intentionally precede `options`
// so autoregressive generation commits to the true answer BEFORE writing distractors.
// ============================================================================

export const InteractiveFlowNodeSchema = z.strictObject({
  id: z.string().min(1).max(32),
  kind: GenericNodeKindSchema,
  label: z.string().min(1).max(80),
  detail: z.string().min(1).max(200),
})

export const InteractiveFlowEdgeSchema = z.strictObject({
  from: z.string().min(1).max(32),
  to: z.string().min(1).max(32),
  label: z.string().max(60),
  animated: z.boolean(),
})

export const InteractiveFlowStepSchema = z.strictObject({
  activeNodeId: z.string().min(1).max(32),
  caption: z.string().min(1).max(260),
})

export const InteractiveFlowSchema = z.strictObject({
  nodes: z.array(InteractiveFlowNodeSchema).min(3).max(9),
  edges: z.array(InteractiveFlowEdgeSchema).min(2).max(14),
  steps: z.array(InteractiveFlowStepSchema).min(2).max(7),
})
export type InteractiveFlow = z.infer<typeof InteractiveFlowSchema>

export const DiagnosticMcqOptionSchema = z.strictObject({
  id: z.enum(['A', 'B', 'C', 'D']),
  label: z.string().min(1).max(260),
  feedback: z.string().min(1).max(360),
})

export const DiagnosticMcqSchema = z.strictObject({
  question: z.string().min(8).max(320),
  correctConcept: z.string().min(4).max(220),
  correctOptionId: z.enum(['A', 'B', 'C', 'D']),
  options: z.array(DiagnosticMcqOptionSchema).min(3).max(4),
  hint: z.string().min(4).max(260),
})
export type DiagnosticMcq = z.infer<typeof DiagnosticMcqSchema>

export const EquationStepSchema = z.strictObject({
  operationLabel: z.string().min(2).max(90),
  expressionLatex: z.string().min(1).max(160),
  explanation: z.string().min(4).max(240),
})
export type EquationStep = z.infer<typeof EquationStepSchema>

export const RuntimeVisualKindSchema = z.enum([
  'interactive-flow',
  'equation-steps',
  'fraction',
  'triangle',
  'motion',
  'cell',
  'growth',
  'slab',
  'balance',
  'molecule',
  'concept-only',
])
export type RuntimeVisualKind = z.infer<typeof RuntimeVisualKindSchema>

/**
 * Flat nullable parameter bag for specialized verified skills so strict JSON Schema
 * (`additionalProperties: false`, all keys required) works cleanly with Sarvam-105B.
 */
export const SpecializedSkillParamsSchema = z.strictObject({
  numerator: z.number().int().nullable(),
  denominator: z.number().int().nullable(),
  splitFactor: z.number().int().nullable(),
  base: z.number().nullable(),
  height: z.number().nullable(),
  speed: z.number().nullable(),
  unit: z.enum(['m/s', 'km/h']).nullable(),
  durationSeconds: z.number().int().nullable(),
  selectedOrganelle: z.enum(['mitochondrion', 'nucleus', 'ribosome', 'membrane']).nullable(),
  principalInr: z.number().nullable(),
  annualRatePercent: z.number().nullable(),
  years: z.number().int().nullable(),
  taxableIncomeInr: z.number().nullable(),
  reactionId: z.enum(['water', 'ammonia', 'iron-oxide', 'aluminium-chloride']).nullable(),
  moleculeId: z.enum(['ethanol', 'benzene', 'acetic-acid', 'acetone', 'methanol', 'propane']).nullable(),
})
export type SpecializedSkillParams = z.infer<typeof SpecializedSkillParamsSchema>

export const RuntimeLessonSchema = z.strictObject({
  title: z.string().min(3).max(140),
  subject: z.string().min(2).max(60),
  summary: z.string().min(10).max(420),
  keyTakeaway: z.string().min(8).max(360),
  visualKind: RuntimeVisualKindSchema,
  flow: InteractiveFlowSchema.nullable(),
  equationSteps: z.array(EquationStepSchema).min(2).max(6).nullable(),
  skillParams: SpecializedSkillParamsSchema.nullable(),
  equationLatex: z.string().max(180).nullable(),
  mcq: DiagnosticMcqSchema,
  socraticQuestion: z.string().min(10).max(320),
})
export type RuntimeLesson = z.infer<typeof RuntimeLessonSchema>

export const FollowUpEvaluationSchema = z.strictObject({
  verdict: z.enum(['correct', 'partial', 'misconception', 'unsure']),
  diagnosis: z.string().min(8).max(360),
  deltaHint: z.string().min(4).max(280),
  followUpQuestion: z.string().min(8).max(280),
})
export type FollowUpEvaluation = z.infer<typeof FollowUpEvaluationSchema>

// ============================================================================
// Deterministic Post-LLM Semantic Verifier (Zero AI Trust)
// ============================================================================

export interface RuntimeVerificationResult {
  valid: boolean
  issues: string[]
  extractedSkillInput: Record<string, unknown> | null
}

export function verifyRuntimeLesson(
  lesson: RuntimeLesson,
): RuntimeVerificationResult {
  const issues: string[] = []
  let extractedSkillInput: Record<string, unknown> | null = null

  // 0. Structural prompt-leak & broken-JSON artifact check (no NL intent/language regexes!)
  const allStrings = [
    lesson.title,
    lesson.summary,
    lesson.keyTakeaway,
    lesson.mcq.question,
    lesson.mcq.correctConcept,
    lesson.mcq.hint,
    lesson.socraticQuestion,
    ...lesson.mcq.options.flatMap(o => [o.label, o.feedback]),
  ]
  for (const s of allStrings) {
    const low = s.toLowerCase()
    if (
      low.includes('system prompt') ||
      low.includes('you are now jigyasa') ||
      low.includes("','socraticquestion'") ||
      low.includes('","socraticquestion"')
    ) {
      issues.push('Model output leaked prompt instructions or malformed JSON fragment')
      break
    }
  }

  // 1. MCQ integrity & structural anti-leak check
  const optionIds = new Set(lesson.mcq.options.map(o => o.id))
  if (optionIds.size !== lesson.mcq.options.length) {
    issues.push('Duplicate MCQ option IDs')
  }
  if (!optionIds.has(lesson.mcq.correctOptionId)) {
    issues.push(`MCQ correctOptionId "${lesson.mcq.correctOptionId}" missing from options`)
  }
  const correctOpt = lesson.mcq.options.find(o => o.id === lesson.mcq.correctOptionId)
  if (correctOpt) {
    const qNorm = lesson.mcq.question.toLowerCase()
    const optNorm = correctOpt.label.trim().toLowerCase()
    if (optNorm.length >= 16 && qNorm.includes(optNorm)) {
      issues.push('MCQ question leaks exact correct option wording')
    }
    const hintNorm = lesson.mcq.hint.toLowerCase()
    if (
      hintNorm.includes(`option ${correctOpt.id.toLowerCase()}`) ||
      hintNorm.includes(`answer is ${correctOpt.id.toLowerCase()}`)
    ) {
      issues.push('MCQ hint explicitly reveals correct option letter')
    }
    const fbNorm = correctOpt.feedback.trim().toLowerCase()
    if (/^(wrong|incorrect|no[,.\s]|गलत|नहीं)/.test(fbNorm)) {
      issues.push('Correct MCQ option feedback contradicts itself by saying Wrong/Incorrect')
    }
  }
  for (const opt of lesson.mcq.options) {
    if (opt.id !== lesson.mcq.correctOptionId) {
      const wrongFb = opt.feedback.trim().toLowerCase()
      if (/^(correct|bilkul sahi|exactly right|spot on|सही उत्तर|बिल्कुल सही)[!.,\s]/i.test(wrongFb)) {
        issues.push(`Incorrect MCQ option ${opt.id} feedback contradicts itself by affirming correctness`)
      }
    }
    if (/[,:]$/.test(opt.feedback.trim())) {
      issues.push(`Option ${opt.id} feedback appears truncated mid-sentence`)
    }
    if (/^(correct|incorrect|wrong|सही|गलत)\s*[:\-–]/i.test(opt.label.trim())) {
      issues.push(`Option ${opt.id} label leaks answer prefix ("${opt.label.slice(0, 18)}")`)
    }
    if (opt.label.trim().length < 2) {
      issues.push(`Option ${opt.id} label is unexpectedly short ("${opt.label}")`)
    }
  }

  // 2. Visual primitive checks
  if (lesson.visualKind === 'interactive-flow') {
    if (!lesson.flow) {
      issues.push('visualKind is interactive-flow but flow payload is null')
    } else {
      const ids = new Set(lesson.flow.nodes.map(n => n.id))
      if (ids.size !== lesson.flow.nodes.length) {
        issues.push('Duplicate node IDs in interactive-flow')
      }
      const connected = new Set<string>()
      for (const edge of lesson.flow.edges) {
        if (!ids.has(edge.from) || !ids.has(edge.to)) {
          issues.push(`Edge ${edge.from}->${edge.to} references missing node`)
        }
        if (edge.from === edge.to) {
          issues.push(`Self-loop edge on node ${edge.from}`)
        }
        connected.add(edge.from)
        connected.add(edge.to)
      }
      for (const node of lesson.flow.nodes) {
        if (!connected.has(node.id)) {
          issues.push(`Orphan node "${node.id}" has no edges`)
        }
      }
      for (const step of lesson.flow.steps) {
        if (!ids.has(step.activeNodeId)) {
          issues.push(`Walkthrough step references unknown node "${step.activeNodeId}"`)
        }
      }
    }
  } else if (lesson.visualKind === 'equation-steps') {
    if (!lesson.equationSteps || lesson.equationSteps.length < 2) {
      issues.push('visualKind is equation-steps but equationSteps is missing or has <2 steps')
    }
  } else if (lesson.visualKind !== 'concept-only') {
    const p = lesson.skillParams
    if (!p) {
      issues.push(`visualKind "${lesson.visualKind}" requires non-null skillParams`)
    } else {
      switch (lesson.visualKind) {
        case 'fraction': {
          const parsed = FractionInputSchema.safeParse({
            numerator: p.numerator,
            denominator: p.denominator,
            splitFactor: p.splitFactor,
          })
          if (!parsed.success) issues.push(`Invalid fraction params: ${parsed.error.issues[0]?.message}`)
          else extractedSkillInput = parsed.data
          break
        }
        case 'triangle': {
          const parsed = TriangleInputSchema.safeParse({ base: p.base, height: p.height })
          if (!parsed.success) issues.push(`Invalid triangle params: ${parsed.error.issues[0]?.message}`)
          else extractedSkillInput = parsed.data
          break
        }
        case 'motion': {
          const parsed = MotionInputSchema.safeParse({
            speed: p.speed,
            unit: p.unit,
            durationSeconds: p.durationSeconds,
          })
          if (!parsed.success) issues.push(`Invalid motion params: ${parsed.error.issues[0]?.message}`)
          else extractedSkillInput = parsed.data
          break
        }
        case 'cell': {
          const parsed = CellInputSchema.safeParse({ selectedOrganelle: p.selectedOrganelle })
          if (!parsed.success) issues.push(`Invalid cell params: ${parsed.error.issues[0]?.message}`)
          else extractedSkillInput = parsed.data
          break
        }
        case 'growth': {
          const parsed = GrowthInputSchema.safeParse({
            principalInr: p.principalInr,
            annualRatePercent: p.annualRatePercent,
            years: p.years,
          })
          if (!parsed.success) issues.push(`Invalid growth params: ${parsed.error.issues[0]?.message}`)
          else extractedSkillInput = parsed.data
          break
        }
        case 'slab': {
          const parsed = TaxSlabInputSchema.safeParse({ taxableIncomeInr: p.taxableIncomeInr })
          if (!parsed.success) issues.push(`Invalid tax slab params: ${parsed.error.issues[0]?.message}`)
          else extractedSkillInput = parsed.data
          break
        }
        case 'balance': {
          const parsed = BalanceInputSchema.safeParse({ reactionId: p.reactionId })
          if (!parsed.success || !REACTIONS.some(r => r.id === p.reactionId)) {
            issues.push(`Invalid reactionId: ${String(p.reactionId)}`)
          } else {
            extractedSkillInput = parsed.data
          }
          break
        }
        case 'molecule': {
          const parsed = MoleculeInputSchema.safeParse({ moleculeId: p.moleculeId })
          if (!parsed.success || !MOLECULES.some(m => m.id === p.moleculeId)) {
            issues.push(`Invalid moleculeId: ${String(p.moleculeId)}`)
          } else {
            extractedSkillInput = parsed.data
          }
          break
        }
      }
    }
  }

  return { valid: issues.length === 0, issues, extractedSkillInput }
}

/**
 * Computes topological layer indices for a directed graph (cycle-safe Kahn's algorithm).
 */
export function computeFlowLayers(flow: InteractiveFlow): Map<string, number> {
  const inDegree = new Map<string, number>()
  const adj = new Map<string, string[]>()
  for (const n of flow.nodes) {
    inDegree.set(n.id, 0)
    adj.set(n.id, [])
  }
  for (const e of flow.edges) {
    if (adj.has(e.from) && inDegree.has(e.to)) {
      adj.get(e.from)!.push(e.to)
      inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1)
    }
  }

  const layer = new Map<string, number>()
  const queue: string[] = []
  for (const n of flow.nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id)
      layer.set(n.id, 0)
    }
  }
  if (queue.length === 0 && flow.nodes.length > 0) {
    queue.push(flow.nodes[0].id)
    layer.set(flow.nodes[0].id, 0)
  }

  let head = 0
  while (head < queue.length) {
    const curr = queue[head++]
    const currLayer = layer.get(curr) ?? 0
    for (const nxt of adj.get(curr) ?? []) {
      const nextDeg = (inDegree.get(nxt) ?? 1) - 1
      inDegree.set(nxt, nextDeg)
      layer.set(nxt, Math.max(layer.get(nxt) ?? 0, currLayer + 1))
      if (nextDeg === 0) queue.push(nxt)
    }
  }

  let maxLayer = 0
  for (const l of layer.values()) maxLayer = Math.max(maxLayer, l)
  for (const n of flow.nodes) {
    if (!layer.has(n.id)) {
      maxLayer += 1
      layer.set(n.id, maxLayer)
    }
  }
  return layer
}

/**
 * Aligns walkthrough steps monotonically with topological visual columns ONLY for acyclic DAGs.
 * When a graph contains a retry/feedback cycle (e.g. payment rollback or auth retry loop),
 * preserves the LLM's authored sequential step order so final stages are never scrambled ahead of cycles.
 */
export function alignFlowStepsTopologically(flow: InteractiveFlow): InteractiveFlow {
  // Detect cycles via Kahn's algorithm remaining inDegree
  const inDegree = new Map<string, number>()
  const adj = new Map<string, string[]>()
  for (const n of flow.nodes) {
    inDegree.set(n.id, 0)
    adj.set(n.id, [])
  }
  for (const e of flow.edges) {
    if (adj.has(e.from) && inDegree.has(e.to)) {
      adj.get(e.from)!.push(e.to)
      inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1)
    }
  }
  const queue: string[] = []
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id)
  }
  let visited = 0
  for (let i = 0; i < queue.length; i++) {
    visited++
    for (const nxt of adj.get(queue[i]) ?? []) {
      const nextDeg = (inDegree.get(nxt) ?? 1) - 1
      inDegree.set(nxt, nextDeg)
      if (nextDeg === 0) queue.push(nxt)
    }
  }
  const hasCycle = visited < flow.nodes.length
  if (hasCycle) {
    return flow
  }

  const layers = computeFlowLayers(flow)
  const sortedSteps = flow.steps
    .map((step, originalIndex) => ({
      step,
      originalIndex,
      col: layers.get(step.activeNodeId) ?? originalIndex,
    }))
    .sort((a, b) => (a.col !== b.col ? a.col - b.col : a.originalIndex - b.originalIndex))
    .map(entry => entry.step)

  return { ...flow, steps: sortedSteps }
}

/**
 * Deterministic client-side topological column layout for LLM-generated interactive flows.
 * Guarantees clean spacing without ever trusting LLM-invented pixel coordinates.
 */
export function computeAutoFlowPositions(
  flow: InteractiveFlow,
  orientation: 'horizontal' | 'vertical' = 'horizontal',
): Record<string, { x: number; y: number }> {
  const layer = computeFlowLayers(flow)

  const groups = new Map<number, string[]>()
  for (const n of flow.nodes) {
    const l = layer.get(n.id) ?? 0
    const list = groups.get(l) ?? []
    list.push(n.id)
    groups.set(l, list)
  }

  const positions: Record<string, { x: number; y: number }> = {}
  for (const [l, ids] of groups.entries()) {
    ids.forEach((id, idx) => {
      if (orientation === 'horizontal') {
        const yOffset = (idx - (ids.length - 1) / 2) * 140
        positions[id] = { x: 24 + l * 296, y: 150 + yOffset }
      } else {
        const xOffset = (idx - (ids.length - 1) / 2) * 210
        positions[id] = { x: 180 + xOffset, y: 24 + l * 140 }
      }
    })
  }
  return positions
}

/**
 * Computes a focused 3-node camera neighborhood around `activeNodeId` so guided flow diagrams
 * zoom in to readable size while keeping immediate context (previous/next steps or connected
 * neighbors) in frame. If the graph has <= `maxNodes` nodes, returns all node IDs.
 */
export function getStepFocusNodeIds(
  flow: InteractiveFlow,
  activeNodeId: string | undefined,
  maxNodes = 3,
): string[] {
  const validIds = new Set(flow.nodes.map(n => n.id))
  if (flow.nodes.length <= maxNodes) {
    return flow.nodes.map(n => n.id)
  }

  const center =
    (activeNodeId && validIds.has(activeNodeId) ? activeNodeId : null) ??
    flow.steps.find(s => validIds.has(s.activeNodeId))?.activeNodeId ??
    flow.nodes[0]?.id

  if (!center) return []

  const chosen: string[] = [center]
  const add = (id: string | undefined) => {
    if (!id || !validIds.has(id) || chosen.includes(id) || chosen.length >= maxNodes) return
    chosen.push(id)
  }

  const stepNodes = flow.steps.map(s => s.activeNodeId).filter(id => validIds.has(id))
  const stepIdx = stepNodes.indexOf(center)

  if (stepIdx === 0) {
    // Opening step: frame the first 3 steps forward so the learner sees where the flow starts.
    add(stepNodes[1])
    add(stepNodes[2])
  } else if (stepIdx > 0 && stepIdx === stepNodes.length - 1) {
    // Final step: frame the closing 3 steps leading into the destination.
    add(stepNodes[stepIdx - 1])
    add(stepNodes[stepIdx - 2])
  } else if (stepIdx > 0) {
    // Middle step: frame previous -> active -> next for continuous spatial orientation.
    add(stepNodes[stepIdx - 1])
    add(stepNodes[stepIdx + 1])
  }

  // Backfill with direct graph neighbors (outgoing first, then incoming)
  for (const e of flow.edges) {
    if (e.from === center) add(e.to)
  }
  for (const e of flow.edges) {
    if (e.to === center) add(e.from)
  }
  // Final fallback: nearest nodes in flow order
  for (const n of flow.nodes) {
    add(n.id)
  }

  return chosen
}
