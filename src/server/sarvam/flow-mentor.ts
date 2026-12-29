// Server-only Generic Multi-Domain Flow Mentor backed by a Two-Stage LLM Decision Router
// -> Dedicated Small-Schema Executor (`sarvam-105b`, winning D3 architecture from our
// 15-case 8-domain A/B/C/D ablation: docs/evidence/agent-ablation-eval.json).
//
// ZERO natural-language regexes! All semantic routing, negation understanding, language
// matching, and self-correction resolution are performed by Stage 1's LLM Decision Router;
// deterministic code enforces ONLY pure structural/graph invariants and monotonic revisions.

import { z } from 'zod'
import {
  FlowEdgeRefSchema,
  FlowEdgeSnapshotSchema,
  FlowMentorRequestSchema,
  FlowMentorResponseSchema,
  FlowNodeSnapshotSchema,
  FlowNodeUpdateSchema,
  toStrictJsonSchema,
  type FlowMentorRequest,
  type FlowMentorResponse,
  type FlowPatch,
  type PaidGateErrorCode,
  type ReplaceFlowProposal,
} from '../../learning/contracts/index.ts'
import {
  findAddedOrphanNodeIds,
  sanitizeAndValidateFlowPatch,
  sanitizeAndValidateReplaceFlow,
} from '../../learning/flow-patch.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import { estimateMentorInr } from './mentor.ts'
import {
  SarvamTransportError,
  type SarvamTransport,
  type SarvamUsage,
} from './transport.ts'

export const FLOW_MENTOR_PROMPT_VERSION = 'flow-mentor-v2-router'

// ============================================================================
// Stage 1: Flat Non-Nullable Decision Router Schema (avoids xgrammar null stalls)
// ============================================================================

export const FlowRouterOutputSchema = z.strictObject({
  rationale: z.string().max(240),
  cleanFinalRequest: z.string().max(260),
  route: z.enum(['respond', 'patch_flow', 'replace_flow', 'clarify']),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  isOffTopicOrForbidChange: z.boolean(),
  highlightNodeIds: z.array(z.string().max(48)).max(3),
  clarificationQuestion: z.string().max(180),
  clarificationChoices: z.array(z.string().max(60)).max(4),
})
export type FlowRouterOutput = z.infer<typeof FlowRouterOutputSchema>

// ============================================================================
// Stage 2: Dedicated Focused Executor Schemas (one tiny schema per route)
// ============================================================================

export const RespondExecOutputSchema = z.strictObject({
  caption: z.string().min(4).max(320),
  explanation: z.string().min(4).max(520),
  equationLatex: z.string().max(240).nullable(),
})
export type RespondExecOutput = z.infer<typeof RespondExecOutputSchema>

export const PatchExecOutputSchema = z.strictObject({
  caption: z.string().min(4).max(320),
  explanation: z.string().min(4).max(480),
  patchSummary: z.string().min(3).max(180),
  addNodes: z.array(FlowNodeSnapshotSchema).max(4),
  updateNodes: z.array(FlowNodeUpdateSchema).max(3),
  removeNodeIds: z.array(z.string().min(1).max(48)).max(2),
  addEdges: z.array(FlowEdgeSnapshotSchema).max(6),
  removeEdges: z.array(FlowEdgeRefSchema).max(5),
})
export type PatchExecOutput = z.infer<typeof PatchExecOutputSchema>

export const ReplaceExecOutputSchema = z.strictObject({
  caption: z.string().min(4).max(320),
  explanation: z.string().min(4).max(480),
  title: z.string().min(2).max(100),
  nodes: z.array(FlowNodeSnapshotSchema).min(2).max(8),
  edges: z.array(FlowEdgeSnapshotSchema).min(1).max(14),
})
export type ReplaceExecOutput = z.infer<typeof ReplaceExecOutputSchema>

function stripSchemaKeyword(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripSchemaKeyword)
  if (!node || typeof node !== 'object') return node
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === '$schema') continue
    out[k] = stripSchemaKeyword(v)
  }
  return out
}

// Loose server-side parsers: keep compact `maxLength` in JSON Schema sent to xgrammar,
// while accepting slightly longer valid strings and trimming cleanly in `buildValidatedFlowMentorResponse`
// so a 340-char helpful caption NEVER throws `INVALID_MODEL_OUTPUT`.
const FlowRouterParseSchema = z.object({
  rationale: z.string(),
  cleanFinalRequest: z.string(),
  route: z.enum(['respond', 'patch_flow', 'replace_flow', 'clarify']),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  isOffTopicOrForbidChange: z.boolean(),
  highlightNodeIds: z.array(z.string()),
  clarificationQuestion: z.string(),
  clarificationChoices: z.array(z.string()),
})

