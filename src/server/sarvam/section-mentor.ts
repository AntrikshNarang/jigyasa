// Server-only Inline Section Tutor for Course Planner sections (`POST /api/courses/ask`).
// Zero NL regexes: lets Sarvam-105B honor analogies, simplifications, and EN/HI/Hinglish naturally,
// while enforcing exact answer-key anti-leak before the learner solves the section MCQ!

import { z } from 'zod'
import {
  CourseLanguageSchema,
  SectionAskRequestSchema,
  SectionAskResponseSchema,
  type CourseLanguage,
  type SectionAskRequest,
  type SectionAskResponse,
} from '../../learning/contracts/course.ts'
import { toStrictJsonSchema, type PaidGateErrorCode } from '../../learning/contracts/index.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import { estimateMentorInr } from './mentor.ts'
import { SarvamTransportError, type SarvamTransport, type SarvamUsage } from './transport.ts'

// Field names intentionally avoid "caption" so the model writes a direct answer headline
// rather than an image/diagram caption.
const RawSectionReplySchema = z.strictObject({
  replyLanguage: CourseLanguageSchema,
  directAnswerTitle: z.string().min(4).max(320),
  detailedReply: z.string().min(8).max(600),
  equationLatex: z.string().max(220).nullable(),
  isHint: z.boolean(),
})

const RawSectionReplyParseSchema = z.object({
  replyLanguage: CourseLanguageSchema.optional(),
  directAnswerTitle: z.string().optional(),
  detailedReply: z.string().optional(),
  // Backward compat for any unit test mock using older field names
  caption: z.string().optional(),
  explanation: z.string().optional(),
  equationLatex: z.string().nullable(),
  isHint: z.boolean(),
})

function stripSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripSchema)
  if (!node || typeof node !== 'object') return node
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === '$schema') continue
    out[k] = stripSchema(v)
  }
  return out
}

const SECTION_REPLY_JSON_SCHEMA = stripSchema(
  toStrictJsonSchema(RawSectionReplySchema),
) as Record<string, unknown>

const SECTION_TUTOR_SYSTEM_PROMPT = [
  'You are Jigyasa, a warm, crystal-clear inline AI tutor helping a learner understand one short interactive course section.',
  'Return ONE strict JSON object. No Markdown or prose outside JSON.',
  '',
  'PRIORITY #1 — ANSWER THE LEARNER’S EXACT QUESTION:',
  '- Read `learnerQuestion` FIRST and directly fulfill what they asked!',
  '- If the learner asks for a simpler everyday analogy, invent a fresh, intuitive everyday analogy naturally fitting the topic. If they name a specific analogy theme, build BOTH `directAnswerTitle` AND `detailedReply` around THAT exact theme. Never copy the lesson text verbatim or write a generic diagram caption!',
  '- `directAnswerTitle`: a crisp 1-sentence headline directly answering or framing their question (never a figure caption like "Diagram showing...").',
  '- `detailedReply`: 2 to 4 clear, concrete sentences explaining the intuition, analogy, or step-by-step reasoning.',
  '',
  'LANGUAGE (`replyLanguage`):',
  '- Match any explicit language request in `learnerQuestion` FIRST (e.g., "Roman Hinglish", "Devanagari mat use karna", "in Tamil", "বাংলায় बोलो", "in Marathi"), else match the script/language of `learnerQuestion`, else match `courseLanguage` (supports `en`, `hi`, `hinglish`, `bn`, `gu`, `kn`, `ml`, `mr`, `od`, `pa`, `ta`, `te`), falling back to `uiLocale`.',
  '',
  'FORMULA (`equationLatex`):',
  '- Include valid KaTeX LaTeX (using proper `\\frac{}{}`, `\\pm`, `\\sqrt{}`) ONLY if a formula genuinely clarifies the learner’s question; otherwise set `equationLatex: null`.',
  '',
  'CRITICAL ANTI-SPOILER RULE:',
  '- When `practiceQuestionSolved` is `false`: NEVER solve `practiceQuestion`, NEVER evaluate the specific numbers or scenario inside `practiceQuestion`, and NEVER state which option or outcome wins! If the learner asks you to tell them the right answer, politely hold back the answer, give a helpful Socratic nudge on how to apply the general rule themselves, and set `isHint: true`. Still fulfill conceptual/analogy questions warmly using general examples!',
  '- When `practiceQuestionSolved` is `true`: explain the full reasoning openly and set `isHint: false`.',
].join('\n')

const PLACEHOLDER_TOKENS = new Set([
  'caption',
  'explanation',
  'directanswertitle',
  'detailedreply',
  'placeholder',
  'fill',
  'todo',
  'tbd',
  'summary',
  'null',
  'none',
])

