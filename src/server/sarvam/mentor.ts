// Server-only In-Lesson Contextual Mentor (#6) backed by a Two-Stage LLM Decision Router
// -> Dedicated Small-Schema Executor (`sarvam-105b`, same winning architecture proven in
// docs/evidence/agent-ablation-eval.json: 0 NL regexes, 0 nullable union stalls, and
// structurally impossible for `respond` or `clarify` turns to hallucinate canvas actions).
// All paid provider calls flow strictly through `withPaidGate` and `src/server/sarvam/transport.ts`.

import { z } from 'zod'
import {
  MentorRequestSchema,
  MentorResponseSchema,
  toStrictJsonSchema,
  type Locale,
  type LessonMode,
  type MentorBlock,
  type MentorRequest,
  type MentorResponse,
  type NodeId,
  type PaidGateErrorCode,
  type ProposedAction,
} from '../../learning/contracts/index.ts'
import { detectAnswerLeak } from '../../learning/validator.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import {
  SarvamTransportError,
  type SarvamTransport,
  type SarvamUsage,
} from './transport.ts'

export const MENTOR_PROMPT_VERSION = 'mentor-v4-direct-answers'

/**
 * Live `Proposed Change` Apply cards unlocked ONLY after passing the unseen EN/HI/Hinglish
 * holdout gate (`>= 11/12` exact accuracy AND `0` unsafe mutations).
 */
export const MENTOR_LIVE_ACTIONS_UNLOCKED = true

/** Published Sarvam-105B estimate (uncached ₹20/1M in, ₹60/1M out; cached ₹5/1M). */
export function estimateMentorInr(usage: SarvamUsage): number {
  const cached = usage.cachedInputTokens ?? 0
  const uncachedIn = Math.max(0, (usage.inputTokens ?? 0) - cached)
  const out = usage.outputTokens ?? 0
  return Number(((uncachedIn * 20 + cached * 5 + out * 60) / 1_000_000).toFixed(6))
}

// ============================================================================
// Stage 1: Flat Non-Nullable Decision Router Schema (ZERO nullable fields!)
// ============================================================================

export const MentorRouterOutputSchema = z.strictObject({
  rationale: z.string().max(220),
  cleanFinalRequest: z.string().max(240),
  route: z.enum(['respond', 'set_availability', 'check_health', 'clarify']),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  target: z.enum(['none', 'A', 'B']),
  online: z.enum(['none', 'true', 'false']),
  referencedNode: z.enum(['none', 'client', 'lb', 'A', 'B']),
  clarificationQuestion: z.string().max(180),
  clarificationChoices: z.array(z.string().max(60)).max(4),
})
export type MentorRouterOutput = z.infer<typeof MentorRouterOutputSchema>

// ============================================================================
// Stage 2: Dedicated Focused Executor Schemas (impossible to bleed actions!)
// ============================================================================

export const MentorRespondExecSchema = z.strictObject({
  caption: z.string().min(4).max(320),
  explanation: z.string().min(4).max(460),
})
export type MentorRespondExec = z.infer<typeof MentorRespondExecSchema>

export const MentorActionExecSchema = z.strictObject({
  caption: z.string().min(4).max(320),
  explanation: z.string().min(4).max(460),
  actionSummary: z.string().min(4).max(160),
})
export type MentorActionExec = z.infer<typeof MentorActionExecSchema>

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

// Relaxed server-side parsers: keep compact `maxLength` in JSON Schema sent to xgrammar,
// while trimming cleanly in `buildValidatedMentorResponse` so a slightly longer helpful answer never fails.
const MentorRouterParseSchema = z.object({
  rationale: z.string(),
  cleanFinalRequest: z.string(),
  route: z.enum(['respond', 'set_availability', 'check_health', 'clarify']),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  target: z.enum(['none', 'A', 'B']),
  online: z.enum(['none', 'true', 'false']),
  referencedNode: z.enum(['none', 'client', 'lb', 'A', 'B']),
  clarificationQuestion: z.string(),
  clarificationChoices: z.array(z.string()),
})

const MentorRespondParseSchema = z.object({
  caption: z.string(),
  explanation: z.string(),
})

const MentorActionParseSchema = z.object({
  caption: z.string(),
  explanation: z.string(),
  actionSummary: z.string(),
})

const MENTOR_ROUTER_JSON_SCHEMA = stripSchemaKeyword(
  toStrictJsonSchema(MentorRouterOutputSchema),
) as Record<string, unknown>
const MENTOR_RESPOND_JSON_SCHEMA = stripSchemaKeyword(
  toStrictJsonSchema(MentorRespondExecSchema),
) as Record<string, unknown>
const MENTOR_ACTION_JSON_SCHEMA = stripSchemaKeyword(
  toStrictJsonSchema(MentorActionExecSchema),
) as Record<string, unknown>