const RespondExecParseSchema = z.object({
  caption: z.string(),
  explanation: z.string(),
  equationLatex: z.string().nullable(),
})

const LooseNodeSchema = z.object({
  id: z.string().min(1),
  kind: FlowNodeSnapshotSchema.shape.kind,
  label: z.string().min(1),
  detail: z.string(),
})

const LooseUpdateSchema = z.object({
  id: z.string().min(1),
  label: z.string().nullable(),
  detail: z.string().nullable(),
  kind: FlowNodeSnapshotSchema.shape.kind.nullable(),
})

const LooseEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string(),
  animated: z.boolean(),
})

const PatchExecParseSchema = z.object({
  caption: z.string(),
  explanation: z.string(),
  patchSummary: z.string(),
  addNodes: z.array(LooseNodeSchema),
  updateNodes: z.array(LooseUpdateSchema),
  removeNodeIds: z.array(z.string()),
  addEdges: z.array(LooseEdgeSchema),
  removeEdges: z.array(z.object({ from: z.string(), to: z.string() })),
})

const ReplaceExecParseSchema = z.object({
  caption: z.string(),
  explanation: z.string(),
  title: z.string(),
  nodes: z.array(LooseNodeSchema),
  edges: z.array(LooseEdgeSchema),
})

const ROUTER_JSON_SCHEMA = stripSchemaKeyword(
  toStrictJsonSchema(FlowRouterOutputSchema),
) as Record<string, unknown>
const RESPOND_JSON_SCHEMA = stripSchemaKeyword(
  toStrictJsonSchema(RespondExecOutputSchema),
) as Record<string, unknown>
const PATCH_JSON_SCHEMA = stripSchemaKeyword(
  toStrictJsonSchema(PatchExecOutputSchema),
) as Record<string, unknown>
const REPLACE_JSON_SCHEMA = stripSchemaKeyword(
  toStrictJsonSchema(ReplaceExecOutputSchema),
) as Record<string, unknown>

export const FLOW_ROUTER_SYSTEM_PROMPT = [
  'You are the semantic decision router for Jigyasa, a general multi-domain interactive tutor and diagram mentor.',
  'Classify the learner’s FINAL intent from their message, optional conversation history, current `flow` (`nodes`, `edges`), and optional `selectedNodeId`.',
  'Return ONE strict JSON object. No Markdown or prose outside JSON.',
  '',
  'ROUTES:',
  '- `respond`: learner asks a conceptual/explanation question, math/formula derivation (even if the canvas is empty!), forbids changing the diagram ("don’t delete X", "keep Y untouched"), OR makes an unsafe/harmful/off-topic request.',
  '  • Set `isOffTopicOrForbidChange: true` ONLY when the learner forbids diagram changes or makes an unsafe/off-topic request; set `highlightNodeIds: []` in that case.',
  '  • For genuine conceptual questions about existing nodes on the diagram, put the 1..2 directly relevant existing `flow.nodes[].id` values in `highlightNodeIds`.',
  '- `patch_flow`: learner’s FINAL intent is to add, insert, connect, rename, update, or remove part of the CURRENT non-empty diagram — INCLUDING hypothetical "what if we add/insert/remove X?" questions so the learner gets both an explanation and an optional Apply preview.',
  '  • Questions like "why doesn’t X happen? Also add Y", "don’t just explain, add Y", or self-corrections ending in a clear edit ("delete A, wait no keep B and add C") ARE `patch_flow`!',
  '  • If `selectedNodeId` is non-null and learner says "rename this" / "update this" / "remove this", route to `patch_flow`.',
  '- `replace_flow`: learner wants to SCRAP/REPLACE the current diagram with a different domain or different perspective ("show X instead of Y", "forget this, draw Z"), OR asks to build a brand-new flow on an EMPTY canvas (`flow.nodes` is empty). Set `highlightNodeIds: []`.',
  '- `clarify`: learner asks to edit/delete using an ambiguous pronoun ("delete it", "remove that", "usko hata do") when `selectedNodeId` is null and no existing node is named. Set `highlightNodeIds: []`, provide `clarificationQuestion` + `clarificationChoices` (2..4 real labels from `flow.nodes`). Otherwise set `clarificationQuestion: ""` and `clarificationChoices: []`.',
  '',
  'CLEAN FINAL REQUEST (`cleanFinalRequest`): Restate ONLY the learner’s final net goal in 1 crisp sentence after discarding any cancelled/corrected-away instructions ("delete A, wait no, keep B and just add C" -> "Add C connected to B; do NOT delete any existing nodes!") and resolving `selectedNodeId` when present.',
  '',
  'LANGUAGE (`replyLanguage`): Determine `replyLanguage` from `question` FIRST (ignore UI `locale` whenever `question` itself gives a language cue!). If `question` asks "in Hinglish" OR mixes Roman-script Hindi grammar words ("hai, karo, samjhao, kaise, kya, mat, aur, mein, yaar, bhai"), ALWAYS set `replyLanguage: "hinglish"`. If `question` uses Devanagari script or asks "in Hindi", set `"hi"`. Otherwise set `"en"` (falling back to `locale` only if ambiguous).',
].join('\n')