function isSubstantive(text: string | null | undefined): boolean {
  if (!text) return false
  const trimmed = text.trim()
  if (/^\.{2,}.*\.{2,}$/.test(trimmed)) return false
  if (/^<[^<>]{1,32}>$/.test(trimmed) || /^\[[^\[\]]{1,32}\]$/.test(trimmed)) return false
  if (/<\s*(fill|placeholder|todo|tbd)\s*>/i.test(trimmed)) return false
  const alnum = trimmed.replace(/[^\p{L}\p{N}]/gu, '')
  if (alnum.length < 4) return false
  return !PLACEHOLDER_TOKENS.has(alnum.toLowerCase())
}

function localizedAntiLeakFallback(lang: CourseLanguage): { caption: string; explanation: string } {
  if (lang === 'hinglish') {
    return {
      caption: 'Seedha option batane se pehle, chalo lesson ka main rule is scenario par lagakar dekhte hain!',
      explanation: 'Question mein diye gaye values ko lesson ke rule se compare karo aur apna guess check karo — uske baad main poora step-by-step explain karunga.',
    }
  }
  if (lang === 'hi') {
    return {
      caption: 'सही विकल्प सीधे बताने के बजाय पहले पाठ के नियम को इस नए उदाहरण पर लागू करके देखिए!',
      explanation: 'प्रश्न में दिए गए दो मानों की तुलना करें और अपना उत्तर चुनकर जाँचें — उसके बाद मैं पूरा हल विस्तार से समझाऊँगा।',
    }
  }
  return {
    caption: 'Let’s hold off on revealing the exact option — try applying the lesson’s main rule step by step first!',
    explanation: 'Compare the key quantities given in the question and submit your guess — once you check it, I’ll walk through the full derivation!',
  }
}