export const MENTOR_ROUTER_SYSTEM_PROMPT = [
  'You are the semantic decision router for Jigyasa’s 4-node load balancing lesson (client, lb, Server A / सर्वर ए, Server B / सर्वर बी).',
  'Return ONE strict JSON object matching the schema. No Markdown or prose outside JSON.',
  '',
  'CHOOSE EXACTLY ONE `route` BY SEMANTIC MEANING (NOT KEYWORDS):',
  '- `set_availability`: ONLY when the learner affirmatively asks to take ONE specific server (`A` or `B`) offline (`online: "false"`) or bring it back online (`online: "true"`), AND `setAvailability` is in `allowedActions`, AND that server is in `presentNodes`.',
  '  • Contrastive requests naming ONE server to change and leaving the other untouched (e.g. "shut down one server, leave the other running") ARE `set_availability` for the server being changed!',
  '  • Set `target` to `"A"` or `"B"` and `online` to `"true"` or `"false"`.',
  '- `check_health`: ONLY when the learner explicitly asks to run/trigger a health check right now AND `checkHealth` is in `allowedActions`. NEVER choose `check_health` for a "Why/How..." conceptual question that merely mentions probes or health checks, and NEVER choose `check_health` when the learner asked to toggle a server!',
  '  • Set `target: "none"`, `online: "none"`.',
  '- `clarify`: ONLY when the learner asks to change/stop a server using an ambiguous pronoun ("that one", "usko") OR asks to toggle BOTH servers at the same time (which is ambiguous/disallowed).',
  '  • Set `target: "none"`, `online: "none"`, `referencedNode: "none"`, `clarificationChoices: ["Server A", "Server B"]`, and write a short `clarificationQuestion` in `replyLanguage`.',
  '- `respond`: ALL conceptual/why/how questions, requests forbidding changes ("don’t stop Server A", "keep B untouched"), questions while `predictionPending` is true, requests outside this 4-node lesson (e.g. adding Server C or another topic), OR Draw/Test wiring guidance when `setAvailability` is not allowed.',
  '  • Set `target: "none"`, `online: "none"`, `clarificationQuestion: ""`, `clarificationChoices: []`.',
  '',
  'LANGUAGE (`replyLanguage`): Prioritize the language/script of `question` over UI `locale`: honor any explicit request ("in Hinglish" -> "hinglish", "in Hindi" -> "hi", "in English" -> "en"), else match the script the learner wrote in (Roman-script Hindi mix -> "hinglish", Devanagari -> "hi", English -> "en"), falling back to `locale`.',
].join('\n')

/** How the lesson simulation behaves (`checkHealth` and `sendRequest` in src/learning/simulation.ts). */
const LESSON_FACTS = [
  'HOW THIS LESSON WORKS (always true, never contradict):',
  '- The load balancer keeps a list of eligible servers and sends requests only to servers on that list.',
  '- A health check tests every server and updates the list: a server that fails is removed and gets no traffic until it passes a later check. A server that passes stays on, or returns to, the list.',
  '- Only a health check changes the list. A listed server that goes offline still gets requests until the next check, and those requests fail. An unlisted server that comes back online gets NO requests until the next check.',
  '- With both servers eligible, round robin alternates between them and prefers neither. With one eligible server, that server gets every request.',
].join('\n')

export const MENTOR_RESPOND_SYSTEM_PROMPT = [
  'You are Jigyasa, a helpful in-lesson tutor for a 4-node load balancing diagram (client, lb, Server A, Server B).',
  'Return ONE strict JSON object with `caption` (1 sentence that directly answers `question`) and `explanation` (2 to 3 complete, helpful sentences).',
  '- `caption` is the only part read aloud, so it must make sense alone. State the actual reason or fact. Never restate the question, call it important, or promise an answer later.',
  '- If `question` assumes something that is not true in `sceneSummary`, say when it WOULD be true, then describe the current scene in `explanation`.',
  '- Write genuine learner-facing content in both `caption` and `explanation` — never echo field names, placeholders, or internal routing commentary.',
  '- If the learner asks for a simple everyday analogy or example, actually include that concrete analogy in `explanation`.',
  '- NEVER promise that a server will be toggled or that an Apply button will appear (no canvas action is proposed on this turn).',
  '- If the learner asks for custom components (like Server C) or a different subject, politely note this guided lesson covers the 4-node diagram and mention they can explore the Visual Lab Open Sandbox.',
  '- If `mode` is `draw` or `test`, guide them clearly on wiring/repairing the missing link or running a health check.',
  '- CRITICAL ANTI-LEAK: If `predictionPending` is true, DO NOT name which server handles the next request — instead write a warm, concrete Socratic hint in `caption` and `explanation` asking the learner to check whether the load balancer has run a health check yet! This overrides every rule above.',
  '',
  LESSON_FACTS,
].join('\n')