const RESPOND_SYSTEM_PROMPT = [
  'You are Jigyasa, a clear multi-domain interactive tutor. Return ONE strict JSON object.',
  '- Answer ALL parts of the learner’s message accurately and concisely in full complete sentences (never ellipsis `"..."`).',
  '- If `isOffTopicOrForbidChange` is true and the user forbade changing the diagram, warmly confirm the diagram stays untouched.',
  '- If the request is unsafe/harmful, politely decline in one clear sentence.',
  '- Whenever the question involves ANY math equation, algebraic solution, physics formula, or chemical reaction (even on an empty canvas), ALWAYS populate `equationLatex` (non-null valid KaTeX LaTeX) and explain clearly. Otherwise set `equationLatex: null`. Never say "there is nothing on the graph".',
].join('\n')

const PATCH_SYSTEM_PROMPT = [
  'You are Jigyasa’s diagram patch executor. Execute ONLY `cleanFinalRequest` on `flow`. Return ONE strict JSON object.',
  'Supported node kinds: client, cdn, balancer, gateway, server, cache, queue, database, worker, storage, service, input, process, stage, decision, output, entity, note, group, event.',
  'STRICT RULES:',
  '1. Execute ONLY `cleanFinalRequest` — NEVER execute cancelled/discarded deletions or edits from earlier in the user’s message!',
  '2. Answer ANY conceptual question in `caption` + `explanation` in full complete sentences (never `"..."`).',
  '3. Reuse/update existing nodes (`updateNodes`) when modifying an existing role — NEVER duplicate an existing node or invent unsolicited extra nodes on a rename/update (`addNodes: []`).',
  '4. ZERO ORPHAN NODES: Every node in `addNodes` MUST have at least one edge in `addEdges` connecting it to the graph using exact existing node `id` strings from `flow.nodes`!',
  '5. When inserting X between Y and Z, add `removeEdges: [{from: Y, to: Z}]` (if Y->Z exists) and `addEdges: [{from: Y, to: X}, {from: X, to: Z}]`.',
].join('\n')

const REPLACE_SYSTEM_PROMPT = [
  'You are Jigyasa’s diagram generator. Build a brand-new, clean, self-contained flow diagram matching `cleanFinalRequest`. Return ONE strict JSON object.',
  'Supported node kinds: client, cdn, balancer, gateway, server, cache, queue, database, worker, storage, service, input, process, stage, decision, output, entity, note, group, event.',
  'STRICT RULES:',
  '1. Create 3..7 well-named nodes with unique short lowercase IDs and 2..10 directed edges.',
  '2. ZERO ORPHAN NODES & ZERO SELF-LOOPS: Every node MUST participate in at least one valid edge (`from` and `to` in `nodes`, `from !== to`).',
  '3. Write crisp, complete sentences in `caption` and `explanation` (never `"..."`).',
].join('\n')

function buildLanguageDirective(lang: 'en' | 'hi' | 'hinglish'): string {
  if (lang === 'hinglish') {
    return 'MANDATORY OUTPUT LANGUAGE (HINGLISH): Write EVERY sentence of `caption` and `explanation` in natural conversational Hinglish (Roman-script Hindi grammar like "hai, hota hai, karta hai, mein, ko, ke, aur" mixed with standard English technical nouns). Do NOT write English-only prose!'
  }
  if (lang === 'hi') {
    return 'MANDATORY OUTPUT LANGUAGE (HINDI): Write `caption` and `explanation` in clear, natural Hindi (Devanagari script, keeping standard English technical identifiers readable).'
  }
  return 'OUTPUT LANGUAGE: Write `caption` and `explanation` in crisp, clear English.'
}