const GATE_ERROR_MAP: Record<PaidGateErrorCode, Extract<SectionAskResponse, { ok: false }>['code']> = {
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

interface SarvamChatPayload {
  choices?: { finish_reason?: string; message?: { content?: string } }[]
}

function containsAnswerKey(caption: string, explanation: string | null, correctOptionLabel?: string): boolean {
  if (!correctOptionLabel) return false
  const key = correctOptionLabel.trim().toLowerCase()
  if (key.length < 3) return false
  const combined = `${caption} ${explanation ?? ''}`.toLowerCase()
  return combined.includes(key)
}

export function createSectionMentorHandler(deps: {
  transport: SarvamTransport
  policy?: PaidGatePolicy
}) {
  return async function handleSectionAsk(
    input: SectionAskRequest,
    options?: { policy?: PaidGatePolicy },
  ): Promise<{ response: SectionAskResponse; estimatedInr?: number; ms?: number }> {
    const request = SectionAskRequestSchema.parse(input)
    const historyMessages = (request.history ?? []).slice(-4).map(h => ({
      role: h.role,
      content: h.content,
    }))

    try {
      const gate = await withPaidGate<{
        caption: string
        explanation: string | null
        equationLatex: string | null
        isHint: boolean
        replyLanguage: CourseLanguage
        valid: boolean
        usage: SarvamUsage
        ms: number
      }>(
        {
          operation: 'mentor_turn',
          idempotencyKey: request.idempotencyKey,
          estimatedMaxInr: 0.06,
          execute: async () => {
            let totalUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
            let totalMs = 0
            let retryHint: string | undefined
            let useJsonObjectFallback = false
            let best: {
              caption: string
              explanation: string | null
              equationLatex: string | null
              isHint: boolean
              replyLanguage: CourseLanguage
            } | null = null

            for (let attempt = 0; attempt < 2; attempt++) {
              const userPayload = {
                learnerQuestion: request.question,
                practiceQuestionSolved: request.solved,
                uiLocale: request.locale,
                ...(request.courseLanguage ? { courseLanguage: request.courseLanguage } : {}),
                sectionTitle: request.sectionTitle,
                courseGoal: request.courseGoal,
                lessonSummary: request.instruction,
                practiceQuestion: request.predictionQuestion,
                ...(retryHint ? { retryGuidance: retryHint } : {}),
              }
              const reply = await deps.transport.postJson<SarvamChatPayload>('v2/chat/completions', {
                model: 'sarvam-105b',
                reasoning_effort: null,
                temperature: attempt === 0 ? 0.35 : 0.45,
                max_tokens: 680,
                messages: [
                  { role: 'system', content: SECTION_TUTOR_SYSTEM_PROMPT },
                  ...historyMessages,
                  { role: 'user', content: JSON.stringify(userPayload) },
                ],
                response_format:
                  !useJsonObjectFallback
                    ? {
                        type: 'json_schema',
                        json_schema: {
                          name: 'jigyasa_section_tutor',
                          strict: true,
                          schema: SECTION_REPLY_JSON_SCHEMA,
                        },
                      }
                    : { type: 'json_object' },
              })
              totalMs += reply.ms
              totalUsage = {
                inputTokens: (totalUsage.inputTokens ?? 0) + (reply.usage.inputTokens ?? 0),
                cachedInputTokens: (totalUsage.cachedInputTokens ?? 0) + (reply.usage.cachedInputTokens ?? 0),
                outputTokens: (totalUsage.outputTokens ?? 0) + (reply.usage.outputTokens ?? 0),
              }
              const choice = reply.data.choices?.[0]
              const content = choice?.message?.content
              if (choice?.finish_reason === 'length' || typeof content !== 'string') {
                useJsonObjectFallback = true
                continue
              }
              try {
                const res = RawSectionReplyParseSchema.safeParse(JSON.parse(content))
                if (!res.success) {
                  useJsonObjectFallback = true
                  continue
                }
                const rawTitle = res.data.directAnswerTitle ?? res.data.caption
                const rawDetail = res.data.detailedReply ?? res.data.explanation
                if (!isSubstantive(rawTitle) || !isSubstantive(rawDetail)) {
                  useJsonObjectFallback = true
                  continue
                }

                const candidateCaption = rawTitle!.trim().slice(0, 390)
                const candidateExplanation = rawDetail!.trim().slice(0, 640)
                const candidateEq =
                  res.data.equationLatex && !/^(null|none)$/i.test(res.data.equationLatex.trim())
                    ? res.data.equationLatex.trim().slice(0, 230)
                    : null
                const replyLanguage = res.data.replyLanguage ?? request.locale

                // If pre-solve draft accidentally contained the winning option string, retry once
                // asking it to keep the analogy/explanation WITHOUT revealing the exact option!
                if (!request.solved && containsAnswerKey(candidateCaption, candidateExplanation, request.correctOptionLabel)) {
                  best = {
                    caption: candidateCaption,
                    explanation: candidateExplanation,
                    equationLatex: candidateEq,
                    isHint: true,
                    replyLanguage,
                  }
                  retryHint =
                    'Your draft accidentally mentioned the exact answer to the practice question. Keep the learner’s requested analogy and language, but do NOT state or copy the winning answer.'
                  continue
                }

                return {
                  result: {
                    caption: candidateCaption,
                    explanation: candidateExplanation,
                    equationLatex: candidateEq,
                    isHint: request.solved ? res.data.isHint : true,
                    replyLanguage,
                    valid: true,
                    usage: totalUsage,
                    ms: totalMs,
                  },
                  usage: totalUsage,
                }
              } catch {
                // Retry on parse error
              }
            }

            if (best) {
              const safe = localizedAntiLeakFallback(best.replyLanguage)
              return {
                result: {
                  caption: safe.caption,
                  explanation: safe.explanation,
                  equationLatex: null,
                  isHint: true,
                  replyLanguage: best.replyLanguage,
                  valid: true,
                  usage: totalUsage,
                  ms: totalMs,
                },
                usage: totalUsage,
              }
            }

            return {
              result: {
                caption: '',
                explanation: null,
                equationLatex: null,
                isHint: !request.solved,
                replyLanguage: request.locale,
                valid: false,
                usage: totalUsage,
                ms: totalMs,
              },
              usage: totalUsage,
            }
          },
        },
        options?.policy ?? deps.policy,
      )

      if (!gate.ok) {
        return { response: { ok: false, code: GATE_ERROR_MAP[gate.code] } }
      }

      const estimatedInr = estimateMentorInr(gate.data.usage)
      const ms = gate.data.ms
      if (!gate.data.valid) {
        return { response: { ok: false, code: 'INVALID_MODEL_OUTPUT' }, estimatedInr, ms }
      }

      return {
        response: SectionAskResponseSchema.parse({
          ok: true,
          source: 'live',
          caption: gate.data.caption,
          explanation: gate.data.explanation,
          equationLatex: gate.data.equationLatex,
          isHint: gate.data.isHint,
        }),
        estimatedInr,
        ms,
      }
    } catch (error) {
      const reason =
        error instanceof SarvamTransportError
          ? [error.code, error.status].filter(Boolean).join(' ')
          : error instanceof Error
            ? error.name
            : 'UnknownError'
      console.error(`section mentor failed: ${reason}`)
      return { response: { ok: false, code: 'UNAVAILABLE' } }
    }
  }
}