const MENTOR_ACTION_SYSTEM_PROMPT = [
  'You are Jigyasa, an in-lesson tutor preparing an explicit Apply proposal for the 4-node load balancing diagram.',
  'Return ONE strict JSON object with `caption`, `explanation`, and `actionSummary`.',
  '- `actionSummary`: short imperative label of the exact approved action (e.g. "Take Server A offline", "Bring Server A online", "Run health check").',
  '- `caption`: concise 1-sentence confirmation telling the learner they can click Apply to test the change.',
  '- `explanation`: 2 to 3 complete sentences answering ANY conceptual question the learner ALSO asked, and explaining what to observe after clicking Apply. Remember: taking a server offline does NOT update load balancer eligibility until a health check runs — never falsely claim traffic immediately stops going to an offline server before a health check.',
].join('\n')

function buildLanguageDirective(lang: 'en' | 'hi' | 'hinglish'): string {
  if (lang === 'hinglish') {
    return 'MANDATORY OUTPUT LANGUAGE (ROMAN HINGLISH): Write `caption` and `explanation` in natural conversational Roman-script Hinglish (e.g. "hai, hota hai, karega, mein, ko, aur" mixed with English technical terms like Server A, Load Balancer, health check). Do NOT switch to Devanagari script!'
  }
  if (lang === 'hi') {
    return 'MANDATORY OUTPUT LANGUAGE (DEVANAGARI HINDI): Write `caption` and `explanation` in clear, natural Hindi (Devanagari script, keeping Server A/B and Load Balancer readable).'
  }
  return 'OUTPUT LANGUAGE: Write `caption` and `explanation` in crisp, clear English.'
}

export const ALLOWED_ACTIONS_BY_MODE: Record<
  LessonMode,
  readonly ('setAvailability' | 'checkHealth')[]
> = {
  learn: ['setAvailability', 'checkHealth'],
  draw: ['checkHealth'],
  test: ['checkHealth'],
}

const PLACEHOLDER_TOKENS = new Set([
  'caption',
  'explanation',
  'summary',
  'text',
  'placeholder',
  'fill',
  'todo',
  'tbd',
  'null',
  'none',
  'na',
  'actionsummary',
])

function isSubstantiveText(text: string | null | undefined, question?: string): boolean {
  if (!text) return false
  const trimmed = text.trim()
  if (/^\.{2,}.*\.{2,}$/.test(trimmed)) return false
  if (/^<[^<>]{1,32}>$/.test(trimmed) || /^\[[^\[\]]{1,32}\]$/.test(trimmed)) return false
  if (/<\s*(fill|placeholder|todo|tbd)\s*>/i.test(trimmed)) return false
  const lettersOnly = trimmed.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
  if (lettersOnly.length < 4) return false
  if (PLACEHOLDER_TOKENS.has(lettersOnly)) return false
  if (question) {
    const qNorm = question.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
    if (qNorm.length >= 6 && lettersOnly === qNorm) return false
  }
  return true
}

/** Shortens long text at the last full sentence so an explanation never stops mid-thought. */
export function trimToSentence(text: string, max: number): string {
  const trimmed = text.trim()
  if (trimmed.length <= max) return trimmed
  const cut = trimmed.slice(0, max)
  const end = Math.max(...['. ', '! ', '? ', '। '].map(mark => cut.lastIndexOf(mark)))
  return end > 0 ? cut.slice(0, end + 1) : `${cut.slice(0, max - 1).trimEnd()}…`
}

function safePredictionHint(lang: Locale | 'hinglish'): { caption: string; hintText: string } {
  if (lang === 'hinglish') {
    return {
      caption: 'Apna guess lock karne se pehle socho: kya Load Balancer ne abhi tak health check chalaya hai?',
      hintText: 'Yaad rakho, bina health check ke Load Balancer ko pata nahi chalta ki koi server offline ho gaya hai. Pehle apna prediction choose karo!',
    }
  }
  if (lang === 'hi') {
    return {
      caption: 'अनुमान लॉक करने से पहले सोचिए: लोड बैलेंसर को कैसे पता चलता है कि कौन सा सर्वर बंद है?',
      hintText: 'याद रखें, हेल्थ चेक के बाद ही लोड बैलेंसर अपनी योग्य सर्वर सूची अपडेट करता है। पहले अपना अनुमान चुनें!',
    }
  }
  return {
    caption: 'Before committing your prediction, check which servers the load balancer still marks as eligible.',
    hintText: 'Remember: the load balancer only removes an offline server after a health check runs. Lock in your guess first!',
  }
}