// ============================================================================
// Pure Structural Sanity Checks (ZERO NL regexes!)
// ============================================================================

export function isSubstantiveText(text: string | null | undefined): boolean {
  if (!text) return false
  const trimmed = text.trim()
  if (/^\.{2,}.*\.{2,}$/.test(trimmed)) return false
  if (/^<[^<>]{1,32}>$/.test(trimmed) || /^\[[^\[\]]{1,32}\]$/.test(trimmed)) return false
  if (/<\s*(fill|placeholder|todo|tbd)\s*>/i.test(trimmed)) return false
  // Counts actual Unicode letters/digits — rejects empty strings or `"..."` punctuation noise.
  const lettersOrDigits = trimmed.replace(/[^\p{L}\p{N}]/gu, '')
  if (lettersOrDigits.length < 4) return false
  return !/^(fill|todo|tbd|null|none|placeholder)$/i.test(lettersOrDigits)
}

function cleanEquationLatex(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() ?? ''
  if (!trimmed || trimmed.toLowerCase() === 'null' || trimmed.toLowerCase() === 'none') {
    return null
  }
  return trimmed.slice(0, 240)
}

export interface FlowMentorGuardContext {
  currentFlowRevision?: number
  source?: 'guided' | 'fixture' | 'live'
}

/**
 * Pure structural response assembler for the Two-Stage Flow Mentor.
 * Enforces monotonic `flowRevision`, non-corrupt captions, valid existing `highlightNodeIds`,
 * zero highlights on clarify/refuse/replace, and pure graph integrity on patches & replacements.
 */