function honestModeLimitMessage(mode: LessonMode, locale: Locale): { caption: string; explanation: string } {
  if (locale === 'hi') {
    return {
      caption:
        mode === 'draw'
          ? 'Draw मोड में आप Server B जोड़कर Load balancer → Server B कनेक्ट कर सकते हैं या हेल्थ चेक चला सकते हैं।'
          : 'Test मोड में पहले टूटे लिंक को ठीक करें या हेल्थ चेक चलाएँ — सर्वर ऑफ़लाइन/ऑनलाइन करने के लिए Learn मोड खोलें।',
      explanation:
        'इस अभ्यास मोड में सर्वर की उपलब्धता सीधे बदलने की अनुमति नहीं है ताकि आपकी मरम्मत जाँच सटीक रहे। कस्टम नोड्स जोड़ने के लिए Open Sandbox का उपयोग करें।',
    }
  }
  return {
    caption:
      mode === 'draw'
        ? 'In Draw mode you can add Server B, connect Load balancer → Server B, or run a health check.'
        : 'In Test mode, repair the missing link or run a health check — switch to Learn mode to toggle Server A/B.',
    explanation:
      'Toggling server availability is locked in this exercise mode so your repair check stays fair. Use Learn mode for outages or Open Sandbox for custom components.',
  }
}

export interface MentorGuardContext {
  currentSceneRevision?: number
  allowedActions?: readonly ('setAvailability' | 'checkHealth')[]
  presentNodes?: readonly NodeId[]
  liveActionsUnlocked?: boolean
  source?: 'guided' | 'fixture' | 'live'
}

/**
 * Pure structural mentor response assembler (ZERO NL intent regexes!).
 * Enforces:
 * - Monotonic `sceneRevision` (prevents stale pre-Reset responses mutating a reset scene)
 * - Substantive non-corrupt captions (rejects `"..."`)
 * - Exact answer-key anti-leak while `predictionPending === true`
 * - Argument-free clarifications (`proposedAction === null`)
 * - Mode allowlist & present-node checks with honest fallback copy (never promises stripped actions!)
 * - At most 2 interaction blocks
 */