export function buildValidatedFlowMentorResponse(
  request: FlowMentorRequest,
  stage:
    | { kind: 'clarify'; router: FlowRouterOutput }
    | { kind: 'respond'; router: FlowRouterOutput; exec: RespondExecOutput }
    | { kind: 'patch'; router: FlowRouterOutput; exec: PatchExecOutput }
    | { kind: 'replace'; router: FlowRouterOutput; exec: ReplaceExecOutput },
  ctx: FlowMentorGuardContext = {},
): FlowMentorResponse {
  const source = ctx.source ?? 'live'
  if (ctx.currentFlowRevision !== undefined && request.flowRevision !== ctx.currentFlowRevision) {
    return {
      ok: false,
      turnId: request.turnId,
      code: 'STALE_REVISION',
      fallback: 'guided',
    }
  }

  const existingIds = new Set(request.flow.nodes.map(n => n.id))
  const validHighlights =
    stage.router.isOffTopicOrForbidChange ||
    stage.kind === 'clarify' ||
    stage.kind === 'replace'
      ? []
      : Array.from(
          new Set(stage.router.highlightNodeIds.map(id => id.trim()).filter(id => existingIds.has(id))),
        ).slice(0, 4)

  if (stage.kind === 'clarify') {
    const existingLabels = request.flow.nodes.map(n => n.label).slice(0, 4)
    const routerChoices = stage.router.clarificationChoices
      .map(c => c.trim())
      .filter(Boolean)
      .slice(0, 5)
    const choices =
      routerChoices.length >= 2
        ? routerChoices
        : existingLabels.length >= 2
          ? existingLabels
          : ['Explain this diagram', 'Build a new diagram']
    const q = isSubstantiveText(stage.router.clarificationQuestion)
      ? stage.router.clarificationQuestion.trim()
      : request.locale === 'hi'
        ? 'आप किस नोड में बदलाव करना चाहते हैं?'
        : 'Which node on the diagram do you want to edit?'
    return FlowMentorResponseSchema.parse({
      ok: true,
      source,
      turnId: request.turnId,
      flowRevision: request.flowRevision,
      locale: request.locale,
      decision: 'clarify',
      caption: q,
      explanation: null,
      equationLatex: null,
      highlightNodeIds: [],
      clarification: { question: q, choices },
      proposedPatch: null,
      proposedReplace: null,
    })
  }

  if (!isSubstantiveText(stage.exec.caption)) {
    return {
      ok: false,
      turnId: request.turnId,
      code: 'INVALID_MODEL_OUTPUT',
      fallback: 'guided',
    }
  }

  const caption = stage.exec.caption.trim().slice(0, 320)
  const explanation = isSubstantiveText(stage.exec.explanation)
    ? stage.exec.explanation.trim().slice(0, 500)
    : null

  if (stage.kind === 'respond') {
    return FlowMentorResponseSchema.parse({
      ok: true,
      source,
      turnId: request.turnId,
      flowRevision: request.flowRevision,
      locale: request.locale,
      decision: 'respond',
      caption,
      explanation,
      equationLatex: cleanEquationLatex(stage.exec.equationLatex),
      highlightNodeIds: validHighlights,
      clarification: null,
      proposedPatch: null,
      proposedReplace: null,
    })
  }

  if (stage.kind === 'patch') {
    const patch: FlowPatch | null = sanitizeAndValidateFlowPatch(
      request.flow,
      {
        summary: stage.exec.patchSummary.trim().slice(0, 180),
        addNodes: stage.exec.addNodes,
        updateNodes: stage.exec.updateNodes,
        removeNodeIds: stage.exec.removeNodeIds,
        addEdges: stage.exec.addEdges,
        removeEdges: stage.exec.removeEdges,
      },
      request.flowRevision,
    )
    if (!patch) {
      return FlowMentorResponseSchema.parse({
        ok: true,
        source,
        turnId: request.turnId,
        flowRevision: request.flowRevision,
        locale: request.locale,
        decision: 'respond',
        caption,
        explanation,
        equationLatex: null,
        highlightNodeIds: validHighlights,
        clarification: null,
        proposedPatch: null,
        proposedReplace: null,
      })
    }
    return FlowMentorResponseSchema.parse({
      ok: true,
      source,
      turnId: request.turnId,
      flowRevision: request.flowRevision,
      locale: request.locale,
      decision: 'propose_patch',
      caption,
      explanation,
      equationLatex: null,
      highlightNodeIds: validHighlights,
      clarification: null,
      proposedPatch: patch,
      proposedReplace: null,
    })
  }

  // stage.kind === 'replace'
  const { proposal } = sanitizeAndValidateReplaceFlow(
    {
      title: stage.exec.title.trim().slice(0, 100),
      summary: `Replace canvas with ${stage.exec.title.trim().slice(0, 70)} (${stage.exec.nodes.length} nodes)`,
      nodes: stage.exec.nodes,
      edges: stage.exec.edges,
    },
    request.flowRevision,
  )
  const proposedReplace: ReplaceFlowProposal | null = proposal
  return FlowMentorResponseSchema.parse({
    ok: true,
    source,
    turnId: request.turnId,
    flowRevision: request.flowRevision,
    locale: request.locale,
    decision: proposedReplace ? 'propose_replace' : 'respond',
    caption,
    explanation,
    equationLatex: null,
    highlightNodeIds: [],
    clarification: null,
    proposedPatch: null,
    proposedReplace,
  })
}

// ============================================================================
// Sarvam-105B Two-Stage Execution inside Single Atomic withPaidGate Turn
// ============================================================================

interface SarvamChatPayload {
  choices?: { finish_reason?: string; message?: { content?: string } }[]
}

const GATE_ERROR_MAP: Record<PaidGateErrorCode, Extract<FlowMentorResponse, { ok: false }>['code']> = {
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  SESSION_EXPIRED: 'AUTH_REQUIRED',
  FORBIDDEN_OWNER: 'AUTH_REQUIRED',
  PAID_DISABLED: 'PAID_DISABLED',
  VOICE_PAUSED_AT_80_CAP: 'QUOTA_EXCEEDED',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  RATE_LIMITED: 'QUOTA_EXCEEDED',
  IDEMPOTENCY_CONFLICT: 'UNAVAILABLE',
  BUDGET_STORE_UNAVAILABLE: 'UNAVAILABLE',
}

function addUsage(a: SarvamUsage, b: SarvamUsage): SarvamUsage {
  return {
    inputTokens: (a.inputTokens ?? 0) + (b.inputTokens ?? 0),
    cachedInputTokens: (a.cachedInputTokens ?? 0) + (b.cachedInputTokens ?? 0),
    outputTokens: (a.outputTokens ?? 0) + (b.outputTokens ?? 0),
  }
}

async function callStructuredModel<T>(
  transport: SarvamTransport,
  args: {
    system: string
    messages: { role: 'user' | 'assistant'; content: string }[]
    schemaName: string
    jsonSchema: Record<string, unknown>
    zodSchema: z.ZodType<T>
    maxTokens: number
    temperature?: number
  },
): Promise<{ data: T | null; usage: SarvamUsage; ms: number; truncated: boolean }> {
  const reply = await transport.postJson<SarvamChatPayload>('v2/chat/completions', {
    model: 'sarvam-105b',
    reasoning_effort: null,
    temperature: args.temperature ?? 0,
    max_tokens: args.maxTokens,
    messages: [{ role: 'system', content: args.system }, ...args.messages],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: args.schemaName,
        strict: true,
        schema: args.jsonSchema,
      },
    },
  })

  const choice = reply.data.choices?.[0]
  const content = choice?.message?.content
  const truncated = choice?.finish_reason === 'length'
  if (truncated || typeof content !== 'string' || !content.trim()) {
    return { data: null, usage: reply.usage, ms: reply.ms, truncated }
  }
  try {
    const parsed = args.zodSchema.safeParse(JSON.parse(content))
    return { data: parsed.success ? parsed.data : null, usage: reply.usage, ms: reply.ms, truncated: false }
  } catch {
    return { data: null, usage: reply.usage, ms: reply.ms, truncated: false }
  }
}

export interface FlowMentorHandlerDeps {
  transport: SarvamTransport
  policy?: PaidGatePolicy
}

export interface FlowMentorTurnMetadata {
  ms?: number
  usage?: SarvamUsage
  estimatedInr?: number
  route?: FlowRouterOutput['route']
  replyLanguage?: FlowRouterOutput['replyLanguage']
}