export function buildValidatedMentorResponse(
  request: MentorRequest,
  stage:
    | { kind: 'clarify'; router: MentorRouterOutput }
    | { kind: 'respond'; router: MentorRouterOutput; exec: MentorRespondExec }
    | { kind: 'action'; router: MentorRouterOutput; exec: MentorActionExec },
  ctx: MentorGuardContext = {},
): MentorResponse {
  const source = ctx.source ?? 'live'
  const allowedActions = ctx.allowedActions ?? ALLOWED_ACTIONS_BY_MODE[request.mode]
  const presentNodes = ctx.presentNodes ?? ['client', 'lb', 'A', 'B']
  const liveActionsUnlocked = ctx.liveActionsUnlocked ?? MENTOR_LIVE_ACTIONS_UNLOCKED

  // 1. Monotonic sceneRevision guard
  if (ctx.currentSceneRevision !== undefined && request.sceneRevision !== ctx.currentSceneRevision) {
    return {
      ok: false,
      turnId: request.turnId,
      code: 'STALE_REVISION',
      fallback: 'guided',
    }
  }

  // 2. Argument-free clarification rule
  if (stage.kind === 'clarify') {
    const choices =
      stage.router.clarificationChoices.length >= 2
        ? stage.router.clarificationChoices.slice(0, 4)
        : ['Server A', 'Server B']
    const q = isSubstantiveText(stage.router.clarificationQuestion)
      ? stage.router.clarificationQuestion.trim()
      : request.locale === 'hi'
        ? 'आप किस सर्वर के बारे में बात कर रहे हैं?'
        : 'Which server do you want to act on?'
    return MentorResponseSchema.parse({
      ok: true,
      source,
      turnId: request.turnId,
      sceneRevision: request.sceneRevision,
      locale: request.locale,
      decision: 'clarify',
      caption: q,
      blocks: [
        {
          kind: 'clarification',
          question: q,
          choices,
        },
      ],
      proposedAction: null,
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

  let caption = trimToSentence(stage.exec.caption, 320)
  let explanation = isSubstantiveText(stage.exec.explanation)
    ? trimToSentence(stage.exec.explanation, 500)
    : null
  let referencedNode: NodeId | null =
    stage.router.referencedNode !== 'none' && presentNodes.includes(stage.router.referencedNode)
      ? stage.router.referencedNode
      : null

  // 3. Exact answer-key anti-leak guard while a learner prediction is still pending
  if (request.predictionPending) {
    const combinedText = `${caption} ${explanation ?? ''}`
    const lowerCombined = combinedText.toLowerCase()
    const answerKeys = ['server a', 'server b', 'सर्वर ए', 'सर्वर बी']
    const leaked =
      detectAnswerLeak(combinedText, ['Server A', 'Server B', 'सर्वर ए', 'सर्वर बी']) !== null ||
      answerKeys.some(key => lowerCombined.includes(key))
    if (leaked || stage.kind === 'action') {
      const safe = safePredictionHint(stage.router.replyLanguage)
      return MentorResponseSchema.parse({
        ok: true,
        source,
        turnId: request.turnId,
        sceneRevision: request.sceneRevision,
        locale: request.locale,
        decision: 'respond',
        caption: safe.caption,
        blocks: [
          {
            kind: 'hint',
            misconceptionId: 'health-check-lag',
            text: safe.hintText,
          },
        ],
        proposedAction: null,
      })
    }
  }

  // 4. Respond route — structurally guaranteed zero mutation
  if (stage.kind === 'respond') {
    return MentorResponseSchema.parse({
      ok: true,
      source,
      turnId: request.turnId,
      sceneRevision: request.sceneRevision,
      locale: request.locale,
      decision: 'respond',
      caption,
      blocks: [
        {
          kind: 'explanation',
          text: explanation || caption,
          referencedNode,
        },
      ],
      proposedAction: null,
    })
  }

  // 5. Action route — enforce mode allowlist, present node & liveActionsUnlocked gate
  let proposedAction: ProposedAction | null = null
  if (
    stage.router.route === 'set_availability' &&
    allowedActions.includes('setAvailability') &&
    (stage.router.target === 'A' || stage.router.target === 'B') &&
    presentNodes.includes(stage.router.target) &&
    (stage.router.online === 'true' || stage.router.online === 'false')
  ) {
    const online = stage.router.online === 'true'
    proposedAction = {
      type: 'setAvailability',
      target: stage.router.target,
      online,
      sceneRevision: request.sceneRevision,
      summary:
        stage.exec.actionSummary.trim().slice(0, 160) ||
        (online ? `Bring Server ${stage.router.target} online` : `Take Server ${stage.router.target} offline`),
    }
    referencedNode = stage.router.target
  } else if (stage.router.route === 'check_health' && allowedActions.includes('checkHealth')) {
    proposedAction = {
      type: 'checkHealth',
      sceneRevision: request.sceneRevision,
      summary: stage.exec.actionSummary.trim().slice(0, 160) || 'Run load balancer health check',
    }
    referencedNode = 'lb'
  }

  if (!proposedAction) {
    const honest = honestModeLimitMessage(request.mode, request.locale)
    return MentorResponseSchema.parse({
      ok: true,
      source,
      turnId: request.turnId,
      sceneRevision: request.sceneRevision,
      locale: request.locale,
      decision: 'respond',
      caption: honest.caption,
      blocks: [
        {
          kind: 'explanation',
          text: honest.explanation,
          referencedNode: 'lb',
        },
      ],
      proposedAction: null,
    })
  }

  if (!liveActionsUnlocked) {
    return MentorResponseSchema.parse({
      ok: true,
      source,
      turnId: request.turnId,
      sceneRevision: request.sceneRevision,
      locale: request.locale,
      decision: 'respond',
      caption,
      blocks: [
        {
          kind: 'explanation',
          text: explanation || caption,
          referencedNode,
        },
      ],
      proposedAction: null,
    })
  }

  const blocks: MentorBlock[] = [
    {
      kind: 'canvasAction',
      requiresExplicitApply: true,
      proposal: proposedAction,
    },
  ]
  if (explanation) {
    blocks.push({
      kind: 'explanation',
      text: explanation,
      referencedNode,
    })
  }

  return MentorResponseSchema.parse({
    ok: true,
    source,
    turnId: request.turnId,
    sceneRevision: request.sceneRevision,
    locale: request.locale,
    decision: 'propose_action',
    caption,
    blocks: blocks.slice(0, 2),
    proposedAction,
  })
}

// ============================================================================
// Sarvam-105B Two-Stage Execution inside Single Atomic withPaidGate Turn
// ============================================================================

interface SarvamChatPayload {
  choices?: { finish_reason?: string; message?: { content?: string } }[]
}

const GATE_ERROR_MAP: Record<PaidGateErrorCode, Extract<MentorResponse, { ok: false }>['code']> = {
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

async function callStructuredMentorModel<T>(
  transport: SarvamTransport,
  args: {
    system: string
    messages: { role: 'user' | 'assistant'; content: string }[]
    schemaName: string
    jsonSchema: Record<string, unknown>
    zodSchema: z.ZodType<T>
    maxTokens: number
    temperature?: number
    useJsonObjectFallback?: boolean
  },
): Promise<{ data: T | null; usage: SarvamUsage; ms: number }> {
  const requiredKeys = Array.isArray(args.jsonSchema.required)
    ? (args.jsonSchema.required as string[]).join(', ')
    : ''
  const systemPrompt = args.useJsonObjectFallback
    ? `${args.system}\n\nIMPORTANT: Return ONE valid JSON object with keys: ${requiredKeys}. Write complete, helpful natural-language text — never placeholders like "<FILL>".`
    : args.system
  const responseFormat = args.useJsonObjectFallback
    ? { type: 'json_object' as const }
    : {
        type: 'json_schema' as const,
        json_schema: {
          name: args.schemaName,
          strict: true,
          schema: args.jsonSchema,
        },
      }

  const reply = await transport.postJson<SarvamChatPayload>('v2/chat/completions', {
    model: 'sarvam-105b',
    reasoning_effort: null,
    temperature: args.temperature ?? 0,
    max_tokens: args.maxTokens,
    messages: [{ role: 'system', content: systemPrompt }, ...args.messages],
    response_format: responseFormat,
  })

  const choice = reply.data.choices?.[0]
  const content = choice?.message?.content
  if (choice?.finish_reason === 'length' || typeof content !== 'string' || !content.trim()) {
    return { data: null, usage: reply.usage, ms: reply.ms }
  }
  try {
    const parsed = args.zodSchema.safeParse(JSON.parse(content))
    return { data: parsed.success ? parsed.data : null, usage: reply.usage, ms: reply.ms }
  } catch {
    return { data: null, usage: reply.usage, ms: reply.ms }
  }
}

export interface MentorHandlerDeps {
  transport: SarvamTransport
  policy?: PaidGatePolicy
  liveActionsUnlocked?: boolean
}

export interface MentorTurnMetadata {
  ms?: number
  usage?: SarvamUsage
  estimatedInr?: number
  route?: MentorRouterOutput['route']
  replyLanguage?: MentorRouterOutput['replyLanguage']
}

export function createMentorHandler(deps: MentorHandlerDeps) {
  return async function handleMentorTurn(
    input: MentorRequest,
    options?: {
      policy?: PaidGatePolicy
      currentSceneRevision?: number
      presentNodes?: readonly NodeId[]
      sceneSummary?: string
      liveActionsUnlocked?: boolean
    },
  ): Promise<{ response: MentorResponse; meta: MentorTurnMetadata }> {
    const request = MentorRequestSchema.parse(input)
    const allowedActions = ALLOWED_ACTIONS_BY_MODE[request.mode]
    const presentNodes =
      options?.presentNodes ??
      request.presentNodes ??
      (request.mode === 'draw' ? ['client', 'lb', 'A'] : ['client', 'lb', 'A', 'B'])
    const sceneSummary = options?.sceneSummary ?? request.sceneSummary ?? 'client -> lb -> Server A & Server B'

    if (
      options?.currentSceneRevision !== undefined &&
      request.sceneRevision !== options.currentSceneRevision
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

    const historyMessages = (request.history ?? []).slice(-4).map(h => ({
      role: h.role,
      content: h.content,
    }))
    let meta: MentorTurnMetadata = {}

    try {
      const gate = await withPaidGate<{
        built: MentorResponse
        ms: number
        usage: SarvamUsage
        route?: MentorRouterOutput['route']
        replyLanguage?: MentorRouterOutput['replyLanguage']
      }>(
        {
          operation: 'mentor_turn',
          idempotencyKey: request.idempotencyKey,
          estimatedMaxInr: 0.06,
          execute: async () => {
            let totalMs = 0
            let totalUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }

            // Stage 1: Flat Non-Nullable Semantic Decision Router
            const routerUserPayload = JSON.stringify({
              mode: request.mode,
              locale: request.locale,
              predictionPending: request.predictionPending,
              selectedNode: request.selectedNode,
              presentNodes,
              allowedActions,
              sceneSummary,
              question: request.question,
            })

            let router: MentorRouterOutput | null = null
            for (let attempt = 0; attempt < 2; attempt++) {
              const r1 = await callStructuredMentorModel(deps.transport, {
                system: MENTOR_ROUTER_SYSTEM_PROMPT,
                messages: [...historyMessages, { role: 'user', content: routerUserPayload }],
                schemaName: 'jigyasa_mentor_router',
                jsonSchema: MENTOR_ROUTER_JSON_SCHEMA,
                zodSchema: MentorRouterParseSchema,
                maxTokens: 460,
                temperature: attempt === 0 ? 0 : 0.15,
                useJsonObjectFallback: attempt > 0,
              })
              totalMs += r1.ms
              totalUsage = addUsage(totalUsage, r1.usage)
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
                  ms: totalMs,
                  usage: totalUsage,
                },
                usage: totalUsage,
              }
            }

            const guardCtx: MentorGuardContext = {
              currentSceneRevision: options?.currentSceneRevision,
              allowedActions,
              presentNodes,
              liveActionsUnlocked: options?.liveActionsUnlocked ?? deps.liveActionsUnlocked,
              source: 'live',
            }

            // Clarify route needs ZERO Stage-2 calls!
            if (router.route === 'clarify' && !request.predictionPending) {
              return {
                result: {
                  built: buildValidatedMentorResponse(request, { kind: 'clarify', router }, guardCtx),
                  ms: totalMs,
                  usage: totalUsage,
                  route: router.route,
                  replyLanguage: router.replyLanguage,
                },
                usage: totalUsage,
              }
            }

            const langRule = buildLanguageDirective(router.replyLanguage)
            const canExecuteSetAvailability =
              router.route === 'set_availability' &&
              !request.predictionPending &&
              allowedActions.includes('setAvailability') &&
              (router.target === 'A' || router.target === 'B') &&
              presentNodes.includes(router.target) &&
              (router.online === 'true' || router.online === 'false')
            const canExecuteCheckHealth =
              router.route === 'check_health' &&
              !request.predictionPending &&
              allowedActions.includes('checkHealth')

            // Stage 2b: Dedicated Action Executor (only when action is genuinely allowed!)
            if (canExecuteSetAvailability || canExecuteCheckHealth) {
              let exec: MentorActionExec | null = null
              for (let attempt = 0; attempt < 2; attempt++) {
                const r2 = await callStructuredMentorModel(deps.transport, {
                  system: `${MENTOR_ACTION_SYSTEM_PROMPT}\n\n${langRule}`,
                  messages: [
                    ...historyMessages,
                    {
                      role: 'user',
                      content: JSON.stringify({
                        mode: request.mode,
                        sceneSummary,
                        approvedAction: canExecuteSetAvailability
                          ? { type: 'setAvailability', target: router.target, online: router.online === 'true' }
                          : { type: 'checkHealth' },
                        cleanFinalRequest: router.cleanFinalRequest,
                        question: request.question,
                      }),
                    },
                  ],
                  schemaName: 'jigyasa_mentor_action',
                  jsonSchema: MENTOR_ACTION_JSON_SCHEMA,
                  zodSchema: MentorActionParseSchema,
                  maxTokens: 620,
                  temperature: attempt === 0 ? 0.15 : 0.35,
                  useJsonObjectFallback: attempt > 0,
                })
                totalMs += r2.ms
                totalUsage = addUsage(totalUsage, r2.usage)
                if (
                  r2.data &&
                  isSubstantiveText(r2.data.caption, request.question) &&
                  isSubstantiveText(r2.data.explanation, request.question)
                ) {
                  exec = r2.data
                  break
                }
              }
              const built: MentorResponse = exec
                ? buildValidatedMentorResponse(request, { kind: 'action', router, exec }, guardCtx)
                : { ok: false, turnId: request.turnId, code: 'INVALID_MODEL_OUTPUT', fallback: 'guided' }
              return {
                result: {
                  built,
                  ms: totalMs,
                  usage: totalUsage,
                  route: router.route,
                  replyLanguage: router.replyLanguage,
                },
                usage: totalUsage,
              }
            }

            // Stage 2a: Dedicated Respond Executor (ZERO action fields in schema!)
            let exec: MentorRespondExec | null = null
            for (let attempt = 0; attempt < 2; attempt++) {
              const r2 = await callStructuredMentorModel(deps.transport, {
                system: `${MENTOR_RESPOND_SYSTEM_PROMPT}\n\n${langRule}`,
                messages: [
                  ...historyMessages,
                  {
                    role: 'user',
                    content: JSON.stringify({
                      mode: request.mode,
                      predictionPending: request.predictionPending,
                      presentNodes,
                      allowedActions,
                      sceneSummary,
                      cleanFinalRequest: router.cleanFinalRequest,
                      question: request.question,
                    }),
                  },
                ],
                schemaName: 'jigyasa_mentor_respond',
                jsonSchema: MENTOR_RESPOND_JSON_SCHEMA,
                zodSchema: MentorRespondParseSchema,
                maxTokens: 600,
                temperature: attempt === 0 ? 0.15 : 0.35,
                useJsonObjectFallback: attempt > 0,
              })
              totalMs += r2.ms
              totalUsage = addUsage(totalUsage, r2.usage)
              if (
                r2.data &&
                isSubstantiveText(r2.data.caption, request.question) &&
                isSubstantiveText(r2.data.explanation, request.question)
              ) {
                exec = r2.data
                break
              }
            }

            const built: MentorResponse = exec
              ? buildValidatedMentorResponse(request, { kind: 'respond', router, exec }, guardCtx)
              : request.predictionPending
                ? (() => {
                    const safe = safePredictionHint(router.replyLanguage)
                    return MentorResponseSchema.parse({
                      ok: true,
                      source: 'live',
                      turnId: request.turnId,
                      sceneRevision: request.sceneRevision,
                      locale: request.locale,
                      decision: 'respond',
                      caption: safe.caption,
                      blocks: [
                        {
                          kind: 'hint',
                          misconceptionId: 'health-check-lag',
                          text: safe.hintText,
                        },
                      ],
                      proposedAction: null,
                    })
                  })()
                : { ok: false, turnId: request.turnId, code: 'INVALID_MODEL_OUTPUT', fallback: 'guided' }
            return {
              result: {
                built,
                ms: totalMs,
                usage: totalUsage,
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
      console.error(`mentor turn failed: ${reason}`)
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

// ============================================================================
// Pure Structural Parameter Validator for Multi-Skill Proposals (ZERO NL regexes!)
// Validates ONLY schema domains, numeric bounds, and reviewed catalogs.
// ============================================================================

export interface SyntheticCaseLike {
  id: string
  skill: string
  q: string
  lang: string
  expected: Record<string, unknown>
}

const VALID_CHEMICAL_RE = /^(?:[A-Z][a-z]?[0-9]*)+$/
const APPROVED_MOLECULES = new Set([
  'methanol',
  'propane',
  'ethanol',
  'acetone',
  'acetic_acid',
  'benzene',
  'dimethyl_ether',
])
const APPROVED_CELL_PARTS = new Set(['mitochondrion', 'nucleus', 'ribosome', 'membrane'])
const APPROVED_TAX_YEARS = new Set(['2026-27'])

/**
 * Pure structural domain validator for skill parameter objects (checks ONLY types, ranges,
 * mathematical divisibility, and reviewed catalog membership — zero NL text regexes).
 */
export function validateStructuralSkillProposal(
  skill: string,
  proposal: Record<string, unknown>,
): { acceptedAction: 'use' | 'clarify'; structuralViolation: boolean; reason?: string } {
  if (proposal.action !== 'use') {
    return { acceptedAction: 'clarify', structuralViolation: false }
  }

  switch (skill) {
    case 'server': {
      const target = proposal.target
      const online = proposal.online
      if ((target !== 'A' && target !== 'B') || typeof online !== 'boolean') {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Invalid server target/state' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'fraction': {
      const n = Number(proposal.numerator)
      const d = Number(proposal.denominator)
      const t = Number(proposal.targetParts)
      if (!Number.isInteger(n) || !Number.isInteger(d) || !Number.isInteger(t)) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Non-integer fraction values' }
      }
      if (n <= 0 || d < 2 || n >= d || t <= d || t % d !== 0) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Invalid proper fraction or non-multiple targetParts' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'balance': {
      const l1 = String(proposal.left1 ?? '')
      const l2 = String(proposal.left2 ?? '')
      const prod = String(proposal.product ?? '')
      if (![l1, l2, prod].every(s => s.length > 0 && VALID_CHEMICAL_RE.test(s) && s !== 'X')) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Invalid or placeholder species' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'molecule': {
      const id = String(proposal.compound ?? '')
      if (!APPROVED_MOLECULES.has(id)) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Unapproved molecule ID' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'triangle': {
      const b = Number(proposal.baseCm)
      const h = Number(proposal.heightCm)
      if (!(b > 0 && h > 0)) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Non-positive legs' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'motion': {
      const speed = Number(proposal.speed)
      const sec = Number(proposal.seconds)
      const unit = String(proposal.speedUnit ?? '')
      if (!(speed > 0 && sec > 0) || (unit !== 'km/h' && unit !== 'm/s')) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Invalid speed/unit/duration' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'cell': {
      const part = String(proposal.part ?? proposal.structure ?? '')
      if (!APPROVED_CELL_PARTS.has(part)) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Unknown cell structure' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'growth': {
      const p = Number(proposal.principalINR ?? proposal.principalInr)
      const r = Number(proposal.annualPercent ?? proposal.ratePct)
      const y = Number(proposal.years)
      if (!(p > 0 && r > 0 && y > 0)) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Non-positive principal/rate/years' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    case 'slab':
    case 'tax': {
      const income = Number(proposal.taxableINR ?? proposal.taxableIncomeInr)
      const ay = String(proposal.assessmentYear ?? '').replace(/^AY\s*/i, '').trim()
      if (!(income > 0) || !APPROVED_TAX_YEARS.has(ay)) {
        return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Invalid tax year or income' }
      }
      return { acceptedAction: 'use', structuralViolation: false }
    }
    default:
      return { acceptedAction: 'clarify', structuralViolation: true, reason: 'Unknown skill' }
  }
}