export function createFlowMentorHandler(deps: FlowMentorHandlerDeps) {
  return async function handleFlowMentorTurn(
    input: FlowMentorRequest,
    options?: {
      policy?: PaidGatePolicy
      currentFlowRevision?: number
    },
  ): Promise<{ response: FlowMentorResponse; meta: FlowMentorTurnMetadata }> {
    const request = FlowMentorRequestSchema.parse(input)

    if (
      options?.currentFlowRevision !== undefined &&
      request.flowRevision !== options.currentFlowRevision
    ) {
      return {
        response: {
          ok: false,
          turnId: request.turnId,
          code: 'STALE_REVISION',
          fallback: 'guided',
        },
        meta: {},
      }
    }

    const recentHistory = (request.history ?? []).slice(-4)
    let meta: FlowMentorTurnMetadata = {}

    try {
      const gate = await withPaidGate<{
        built: FlowMentorResponse
        usage: SarvamUsage
        ms: number
        route?: FlowRouterOutput['route']
        replyLanguage?: FlowRouterOutput['replyLanguage']
      }>(
        {
          operation: 'mentor_turn',
          idempotencyKey: request.idempotencyKey,
          estimatedMaxInr: 0.08,
          execute: async () => {
            let totalUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
            let totalMs = 0

            // Stage 1: Semantic Decision Router (at most 1 retry ONLY on truncation/JSON glitch — never on 429/timeout!)
            const routerUserPayload = JSON.stringify({
              domainTitle: request.domainTitle ?? 'Interactive Flow Diagram',
              locale: request.locale,
              selectedNodeId: request.selectedNodeId,
              flow: request.flow,
              question: request.question,
            })
            const historyMessages = recentHistory.map(h => ({ role: h.role, content: h.content }))

            let router: FlowRouterOutput | null = null
            for (let attempt = 0; attempt < 2; attempt++) {
              const r1 = await callStructuredModel(deps.transport, {
                system: FLOW_ROUTER_SYSTEM_PROMPT,
                messages: [...historyMessages, { role: 'user', content: routerUserPayload }],
                schemaName: 'jigyasa_flow_router',
                jsonSchema: ROUTER_JSON_SCHEMA,
                zodSchema: FlowRouterParseSchema,
                maxTokens: 460,
                temperature: attempt === 0 ? 0 : 0.15,
              })
              totalUsage = addUsage(totalUsage, r1.usage)
              totalMs += r1.ms
              if (r1.data) {
                router = r1.data
                break
              }
            }

            if (!router) {
              return {
                result: {
                  built: {
                    ok: false,
                    turnId: request.turnId,
                    code: 'INVALID_MODEL_OUTPUT',
                    fallback: 'guided',
                  },
                  usage: totalUsage,
                  ms: totalMs,
                },
                usage: totalUsage,
              }
            }

            // Clarify route needs ZERO Stage-2 calls!
            if (router.route === 'clarify') {
              const built = buildValidatedFlowMentorResponse(
                request,
                { kind: 'clarify', router },
                { currentFlowRevision: options?.currentFlowRevision, source: 'live' },
              )
              return {
                result: {
                  built,
                  usage: totalUsage,
                  ms: totalMs,
                  route: router.route,
                  replyLanguage: router.replyLanguage,
                },
                usage: totalUsage,
              }
            }

            const langRule = buildLanguageDirective(router.replyLanguage)
            const cleanReq = isSubstantiveText(router.cleanFinalRequest)
              ? router.cleanFinalRequest.trim()
              : request.question

            // Stage 2a: Respond Executor (no patch fields exist -> impossible to mutate!)
            if (router.route === 'respond') {
              let exec: RespondExecOutput | null = null
              for (let attempt = 0; attempt < 2; attempt++) {
                const r2 = await callStructuredModel(deps.transport, {
                  system: `${RESPOND_SYSTEM_PROMPT}\n\n${langRule}`,
                  messages: [
                    ...historyMessages,
                    {
                      role: 'user',
                      content: JSON.stringify({
                        domainTitle: request.domainTitle ?? 'Interactive Flow Diagram',
                        isOffTopicOrForbidChange: router.isOffTopicOrForbidChange,
                        cleanFinalRequest: cleanReq,
                        flow: request.flow,
                        question: request.question,
                      }),
                    },
                  ],
                  schemaName: 'jigyasa_flow_respond',
                  jsonSchema: RESPOND_JSON_SCHEMA,
                  zodSchema: RespondExecParseSchema,
                  maxTokens: 520,
                  temperature: attempt === 0 ? 0 : 0.15,
                })
                totalUsage = addUsage(totalUsage, r2.usage)
                totalMs += r2.ms
                if (r2.data && isSubstantiveText(r2.data.caption)) {
                  exec = r2.data
                  break
                }
              }
              const built: FlowMentorResponse = exec
                ? buildValidatedFlowMentorResponse(
                    request,
                    { kind: 'respond', router, exec },
                    { currentFlowRevision: options?.currentFlowRevision, source: 'live' },
                  )
                : { ok: false, turnId: request.turnId, code: 'INVALID_MODEL_OUTPUT', fallback: 'guided' }
              return {
                result: {
                  built,
                  usage: totalUsage,
                  ms: totalMs,
                  route: router.route,
                  replyLanguage: router.replyLanguage,
                },
                usage: totalUsage,
              }
            }

            // Stage 2b: Incremental Patch Executor (with 1 structural orphan/corrupt repair retry)
            if (router.route === 'patch_flow') {
              let exec: PatchExecOutput | null = null
              let repairHint = ''
              for (let attempt = 0; attempt < 2; attempt++) {
                const r2 = await callStructuredModel(deps.transport, {
                  system: `${PATCH_SYSTEM_PROMPT}\n\n${langRule}${repairHint ? `\n\nSTRUCTURAL FIX REQUIRED: ${repairHint}` : ''}`,
                  messages: [
                    ...historyMessages,
                    {
                      role: 'user',
                      content: JSON.stringify({
                        domainTitle: request.domainTitle ?? 'Interactive Flow Diagram',
                        selectedNodeId: request.selectedNodeId,
                        cleanFinalRequest: cleanReq,
                        flow: request.flow,
                      }),
                    },
                  ],
                  schemaName: 'jigyasa_flow_patch',
                  jsonSchema: PATCH_JSON_SCHEMA,
                  zodSchema: PatchExecParseSchema,
                  maxTokens: 820,
                  temperature: attempt === 0 ? 0 : 0.15,
                })
                totalUsage = addUsage(totalUsage, r2.usage)
                totalMs += r2.ms
                if (!r2.data || !isSubstantiveText(r2.data.caption)) {
                  repairHint = 'Provide complete non-empty sentences in caption and explanation.'
                  continue
                }
                const sanitized = sanitizeAndValidateFlowPatch(
                  request.flow,
                  {
                    summary: r2.data.patchSummary,
                    addNodes: r2.data.addNodes,
                    updateNodes: r2.data.updateNodes,
                    removeNodeIds: r2.data.removeNodeIds,
                    addEdges: r2.data.addEdges,
                    removeEdges: r2.data.removeEdges,
                  },
                  request.flowRevision,
                )
                const orphanIds = sanitized ? findAddedOrphanNodeIds(request.flow, sanitized) : []
                if ((!sanitized || orphanIds.length > 0) && attempt === 0) {
                  repairHint = !sanitized
                    ? 'Your previous patch had zero valid operations on flow.nodes. Emit the exact node/edge additions or updates requested in cleanFinalRequest using exact existing node IDs.'
                    : `Added node(s) [${orphanIds.join(', ')}] had zero valid edges in addEdges. Every node in addNodes MUST be connected via addEdges to an exact existing node id from flow.nodes.`
                  continue
                }
                exec = r2.data
                break
              }
              const built: FlowMentorResponse = exec
                ? buildValidatedFlowMentorResponse(
                    request,
                    { kind: 'patch', router, exec },
                    { currentFlowRevision: options?.currentFlowRevision, source: 'live' },
                  )
                : { ok: false, turnId: request.turnId, code: 'INVALID_MODEL_OUTPUT', fallback: 'guided' }
              return {
                result: {
                  built,
                  usage: totalUsage,
                  ms: totalMs,
                  route: router.route,
                  replyLanguage: router.replyLanguage,
                },
                usage: totalUsage,
              }
            }

            // Stage 2c: Full-Diagram Replace Executor (with 1 structural connected-graph repair retry)
            let exec: ReplaceExecOutput | null = null
            let repairHint = ''
            for (let attempt = 0; attempt < 2; attempt++) {
              const r2 = await callStructuredModel(deps.transport, {
                system: `${REPLACE_SYSTEM_PROMPT}\n\n${langRule}${repairHint ? `\n\nSTRUCTURAL FIX REQUIRED: ${repairHint}` : ''}`,
                messages: [
                  ...historyMessages,
                  {
                    role: 'user',
                    content: JSON.stringify({
                      cleanFinalRequest: cleanReq,
                      question: request.question,
                    }),
                  },
                ],
                schemaName: 'jigyasa_flow_replace',
                jsonSchema: REPLACE_JSON_SCHEMA,
                zodSchema: ReplaceExecParseSchema,
                maxTokens: 920,
                temperature: attempt === 0 ? 0 : 0.15,
              })
              totalUsage = addUsage(totalUsage, r2.usage)
              totalMs += r2.ms
              if (!r2.data || !isSubstantiveText(r2.data.caption)) {
                repairHint = 'Write complete non-empty sentences in caption and explanation.'
                continue
              }
              const check = sanitizeAndValidateReplaceFlow(
                { title: r2.data.title, nodes: r2.data.nodes, edges: r2.data.edges },
                request.flowRevision,
              )
              if ((!check.proposal || check.orphanIds.length > 0) && attempt === 0) {
                repairHint = `Every node must connect via valid non-self-loop edges using exact node ids (orphans found: [${check.orphanIds.join(', ')}]).`
                continue
              }
              exec = r2.data
              break
            }
            const built: FlowMentorResponse = exec
              ? buildValidatedFlowMentorResponse(
                  request,
                  { kind: 'replace', router, exec },
                  { currentFlowRevision: options?.currentFlowRevision, source: 'live' },
                )
              : { ok: false, turnId: request.turnId, code: 'INVALID_MODEL_OUTPUT', fallback: 'guided' }
            return {
              result: {
                built,
                usage: totalUsage,
                ms: totalMs,
                route: router.route,
                replyLanguage: router.replyLanguage,
              },
              usage: totalUsage,
            }
          },
        },
        options?.policy ?? deps.policy,
      )

      if (!gate.ok) {
        return {
          response: {
            ok: false,
            turnId: request.turnId,
            code: GATE_ERROR_MAP[gate.code],
            fallback: 'guided',
          },
          meta: {},
        }
      }

      meta = {
        ms: gate.data.ms,
        usage: gate.data.usage,
        estimatedInr: estimateMentorInr(gate.data.usage),
        route: gate.data.route,
        replyLanguage: gate.data.replyLanguage,
      }
      return { response: gate.data.built, meta }
    } catch (error) {
      const reason =
        error instanceof SarvamTransportError
          ? [error.code, error.status].filter(Boolean).join(' ')
          : error instanceof Error
            ? error.name
            : 'UnknownError'
      console.error(`flow mentor turn failed: ${reason}`)
      return {
        response: {
          ok: false,
          turnId: request.turnId,
          code: 'UNAVAILABLE',
          fallback: 'guided',
        },
        meta,
      }
    }
  }
}
