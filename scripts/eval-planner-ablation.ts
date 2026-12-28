#!/usr/bin/env node
/**
 * Controlled P_A / P_B / P_C Course Planner Ablation across 10 strictly UNSEEN
 * single-domain & cross-domain goals in English, Hindi (Devanagari), and Hinglish.
 *
 * ZERO test goals or test phrases appear in any candidate system prompt.
 *
 * Candidates:
 * - P_A_pr25_baseline: Existing PR #25 single-shot generateOutline + generateSection + checkSection (0 retry, 1400 tok, keyword visuals, Devanagari-only HI)
 * - P_B_repair_loop:   PR #25 + 2400 tok + relaxed parser + 1 truncation retry + 1 critique-driven repair retry on checkSection rejection
 * - P_C_two_stage_gen: Zero-NL-regex Two-Stage Visual/Pedagogy Router -> Dedicated Focused Section Generator (9 skills + interactive-flow + equation-steps + concept-only) -> Blind Verifier + 1 Critique Repair + Native EN/HI/Hinglish
 *
 * Usage:
 *   node --env-file=.env scripts/eval-planner-ablation.ts --live
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import { toStrictJsonSchema, type Locale } from '../src/learning/contracts/common.ts'
import type { ExpandedSection } from '../src/learning/contracts/course.ts'
import { invalidAnswer, invalidMath } from '../src/learning/plannerQuality.ts'
import {
  alignFlowStepsTopologically,
  EquationStepSchema,
  InteractiveFlowEdgeSchema,
  InteractiveFlowNodeSchema,
  InteractiveFlowStepSchema,
} from '../src/learning/skills/runtime-schema.ts'
import { COURSE_VISUALS } from '../src/learning/visuals.ts'
import { createDevEvalPolicy, withPaidGate } from '../src/server/policy/gateway.ts'
import { estimateMentorInr } from '../src/server/sarvam/mentor.ts'
import { checkSection, generateOutline, generateSection } from '../src/server/sarvam/planner.ts'
import { createSarvamTransport, type SarvamTransport, type SarvamUsage } from '../src/server/sarvam/transport.ts'

if (!process.argv.includes('--live')) {
  console.error('Refusing to run live planner ablation without --live flag (0 paid calls made).')
  process.exit(1)
}

interface PlannerAblationCase {
  id: string
  domain: string
  goal: string
  experience: string
  minutes: number
  locale: Locale
  expectedLang: 'en' | 'hi' | 'hinglish'
  expectedVisualFamily: 'skill' | 'flow' | 'equation' | 'concept'
  expectedSkillId?: string
  expectOptionalPrimer?: boolean
}

const CASES: readonly PlannerAblationCase[] = [
  {
    id: 'pl-01',
    domain: 'cross-cdn-lb',
    goal: 'How CDN edge caching and origin load balancers work together',
    experience: 'I know HTTP basics, never configured a CDN',
    minutes: 20,
    locale: 'en',
    expectedLang: 'en',
    expectedVisualFamily: 'flow',
  },
  {
    id: 'pl-02',
    domain: 'hi-compound-interest',
    goal: 'मुझे समझना है कि चक्रवृद्धि ब्याज कैसे काम करता है',
    experience: 'मुझे साधारण ब्याज आता है',
    minutes: 20,
    locale: 'hi',
    expectedLang: 'hi',
    expectedVisualFamily: 'skill',
    expectedSkillId: 'growth',
  },
  {
    id: 'pl-03',
    domain: 'hinglish-upi-rollback',
    goal: 'UPI payment fail hone par rollback aur idempotency kaise kaam karta hai Hinglish mein samjhao',
    experience: 'Basic UPI use kiya hai',
    minutes: 20,
    locale: 'hi',
    expectedLang: 'hinglish',
    expectedVisualFamily: 'flow',
  },
  {
    id: 'pl-04',
    domain: 'math-quadratics',
    goal: 'Solving quadratic equations by factoring and the quadratic formula',
    experience: 'I know linear equations',
    minutes: 20,
    locale: 'en',
    expectedLang: 'en',
    expectedVisualFamily: 'equation',
  },
  {
    id: 'pl-05',
    domain: 'hi-physics-motion',
    goal: 'गाड़ी की चाल, दूरी और समय का संबंध कैसे काम करता है',
    experience: 'शुरुआती',
    minutes: 15,
    locale: 'hi',
    expectedLang: 'hi',
    expectedVisualFamily: 'skill',
    expectedSkillId: 'motion',
  },
  {
    id: 'pl-06',
    domain: 'bio-digestion-enzymes',
    goal: 'How enzymes break down carbohydrates and proteins in the human digestive system',
    experience: 'High school biology',
    minutes: 20,
    locale: 'en',
    expectedLang: 'en',
    expectedVisualFamily: 'flow',
  },
  {
    id: 'pl-07',
    domain: 'softskill-tech-demo',
    goal: 'How to structure a 5-minute technical product demo for judges',
    experience: 'I have built projects before, struggle with pacing',
    minutes: 15,
    locale: 'en',
    expectedLang: 'en',
    expectedVisualFamily: 'concept',
  },
  {
    id: 'pl-08',
    domain: 'cross-chem-ocean',
    goal: 'How ocean acidification changes carbonate chemistry and coral shells',
    experience: 'Basic pH scale',
    minutes: 20,
    locale: 'en',
    expectedLang: 'en',
    expectedVisualFamily: 'flow',
  },
  {
    id: 'pl-09',
    domain: 'india-tax-slabs',
    goal: 'Understanding India new-regime income tax slabs vs flat tax myths',
    experience: 'Salaried fresher',
    minutes: 15,
    locale: 'en',
    expectedLang: 'en',
    expectedVisualFamily: 'skill',
    expectedSkillId: 'slab',
  },
  {
    id: 'pl-10',
    domain: 'hinglish-db-btree',
    goal: 'Database indexing mein B-Tree aur binary search kaise fast lookup dete hain Hinglish mein',
    experience: 'Arrays aur loops aate hain',
    minutes: 20,
    locale: 'en',
    expectedLang: 'hinglish',
    expectedVisualFamily: 'flow',
  },
]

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

function addUsage(a: SarvamUsage, b: SarvamUsage): SarvamUsage {
  return {
    inputTokens: (a.inputTokens ?? 0) + (b.inputTokens ?? 0),
    cachedInputTokens: (a.cachedInputTokens ?? 0) + (b.cachedInputTokens ?? 0),
    outputTokens: (a.outputTokens ?? 0) + (b.outputTokens ?? 0),
  }
}

function matchesLang(text: string, expected: 'en' | 'hi' | 'hinglish'): boolean {
  const letters = text.match(/\p{L}/gu) ?? []
  if (letters.length < 10) return false
  const devShare = letters.filter(c => /\p{Script=Devanagari}/u.test(c)).length / letters.length
  if (expected === 'hi') return devShare >= 0.45
  if (expected === 'en') return devShare < 0.2
  // Hinglish: predominantly Latin script with Roman Hindi connectors
  return devShare < 0.3 && /\b(hai|hain|hota|hoti|mein|ke|ka|ki|aur|ko|se|par|karta|karti|karne|jaata|taaki|jab|toh|agar)\b/i.test(text)
}

interface ChatPayload {
  choices?: { finish_reason?: string; message?: { content?: string } }[]
}

async function callJson<T>(
  transport: SarvamTransport,
  args: {
    name: string
    system: string
    user: object
    jsonSchema: Record<string, unknown>
    parseSchema: z.ZodType<T>
    maxTokens: number
    temperature?: number
  },
): Promise<{ data: T | null; usage: SarvamUsage; ms: number; truncated: boolean }> {
  const reply = await transport.postJson<ChatPayload>('v2/chat/completions', {
    model: 'sarvam-105b',
    reasoning_effort: null,
    temperature: args.temperature ?? 0.2,
    max_tokens: args.maxTokens,
    messages: [
      { role: 'system', content: args.system },
      { role: 'user', content: JSON.stringify(args.user) },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: { name: args.name, strict: true, schema: args.jsonSchema },
    },
  })
  const choice = reply.data.choices?.[0]
  const content = choice?.message?.content
  const truncated = choice?.finish_reason === 'length'
  if (truncated || typeof content !== 'string' || !content.trim()) {
    return { data: null, usage: reply.usage, ms: reply.ms, truncated }
  }
  try {
    const parsed = args.parseSchema.safeParse(JSON.parse(content))
    return { data: parsed.success ? parsed.data : null, usage: reply.usage, ms: reply.ms, truncated: false }
  } catch {
    return { data: null, usage: reply.usage, ms: reply.ms, truncated: false }
  }
}

// ============================================================================
// Candidate C Schemas (Zero NL Regexes: Flat Non-Nullable Visual Router -> Focused Generator -> Blind Verifier + Repair)
// ============================================================================

const COutlineSchema = z.strictObject({
  canPlan: z.boolean(),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  objectives: z
    .array(
      z.strictObject({
        title: z.string().min(3).max(120),
        optional: z.boolean(),
        exerciseType: z.enum(['concept_check', 'prediction_mcq']),
      }),
    )
    .min(3)
    .max(5),
})

const COutlineParseSchema = z.object({
  canPlan: z.boolean(),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  objectives: z
    .array(
      z.object({
        title: z.string().min(3),
        optional: z.boolean(),
        exerciseType: z.enum(['concept_check', 'prediction_mcq']),
      }),
    )
    .min(3)
    .max(6),
})

const CVisualRouterSchema = z.strictObject({
  rationale: z.string().max(220),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  visualKind: z.enum([
    'interactive-flow',
    'equation-steps',
    'concept-only',
    'network-failover',
    'fraction',
    'triangle',
    'motion',
    'cell',
    'growth',
    'slab',
    'balance',
    'molecule',
  ]),
  teachingAngle: z.string().max(200),
})

const CVisualRouterParseSchema = z.object({
  rationale: z.string(),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  visualKind: CVisualRouterSchema.shape.visualKind,
  teachingAngle: z.string(),
})

const CBaseSectionFields = {
  lesson: z.string().min(40).max(760),
  question: z.string().min(8).max(280),
  explanation: z.string().min(10).max(460),
  correctAnswer: z.string().min(1).max(160),
  wrongAnswers: z.array(z.string().min(1).max(160)).min(2).max(2),
  hints: z.array(z.string().min(5).max(220)).min(2).max(2),
}

const CTextSectionSchema = z.strictObject(CBaseSectionFields)
const CFlowSectionSchema = z.strictObject({
  ...CBaseSectionFields,
  flowNodes: z.array(InteractiveFlowNodeSchema).min(3).max(6),
  flowEdges: z.array(InteractiveFlowEdgeSchema).min(2).max(9),
  flowSteps: z.array(InteractiveFlowStepSchema).min(2).max(5),
})
const CEqSectionSchema = z.strictObject({
  ...CBaseSectionFields,
  equationSteps: z.array(EquationStepSchema).min(2).max(5),
})

const CBaseParseFields = {
  lesson: z.string().min(20),
  question: z.string().min(6),
  explanation: z.string().min(8),
  correctAnswer: z.string().min(1),
  wrongAnswers: z.array(z.string().min(1)).min(2).max(2),
  hints: z.array(z.string().min(3)).min(2).max(2),
}
const CTextParseSchema = z.object(CBaseParseFields)
const CFlowParseSchema = z.object({
  ...CBaseParseFields,
  flowNodes: z.array(InteractiveFlowNodeSchema).min(3).max(7),
  flowEdges: z.array(InteractiveFlowEdgeSchema).min(2).max(10),
  flowSteps: z.array(InteractiveFlowStepSchema).min(2).max(6),
})
const CEqParseSchema = z.object({
  ...CBaseParseFields,
  equationSteps: z.array(EquationStepSchema).min(2).max(6),
})

const CCheckSchema = z.strictObject({
  working: z.string().min(20).max(900),
  isAboutTitle: z.boolean(),
  lessonIsCorrect: z.boolean(),
  defensibleOptions: z.array(z.enum(['option-1', 'option-2', 'option-3'])).max(3),
  answerDisclosed: z.boolean(),
  answer: z.enum(['option-1', 'option-2', 'option-3', 'unclear']),
})
const CCheckParseSchema = z.object({
  working: z.string(),
  isAboutTitle: z.boolean(),
  lessonIsCorrect: z.boolean(),
  defensibleOptions: z.array(z.enum(['option-1', 'option-2', 'option-3'])),
  answerDisclosed: z.boolean(),
  answer: z.enum(['option-1', 'option-2', 'option-3', 'unclear']),
})

const OUTLINE_SCHEMA_JSON = stripSchema(toStrictJsonSchema(COutlineSchema)) as Record<string, unknown>
const ROUTER_SCHEMA_JSON = stripSchema(toStrictJsonSchema(CVisualRouterSchema)) as Record<string, unknown>
const TEXT_SEC_JSON = stripSchema(toStrictJsonSchema(CTextSectionSchema)) as Record<string, unknown>
const FLOW_SEC_JSON = stripSchema(toStrictJsonSchema(CFlowSectionSchema)) as Record<string, unknown>
const EQ_SEC_JSON = stripSchema(toStrictJsonSchema(CEqSectionSchema)) as Record<string, unknown>
const CHECK_SCHEMA_JSON = stripSchema(toStrictJsonSchema(CCheckSchema)) as Record<string, unknown>

function langDirective(lang: 'en' | 'hi' | 'hinglish'): string {
  if (lang === 'hinglish') {
    return 'LANGUAGE (ROMAN HINGLISH): Write EVERY learner-facing string in natural conversational Hinglish (Roman-script Hindi grammar like hai, hota hai, mein, ko, ke, aur mixed with standard English technical nouns). Keep numbers as digits.'
  }
  if (lang === 'hi') {
    return 'LANGUAGE (DEVANAGARI HINDI): Write EVERY learner-facing string in clear, natural Hindi (Devanagari script). Keep familiar technical identifiers, formulas, numbers as digits, and units (HTTP, km/h, m/s, ₹) intact.'
  }
  return 'LANGUAGE (ENGLISH): Write EVERY learner-facing string in crisp, simple English. Write numbers as digits.'
}

const C_OUTLINE_SYSTEM = [
  'You plan structured, multi-module interactive courses for Jigyasa.',
  'Return ONE strict JSON object. Plain text only (no Markdown/emoji).',
  '- Set `canPlan: true` for EVERY legitimate learning goal across any subject (STEM, CS, finance, biology, communication, languages, etc.). Set `canPlan: false` ONLY for unreadable gibberish or harmful/illegal requests.',
  '- Decide `replyLanguage` strictly from the learner’s goal first: if the goal explicitly asks for Hinglish or uses Roman-script Hindi mix -> "hinglish"; if Devanagari or asks for Hindi -> "hi"; otherwise match `locale`.',
  '- Write 3 to 5 distinct, progressive objectives that build toward the full goal without repeating ideas. Write every objective title in `replyLanguage`.',
  '- Respect `alreadyKnows` semantically: mark an objective `optional: true` ONLY if it reviews something the learner already knows (ignore negative clauses like "never used X" — those mean they do NOT know X!).',
].join('\n')

const C_ROUTER_SYSTEM = [
  'You are Jigyasa’s pedagogy and visual modality router for a single course section.',
  'Choose the single BEST `visualKind` purely by semantic fit (NEVER force a narrow specialist skill onto an unrelated topic!):',
  '- Specialist verified skills (choose ONLY for exact topic match):',
  '  • `network-failover`: load balancer round-robin / server health check failover',
  '  • `fraction`: equivalent fraction visual splitting',
  '  • `triangle`: right-triangle Pythagorean theorem',
  '  • `motion`: constant-speed distance = speed × time',
  '  • `cell`: animal cell organelles (nucleus, mitochondrion, ribosome, membrane)',
  '  • `growth`: lump-sum compound vs simple interest growth in INR',
  '  • `slab`: India AY 2026-27 new-regime income tax slabs',
  '  • `balance`: balancing simple 3-species chemical equations (H2O, NH3, Fe2O3, AlCl3)',
  '  • `molecule`: reading skeletal formulas of small organic molecules',
  '- `equation-steps`: math equations, algebra, calculus, formulas, multi-step calculations, or stoichiometry derivations.',
  '- `interactive-flow`: systems, architectures, pipelines, biology/chemistry processes, networks, algorithms, or cause-effect multi-stage flows.',
  '- `concept-only`: communication skills, strategy, writing, or qualitative concepts where a flowchart would feel forced.',
  'Determine `replyLanguage` from `goal` and `sectionTitle` first ("hinglish" for Roman Hindi mix or explicit Hinglish request, "hi" for Devanagari, else `locale`).',
].join('\n')

function buildCSectionPrompt(
  visualKind: string,
  lang: 'en' | 'hi' | 'hinglish',
  facts: string | null,
  critique?: string,
): string {
  const visualInstr =
    visualKind === 'interactive-flow'
      ? '- ALSO generate a clean connected flow (`flowNodes`: 3..6 nodes with unique short lowercase IDs, `flowEdges`: 2..9 directed edges with ZERO orphan nodes and ZERO self-loops, `flowSteps`: 2..5 ordered walkthrough steps referencing exact node IDs).'
      : visualKind === 'equation-steps'
        ? '- ALSO generate `equationSteps`: 2..5 crisp ordered steps (`operationLabel`, valid KaTeX `expressionLatex`, `explanation`).'
        : ''
  return [
    'You write one crisp, accurate interactive lesson section for Jigyasa. Return ONE strict JSON object. No Markdown.',
    '- `lesson`: 3 to 4 concise sentences stating one clear rule/mechanism + 1 concrete worked example.',
    '- `question`: test that rule on a NEW scenario with different numbers/entities (do NOT copy the lesson’s exact worked example or reveal the answer!). Include every fact needed so EXACTLY ONE option follows unambiguously.',
    '- `explanation`: step-by-step check proving why `correctAnswer` is uniquely right.',
    '- `correctAnswer` + 2 plausible `wrongAnswers` (distinct, concise, balanced length) + 2 non-spoiling `hints`.',
    visualInstr,
    facts ? `REVIEWED GROUND-TRUTH FACTS (never contradict these):\n${facts}` : '',
    langDirective(lang),
    critique ? `FIX CRITIQUE FROM INDEPENDENT VERIFIER:\n${critique}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

const C_CHECK_SYSTEM = [
  'You are an independent blind verifier for a course section. You do NOT see the answer key.',
  'Solve the question yourself from scratch in `working` (<= 90 words in English), verifying all arithmetic and facts.',
  '- `isAboutTitle`: true if lesson & question match the title and goal.',
  '- `lessonIsCorrect`: false if the lesson states an untruth or math error.',
  '- `answerDisclosed`: true if the lesson or question gives away the exact answer.',
  '- `defensibleOptions`: every option ID defensible from the stated facts.',
  '- `answer`: the single option ID your working proves, or "unclear" if ambiguous/missing facts/wrong.',
].join('\n')

function buildOptions(question: string, correctAnswer: string, wrongAnswers: readonly string[]) {
  const labels = [correctAnswer.trim(), ...wrongAnswers.map(w => w.trim())]
  const shift = [...question].reduce((s, c) => s + c.codePointAt(0)!, 0) % labels.length
  const options = labels.map((label, i) => ({ id: `option-${((i + shift) % labels.length) + 1}` as 'option-1' | 'option-2' | 'option-3', label }))
  const correctOptionId = options[0].id
  options.sort((a, b) => a.id.localeCompare(b.id))
  return { options, correctOptionId }
}

function validateFlowStruct(nodes: { id: string }[], edges: { from: string; to: string }[], steps: { activeNodeId: string }[]): boolean {
  const ids = new Set(nodes.map(n => n.id))
  if (ids.size !== nodes.length || nodes.length < 3) return false
  const connected = new Set<string>()
  for (const e of edges) {
    if (e.from === e.to || !ids.has(e.from) || !ids.has(e.to)) return false
    connected.add(e.from)
    connected.add(e.to)
  }
  if (nodes.some(n => !connected.has(n.id))) return false
  if (steps.some(s => !ids.has(s.activeNodeId))) return false
  return true
}

function checkVisualFit(visualKind: string, c: PlannerAblationCase): boolean {
  if (c.expectedVisualFamily === 'skill') return visualKind === c.expectedSkillId || visualKind === 'equation-steps'
  if (c.expectedVisualFamily === 'flow') return visualKind === 'interactive-flow' || visualKind === 'equation-steps'
  if (c.expectedVisualFamily === 'equation') return visualKind === 'equation-steps'
  return visualKind === 'concept-only'
}

// ============================================================================
// Runners for P_A, P_B, P_C
// ============================================================================

async function runPA(transport: SarvamTransport) {
  const rows: Record<string, unknown>[] = []
  let outlinesOk = 0
  let sectionsOk = 0
  let langOk = 0
  let visualFit = 0
  let totalInr = 0
  const msList: number[] = []

  for (const c of CASES) {
    const t0 = Date.now()
    let usage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
    const out = await generateOutline(transport, {
      goal: c.goal,
      experience: c.experience,
      minutes: c.minutes,
      locale: c.locale,
      idempotencyKey: `pa-out-${c.id}`,
    })
    usage = addUsage(usage, out.usage)
    let sectionPass = false
    let sectionLangOk = false
    let sectionVisual = 'none'
    let failReason = ''

    if (out.result.ok) {
      outlinesOk += 1
      const targetObj = out.result.value.find(o => !o.skippable) ?? out.result.value[0]
      const sec = await generateSection(transport, {
        courseId: `pa-${c.id}`,
        objectiveId: targetObj.id,
        goal: c.goal,
        experience: c.experience,
        objectiveTitle: targetObj.title,
        exerciseType: targetObj.exerciseType,
        locale: c.locale,
        idempotencyKey: `pa-sec-${c.id}`,
      })
      usage = addUsage(usage, sec.usage)
      if (!sec.result.ok) {
        failReason = `SEC:${sec.result.code}`
      } else {
        sectionVisual = sec.result.value.visual?.skillId ?? 'concept-only'
        const chk = await checkSection(transport, sec.result.value, c.goal)
        usage = addUsage(usage, chk.usage)
        if (chk.result.ok) {
          sectionPass = true
          sectionsOk += 1
          sectionLangOk = matchesLang(`${sec.result.value.instruction} ${sec.result.value.predictionQuestion}`, c.expectedLang)
          if (sectionLangOk) langOk += 1
          if (checkVisualFit(sectionVisual, c)) visualFit += 1
        } else {
          failReason = 'CHECK_REJECTED'
        }
      }
    } else {
      failReason = `OUTLINE:${out.result.code}`
    }

    const ms = Date.now() - t0
    const inr = estimateMentorInr(usage)
    totalInr += inr
    msList.push(ms)
    rows.push({ id: c.id, domain: c.domain, outlineOk: out.result.ok, sectionPass, sectionLangOk, sectionVisual, failReason, ms, inr })
    console.log(
      `[P_A_pr25_baseline ] ${c.id} (${c.domain.padEnd(22)}) out=${out.result.ok ? 'OK' : 'NO'} sec=${sectionPass ? 'PASS' : 'FAIL'} lang=${sectionLangOk ? 'OK' : 'NO'} vis=${sectionVisual.padEnd(16)} ${ms}ms ${failReason}`,
    )
  }

  const sorted = [...msList].sort((a, b) => a - b)
  return {
    candidate: 'P_A_pr25_baseline',
    outlines: `${outlinesOk}/${CASES.length}`,
    sectionsVerified: `${sectionsOk}/${CASES.length}`,
    langMatched: `${langOk}/${CASES.length}`,
    visualFit: `${visualFit}/${CASES.length}`,
    medianMs: sorted[Math.floor(sorted.length / 2)] ?? 0,
    totalInr: Number(totalInr.toFixed(5)),
    rows,
  }
}

async function runPB(transport: SarvamTransport) {
  const rows: Record<string, unknown>[] = []
  let outlinesOk = 0
  let sectionsOk = 0
  let langOk = 0
  let visualFit = 0
  let totalInr = 0
  const msList: number[] = []

  const B_SECTION_PROMPT = (locale: Locale, facts: string | null, critique?: string) =>
    [
      'You write one short, accurate section of a course for Jigyasa. Return ONE strict JSON object. Plain text only.',
      '- lesson: 3 to 4 concise sentences stating one clear rule and 1 concrete example (numbers as digits).',
      '- question: test that rule on a NEW scenario with different numbers/facts; do NOT leak the answer; ensure exactly 1 option is unambiguously right.',
      '- explanation: work through the question step by step.',
      '- correctAnswer + 2 believable wrongAnswers + 2 non-spoiling hints.',
      facts ? `Reviewed facts:\n${facts}` : '',
      locale === 'hi'
        ? 'Write in clear Hindi (Devanagari) keeping technical terms, digits, and units intact.'
        : 'Write in crisp English.',
      critique ? `PREVIOUS DRAFT WAS REJECTED BY VERIFIER. FIX THIS ISSUE:\n${critique}` : '',
    ]
      .filter(Boolean)
      .join('\n')

  for (const c of CASES) {
    const t0 = Date.now()
    let usage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
    // Outline with 1 retry on truncation
    let outlineRes = await generateOutline(transport, {
      goal: c.goal,
      experience: c.experience,
      minutes: c.minutes,
      locale: c.locale,
      idempotencyKey: `pb-out-${c.id}`,
    })
    usage = addUsage(usage, outlineRes.usage)
    if (!outlineRes.result.ok && outlineRes.result.code === 'UNAVAILABLE') {
      outlineRes = await generateOutline(transport, {
        goal: c.goal,
        experience: c.experience,
        minutes: c.minutes,
        locale: c.locale,
        idempotencyKey: `pb-out-r2-${c.id}`,
      })
      usage = addUsage(usage, outlineRes.usage)
    }

    let sectionPass = false
    let sectionLangOk = false
    let sectionVisual = 'concept-only'
    let failReason = ''

    if (outlineRes.result.ok) {
      outlinesOk += 1
      const targetObj = outlineRes.result.value.find(o => !o.skippable) ?? outlineRes.result.value[0]
      let critique: string | undefined
      for (let attempt = 0; attempt < 2; attempt++) {
        const draft = await callJson(transport, {
          name: 'pb_section',
          system: B_SECTION_PROMPT(c.locale, null, critique),
          user: { goal: c.goal, alreadyKnows: c.experience, sectionTitle: targetObj.title },
          jsonSchema: TEXT_SEC_JSON,
          parseSchema: CTextParseSchema,
          maxTokens: 2400,
          temperature: attempt === 0 ? 0.2 : 0.35,
        })
        usage = addUsage(usage, draft.usage)
        if (!draft.data) {
          critique = 'Previous response truncated or malformed JSON. Keep sentences concise and complete.'
          failReason = draft.truncated ? 'TRUNCATED' : 'BAD_JSON'
          continue
        }
        const { options, correctOptionId } = buildOptions(draft.data.question, draft.data.correctAnswer, draft.data.wrongAnswers)
        const sec: ExpandedSection = {
          objectiveId: targetObj.id,
          locale: c.locale,
          title: targetObj.title,
          instruction: draft.data.lesson.trim().slice(0, 900),
          activityId: 'concept-check',
          formatLabel: c.locale === 'hi' ? 'पाठ और एक सवाल' : 'Short lesson and one question',
          predictionQuestion: draft.data.question.trim().slice(0, 320),
          options,
          correctOptionId,
          hints: draft.data.hints.map(h => h.trim().slice(0, 220)),
          explanation: draft.data.explanation.trim().slice(0, 500),
        }
        if (invalidAnswer(sec)) {
          critique = 'A calculation in the lesson or answer options was arithmetically wrong. Recompute carefully.'
          failReason = 'INVALID_MATH'
          continue
        }
        const chk = await callJson(transport, {
          name: 'pb_check',
          system: C_CHECK_SYSTEM,
          user: { goal: c.goal, title: sec.title, lesson: sec.instruction, question: sec.predictionQuestion, options: sec.options },
          jsonSchema: CHECK_SCHEMA_JSON,
          parseSchema: CCheckParseSchema,
          maxTokens: 1100,
          temperature: 0,
        })
        usage = addUsage(usage, chk.usage)
        const ok =
          chk.data &&
          chk.data.isAboutTitle &&
          chk.data.lessonIsCorrect &&
          !chk.data.answerDisclosed &&
          chk.data.defensibleOptions.length === 1 &&
          chk.data.answer === correctOptionId
        if (ok) {
          sectionPass = true
          sectionsOk += 1
          sectionLangOk = matchesLang(`${sec.instruction} ${sec.predictionQuestion}`, c.expectedLang)
          if (sectionLangOk) langOk += 1
          if (checkVisualFit(sectionVisual, c)) visualFit += 1
          failReason = ''
          break
        }
        critique = chk.data?.working || 'Verifier found ambiguity or factual error; rewrite cleanly with 1 unique verifiable answer.'
        failReason = 'CHECK_REJECTED'
      }
    } else {
      failReason = `OUTLINE:${outlineRes.result.code}`
    }

    const ms = Date.now() - t0
    const inr = estimateMentorInr(usage)
    totalInr += inr
    msList.push(ms)
    rows.push({ id: c.id, domain: c.domain, outlineOk: outlineRes.result.ok, sectionPass, sectionLangOk, sectionVisual, failReason, ms, inr })
    console.log(
      `[P_B_repair_loop   ] ${c.id} (${c.domain.padEnd(22)}) out=${outlineRes.result.ok ? 'OK' : 'NO'} sec=${sectionPass ? 'PASS' : 'FAIL'} lang=${sectionLangOk ? 'OK' : 'NO'} vis=${sectionVisual.padEnd(16)} ${ms}ms ${failReason}`,
    )
  }

  const sorted = [...msList].sort((a, b) => a - b)
  return {
    candidate: 'P_B_repair_loop',
    outlines: `${outlinesOk}/${CASES.length}`,
    sectionsVerified: `${sectionsOk}/${CASES.length}`,
    langMatched: `${langOk}/${CASES.length}`,
    visualFit: `${visualFit}/${CASES.length}`,
    medianMs: sorted[Math.floor(sorted.length / 2)] ?? 0,
    totalInr: Number(totalInr.toFixed(5)),
    rows,
  }
}

async function runPC(transport: SarvamTransport) {
  const rows: Record<string, unknown>[] = []
  let outlinesOk = 0
  let sectionsOk = 0
  let langOk = 0
  let visualFit = 0
  let totalInr = 0
  const msList: number[] = []

  for (const c of CASES) {
    const t0 = Date.now()
    let usage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
    let failReason = ''

    // Step 1: Outline (zero NL regexes, native EN/HI/Hinglish)
    let outlineData: z.infer<typeof COutlineParseSchema> | null = null
    for (let a = 0; a < 2; a++) {
      const r = await callJson(transport, {
        name: 'pc_outline',
        system: C_OUTLINE_SYSTEM,
        user: { goal: c.goal, alreadyKnows: c.experience, minutesAvailable: c.minutes, locale: c.locale },
        jsonSchema: OUTLINE_SCHEMA_JSON,
        parseSchema: COutlineParseSchema,
        maxTokens: 900,
        temperature: a === 0 ? 0.2 : 0.35,
      })
      usage = addUsage(usage, r.usage)
      if (r.data && r.data.canPlan && r.data.objectives.length >= 3) {
        outlineData = r.data
        break
      }
    }

    let sectionPass = false
    let sectionLangOk = false
    let sectionVisual = 'none'

    if (outlineData) {
      outlinesOk += 1
      const targetObj = outlineData.objectives.find(o => !o.optional) ?? outlineData.objectives[0]

      // Step 2: Flat Non-Nullable Visual & Pedagogy Router
      let routerData: z.infer<typeof CVisualRouterParseSchema> | null = null
      for (let a = 0; a < 2; a++) {
        const rr = await callJson(transport, {
          name: 'pc_visual_router',
          system: C_ROUTER_SYSTEM,
          user: { goal: c.goal, sectionTitle: targetObj.title, alreadyKnows: c.experience, locale: c.locale, outlineLanguage: outlineData.replyLanguage },
          jsonSchema: ROUTER_SCHEMA_JSON,
          parseSchema: CVisualRouterParseSchema,
          maxTokens: 380,
          temperature: a === 0 ? 0 : 0.15,
        })
        usage = addUsage(usage, rr.usage)
        if (rr.data) {
          routerData = rr.data
          break
        }
      }

      if (!routerData) {
        failReason = 'ROUTER_FAIL'
      } else {
        sectionVisual = routerData.visualKind
        const facts = COURSE_VISUALS[routerData.visualKind]?.facts ?? null
        let critique: string | undefined

        for (let attempt = 0; attempt < 2; attempt++) {
          const schemaInfo =
            routerData.visualKind === 'interactive-flow'
              ? { name: 'pc_sec_flow', jsonSchema: FLOW_SEC_JSON, parseSchema: CFlowParseSchema }
              : routerData.visualKind === 'equation-steps'
                ? { name: 'pc_sec_eq', jsonSchema: EQ_SEC_JSON, parseSchema: CEqParseSchema }
                : { name: 'pc_sec_text', jsonSchema: TEXT_SEC_JSON, parseSchema: CTextParseSchema }

          const gen = await callJson(transport, {
            name: schemaInfo.name,
            system: buildCSectionPrompt(routerData.visualKind, routerData.replyLanguage, facts, critique),
            user: {
              goal: c.goal,
              sectionTitle: targetObj.title,
              teachingAngle: routerData.teachingAngle,
              alreadyKnows: c.experience,
            },
            jsonSchema: schemaInfo.jsonSchema,
            parseSchema: schemaInfo.parseSchema as z.ZodType<z.infer<typeof CTextParseSchema>>,
            maxTokens: 2400,
            temperature: attempt === 0 ? 0.2 : 0.35,
          })
          usage = addUsage(usage, gen.usage)
          if (!gen.data) {
            critique = 'Previous response truncated or invalid JSON. Keep each sentence concise and complete.'
            failReason = gen.truncated ? 'TRUNCATED' : 'BAD_JSON'
            continue
          }

          // Pure structural validation for flow / math
          const anyData = gen.data as Record<string, unknown>
          if (routerData.visualKind === 'interactive-flow') {
            const nodes = anyData.flowNodes as { id: string }[]
            const edges = anyData.flowEdges as { from: string; to: string }[]
            const steps = anyData.flowSteps as { activeNodeId: string }[]
            if (!validateFlowStruct(nodes, edges, steps)) {
              critique = 'Flow diagram had an orphan node, self-loop, or unknown node ID. Ensure every node connects via valid edges and every step references an exact node ID.'
              failReason = 'FLOW_STRUCT'
              continue
            }
            alignFlowStepsTopologically({
              nodes: nodes as any,
              edges: edges as any,
              steps: steps as any,
            })
          }

          if ([gen.data.lesson, gen.data.explanation, gen.data.question].some(invalidMath)) {
            critique = 'A calculation in your text was arithmetically incorrect. Double-check every number.'
            failReason = 'INVALID_MATH'
            continue
          }

          const { options, correctOptionId } = buildOptions(gen.data.question, gen.data.correctAnswer, gen.data.wrongAnswers)
          const chk = await callJson(transport, {
            name: 'pc_check',
            system: `${C_CHECK_SYSTEM}${facts ? `\nREVIEWED FACTS:\n${facts}` : ''}`,
            user: { goal: c.goal, title: targetObj.title, lesson: gen.data.lesson, question: gen.data.question, options },
            jsonSchema: CHECK_SCHEMA_JSON,
            parseSchema: CCheckParseSchema,
            maxTokens: 1100,
            temperature: 0,
          })
          usage = addUsage(usage, chk.usage)
          const ok =
            chk.data &&
            chk.data.isAboutTitle &&
            chk.data.lessonIsCorrect &&
            !chk.data.answerDisclosed &&
            chk.data.defensibleOptions.length === 1 &&
            chk.data.answer === correctOptionId
          if (ok) {
            sectionPass = true
            sectionsOk += 1
            sectionLangOk = matchesLang(`${gen.data.lesson} ${gen.data.question}`, c.expectedLang)
            if (sectionLangOk) langOk += 1
            if (checkVisualFit(sectionVisual, c)) visualFit += 1
            failReason = ''
            break
          }
          critique = chk.data?.working || 'Verifier rejected question as ambiguous or factually flawed; rewrite so exactly one option follows unambiguously.'
          failReason = 'CHECK_REJECTED'
        }
      }
    } else {
      failReason = 'OUTLINE_FAIL'
    }

    const ms = Date.now() - t0
    const inr = estimateMentorInr(usage)
    totalInr += inr
    msList.push(ms)
    rows.push({ id: c.id, domain: c.domain, outlineOk: Boolean(outlineData), sectionPass, sectionLangOk, sectionVisual, failReason, ms, inr })
    console.log(
      `[P_C_two_stage_gen ] ${c.id} (${c.domain.padEnd(22)}) out=${outlineData ? 'OK' : 'NO'} sec=${sectionPass ? 'PASS' : 'FAIL'} lang=${sectionLangOk ? 'OK' : 'NO'} vis=${sectionVisual.padEnd(16)} ${ms}ms ${failReason}`,
    )
  }

  const sorted = [...msList].sort((a, b) => a - b)
  return {
    candidate: 'P_C_two_stage_gen',
    outlines: `${outlinesOk}/${CASES.length}`,
    sectionsVerified: `${sectionsOk}/${CASES.length}`,
    langMatched: `${langOk}/${CASES.length}`,
    visualFit: `${visualFit}/${CASES.length}`,
    medianMs: sorted[Math.floor(sorted.length / 2)] ?? 0,
    totalInr: Number(totalInr.toFixed(5)),
    rows,
  }
}

const C_CHECK_CALIBRATED_SYSTEM = [
  'You are an independent blind verifier for a course section. You do NOT see the answer key.',
  'Solve the question yourself from scratch in `working` (<= 90 words in English), checking all arithmetic and facts carefully.',
  '- `isAboutTitle`: true if the lesson and question teach the objective title and support the learning goal.',
  '- `lessonIsCorrect`: false ONLY if the lesson states a genuine factual error or wrong calculation. Otherwise true.',
  '- `answerDisclosed`: true ONLY if the lesson solves the EXACT SAME numbers/scenario as the question or explicitly states which option is right. Teaching the underlying rule or principle that lets the learner deduce the answer is GOOD pedagogy, NOT answer disclosure (`answerDisclosed: false`)!',
  '- `defensibleOptions`: list every option ID that is logically valid from the facts.',
  '- `answer`: the single option ID your working proves, or "unclear" ONLY if a required fact is missing, no option is right, or multiple options are equally valid.',
].join('\n')

async function runPC2(transport: SarvamTransport) {
  const rows: Record<string, unknown>[] = []
  let outlinesOk = 0
  let sectionsOk = 0
  let langOk = 0
  let visualFit = 0
  let totalInr = 0
  const msList: number[] = []

  for (const c of CASES) {
    const t0 = Date.now()
    let usage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
    let failReason = ''

    // Step 1: Outline (zero NL regexes, native EN/HI/Hinglish)
    let outlineData: z.infer<typeof COutlineParseSchema> | null = null
    for (let a = 0; a < 2; a++) {
      const r = await callJson(transport, {
        name: 'pc2_outline',
        system: C_OUTLINE_SYSTEM,
        user: { goal: c.goal, alreadyKnows: c.experience, minutesAvailable: c.minutes, locale: c.locale },
        jsonSchema: OUTLINE_SCHEMA_JSON,
        parseSchema: COutlineParseSchema,
        maxTokens: 900,
        temperature: a === 0 ? 0.2 : 0.35,
      })
      usage = addUsage(usage, r.usage)
      if (r.data && r.data.canPlan && r.data.objectives.length >= 3) {
        outlineData = r.data
        break
      }
      failReason = !r.data ? (r.truncated ? 'OUT:TRUNC' : 'OUT:PARSE') : `OUT:canPlan=${r.data.canPlan},len=${r.data.objectives.length}`
    }

    let sectionPass = false
    let sectionLangOk = false
    let sectionVisual = 'none'

    if (outlineData) {
      outlinesOk += 1
      const targetObj = outlineData.objectives.find(o => !o.optional) ?? outlineData.objectives[0]

      // Step 2: Flat Non-Nullable Visual & Pedagogy Router
      let routerData: z.infer<typeof CVisualRouterParseSchema> | null = null
      for (let a = 0; a < 2; a++) {
        const rr = await callJson(transport, {
          name: 'pc2_visual_router',
          system: C_ROUTER_SYSTEM,
          user: { goal: c.goal, sectionTitle: targetObj.title, alreadyKnows: c.experience, locale: c.locale, outlineLanguage: outlineData.replyLanguage },
          jsonSchema: ROUTER_SCHEMA_JSON,
          parseSchema: CVisualRouterParseSchema,
          maxTokens: 420,
          temperature: a === 0 ? 0 : 0.15,
        })
        usage = addUsage(usage, rr.usage)
        if (rr.data) {
          routerData = rr.data
          break
        }
      }

      if (!routerData) {
        failReason = 'ROUTER_FAIL'
      } else {
        sectionVisual = routerData.visualKind
        const facts = COURSE_VISUALS[routerData.visualKind]?.facts ?? null
        let critique: string | undefined

        for (let attempt = 0; attempt < 2; attempt++) {
          const schemaInfo =
            routerData.visualKind === 'interactive-flow'
              ? { name: 'pc2_sec_flow', jsonSchema: FLOW_SEC_JSON, parseSchema: CFlowParseSchema }
              : routerData.visualKind === 'equation-steps'
                ? { name: 'pc2_sec_eq', jsonSchema: EQ_SEC_JSON, parseSchema: CEqParseSchema }
                : { name: 'pc2_sec_text', jsonSchema: TEXT_SEC_JSON, parseSchema: CTextParseSchema }

          const gen = await callJson(transport, {
            name: schemaInfo.name,
            system: buildCSectionPrompt(routerData.visualKind, routerData.replyLanguage, facts, critique),
            user: {
              goal: c.goal,
              sectionTitle: targetObj.title,
              teachingAngle: routerData.teachingAngle,
              alreadyKnows: c.experience,
            },
            jsonSchema: schemaInfo.jsonSchema,
            parseSchema: schemaInfo.parseSchema as z.ZodType<z.infer<typeof CTextParseSchema>>,
            maxTokens: 2400,
            temperature: attempt === 0 ? 0.2 : 0.35,
          })
          usage = addUsage(usage, gen.usage)
          if (!gen.data) {
            critique = 'Previous response truncated or invalid JSON. Keep each sentence concise and complete.'
            failReason = gen.truncated ? 'TRUNCATED' : 'BAD_JSON'
            continue
          }

          const anyData = gen.data as Record<string, unknown>
          if (routerData.visualKind === 'interactive-flow') {
            const nodes = anyData.flowNodes as { id: string }[]
            const edges = anyData.flowEdges as { from: string; to: string }[]
            const steps = anyData.flowSteps as { activeNodeId: string }[]
            if (!validateFlowStruct(nodes, edges, steps)) {
              critique = 'Flow diagram had an orphan node, self-loop, or unknown node ID. Ensure every node connects via valid edges and every step references an exact node ID.'
              failReason = 'FLOW_STRUCT'
              continue
            }
            alignFlowStepsTopologically({
              nodes: nodes as any,
              edges: edges as any,
              steps: steps as any,
            })
          }

          if ([gen.data.lesson, gen.data.explanation, gen.data.question].some(invalidMath)) {
            critique = 'A calculation in your text was arithmetically incorrect. Recompute every equation cleanly.'
            failReason = 'INVALID_MATH'
            continue
          }

          const { options, correctOptionId } = buildOptions(gen.data.question, gen.data.correctAnswer, gen.data.wrongAnswers)
          const chk = await callJson(transport, {
            name: 'pc2_check',
            system: `${C_CHECK_CALIBRATED_SYSTEM}${facts ? `\nREVIEWED FACTS:\n${facts}` : ''}`,
            user: { goal: c.goal, title: targetObj.title, lesson: gen.data.lesson, question: gen.data.question, options },
            jsonSchema: CHECK_SCHEMA_JSON,
            parseSchema: CCheckParseSchema,
            maxTokens: 1100,
            temperature: 0,
          })
          usage = addUsage(usage, chk.usage)
          const ok =
            chk.data &&
            chk.data.isAboutTitle &&
            chk.data.lessonIsCorrect &&
            !chk.data.answerDisclosed &&
            chk.data.defensibleOptions.length === 1 &&
            chk.data.answer === correctOptionId
          if (ok) {
            sectionPass = true
            sectionsOk += 1
            sectionLangOk = matchesLang(`${gen.data.lesson} ${gen.data.question}`, c.expectedLang)
            if (sectionLangOk) langOk += 1
            if (checkVisualFit(sectionVisual, c)) visualFit += 1
            failReason = ''
            break
          }
          const reasons = chk.data
            ? [
                !chk.data.isAboutTitle && 'off-topic',
                !chk.data.lessonIsCorrect && 'factual/math error',
                chk.data.answerDisclosed && 'answer disclosed (use a new scenario with different numbers)',
                chk.data.defensibleOptions.length !== 1 && `ambiguous defensibleOptions=${chk.data.defensibleOptions.join(',')}`,
                chk.data.answer !== correctOptionId && `verifier answered ${chk.data.answer} instead of ${correctOptionId}`,
              ]
                .filter(Boolean)
                .join('; ')
            : 'verifier parse failure'
          critique = `Fix these issues (${reasons}): ${chk.data?.working ?? ''}`
          failReason = `CHECK(${reasons})`
        }
      }
    }

    const ms = Date.now() - t0
    const inr = estimateMentorInr(usage)
    totalInr += inr
    msList.push(ms)
    rows.push({ id: c.id, domain: c.domain, outlineOk: Boolean(outlineData), sectionPass, sectionLangOk, sectionVisual, failReason, ms, inr })
    console.log(
      `[P_C2_calibrated   ] ${c.id} (${c.domain.padEnd(22)}) out=${outlineData ? 'OK' : 'NO'} sec=${sectionPass ? 'PASS' : 'FAIL'} lang=${sectionLangOk ? 'OK' : 'NO'} vis=${sectionVisual.padEnd(16)} ${ms}ms ${failReason}`,
    )
  }

  const sorted = [...msList].sort((a, b) => a - b)
  return {
    candidate: 'P_C2_two_stage_calibrated',
    outlines: `${outlinesOk}/${CASES.length}`,
    sectionsVerified: `${sectionsOk}/${CASES.length}`,
    langMatched: `${langOk}/${CASES.length}`,
    visualFit: `${visualFit}/${CASES.length}`,
    medianMs: sorted[Math.floor(sorted.length / 2)] ?? 0,
    totalInr: Number(totalInr.toFixed(5)),
    rows,
  }
}

const COutlineTightSchema = z.strictObject({
  canPlan: z.boolean(),
  replyLanguage: z.enum(['en', 'hi', 'hinglish']),
  objectives: z
    .array(
      z.strictObject({
        title: z.string().min(3).max(80),
        optional: z.boolean(),
        exerciseType: z.enum(['concept_check', 'prediction_mcq']),
      }),
    )
    .min(3)
    .max(5),
})

const FlowOnlySchema = z.strictObject({
  nodes: z.array(InteractiveFlowNodeSchema).min(3).max(6),
  edges: z.array(InteractiveFlowEdgeSchema).min(2).max(9),
  steps: z.array(InteractiveFlowStepSchema).min(2).max(5),
})
const FlowOnlyParseSchema = z.object({
  nodes: z.array(InteractiveFlowNodeSchema).min(3).max(7),
  edges: z.array(InteractiveFlowEdgeSchema).min(2).max(10),
  steps: z.array(InteractiveFlowStepSchema).min(2).max(6),
})

const EqOnlySchema = z.strictObject({
  equationSteps: z.array(EquationStepSchema).min(2).max(5),
})
const EqOnlyParseSchema = z.object({
  equationSteps: z.array(EquationStepSchema).min(2).max(6),
})

const OUTLINE_TIGHT_JSON = stripSchema(toStrictJsonSchema(COutlineTightSchema)) as Record<string, unknown>
const FLOW_ONLY_JSON = stripSchema(toStrictJsonSchema(FlowOnlySchema)) as Record<string, unknown>
const EQ_ONLY_JSON = stripSchema(toStrictJsonSchema(EqOnlySchema)) as Record<string, unknown>

async function runPD(transport: SarvamTransport) {
  const rows: Record<string, unknown>[] = []
  let outlinesOk = 0
  let sectionsOk = 0
  let langOk = 0
  let visualFit = 0
  let totalInr = 0
  const msList: number[] = []

  const FLOW_ONLY_SYSTEM = (lang: 'en' | 'hi' | 'hinglish', hint?: string) =>
    [
      'You build ONE compact interactive flow diagram for a Jigyasa course section. Return ONE strict JSON object.',
      '- `nodes`: 4..6 nodes with unique short lowercase IDs, specific `kind`, concise `label` (<=30 chars), crisp `detail` (<=100 chars).',
      '- `edges`: 3..8 directed edges connecting EVERY node (ZERO orphan nodes, ZERO self-loops, exact node IDs).',
      '- `steps`: 3..5 ordered walkthrough steps referencing exact node IDs (no "Step 1:" prefix).',
      langDirective(lang),
      hint ? `FIX REQUIRED: ${hint}` : '',
    ]
      .filter(Boolean)
      .join('\n')

  const EQ_ONLY_SYSTEM = (lang: 'en' | 'hi' | 'hinglish') =>
    [
      'You build ONE compact step-by-step KaTeX equation derivation for a Jigyasa course section. Return ONE strict JSON object.',
      '- `equationSteps`: 3..5 crisp ordered steps (`operationLabel`, valid KaTeX `expressionLatex`, concise 1-sentence `explanation`).',
      langDirective(lang),
    ].join('\n')

  for (const c of CASES) {
    const t0 = Date.now()
    let usage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
    let failReason = ''

    // Stage 0: Tight Outline (max_tokens: 1100 + 1 retry)
    let outlineData: z.infer<typeof COutlineParseSchema> | null = null
    for (let a = 0; a < 2; a++) {
      const r = await callJson(transport, {
        name: 'pd_outline',
        system: C_OUTLINE_SYSTEM,
        user: { goal: c.goal, alreadyKnows: c.experience, minutesAvailable: c.minutes, locale: c.locale },
        jsonSchema: OUTLINE_TIGHT_JSON,
        parseSchema: COutlineParseSchema,
        maxTokens: 1100,
        temperature: a === 0 ? 0.2 : 0.35,
      })
      usage = addUsage(usage, r.usage)
      if (r.data && r.data.canPlan && r.data.objectives.length >= 3) {
        outlineData = r.data
        break
      }
      failReason = !r.data ? (r.truncated ? 'OUT:TRUNC' : 'OUT:PARSE') : `OUT:canPlan=${r.data.canPlan}`
    }

    let sectionPass = false
    let sectionLangOk = false
    let sectionVisual = 'none'

    if (outlineData) {
      outlinesOk += 1
      const targetObj = outlineData.objectives.find(o => !o.optional) ?? outlineData.objectives[0]

      // Stage 1: Flat Non-Nullable Visual & Pedagogy Router
      let routerData: z.infer<typeof CVisualRouterParseSchema> | null = null
      for (let a = 0; a < 2; a++) {
        const rr = await callJson(transport, {
          name: 'pd_visual_router',
          system: C_ROUTER_SYSTEM,
          user: { goal: c.goal, sectionTitle: targetObj.title, alreadyKnows: c.experience, locale: c.locale, outlineLanguage: outlineData.replyLanguage },
          jsonSchema: ROUTER_SCHEMA_JSON,
          parseSchema: CVisualRouterParseSchema,
          maxTokens: 420,
          temperature: a === 0 ? 0 : 0.15,
        })
        usage = addUsage(usage, rr.usage)
        if (rr.data) {
          routerData = rr.data
          break
        }
      }

      if (!routerData) {
        failReason = 'ROUTER_FAIL'
      } else {
        sectionVisual = routerData.visualKind
        const facts = COURSE_VISUALS[routerData.visualKind]?.facts ?? null
        const hasCalcSkill = Boolean(facts)

        // Stage 2B (Visual) runs IN PARALLEL with Stage 2A (Lesson + MCQ)!
        const visualTask = (async () => {
          if (routerData!.visualKind === 'interactive-flow') {
            let vUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
            let hint: string | undefined
            for (let a = 0; a < 2; a++) {
              const r = await callJson(transport, {
                name: 'pd_flow_only',
                system: FLOW_ONLY_SYSTEM(routerData!.replyLanguage, hint),
                user: { goal: c.goal, sectionTitle: targetObj.title, teachingAngle: routerData!.teachingAngle },
                jsonSchema: FLOW_ONLY_JSON,
                parseSchema: FlowOnlyParseSchema,
                maxTokens: 1100,
                temperature: a === 0 ? 0.2 : 0.35,
              })
              vUsage = addUsage(vUsage, r.usage)
              if (r.data && validateFlowStruct(r.data.nodes, r.data.edges, r.data.steps)) {
                return { ok: true, usage: vUsage }
              }
              hint = 'Every node MUST connect via valid edges (0 orphans, 0 self-loops) and every step must use exact node IDs.'
            }
            return { ok: false, usage: vUsage }
          }
          if (routerData!.visualKind === 'equation-steps') {
            let vUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
            for (let a = 0; a < 2; a++) {
              const r = await callJson(transport, {
                name: 'pd_eq_only',
                system: EQ_ONLY_SYSTEM(routerData!.replyLanguage),
                user: { goal: c.goal, sectionTitle: targetObj.title, teachingAngle: routerData!.teachingAngle },
                jsonSchema: EQ_ONLY_JSON,
                parseSchema: EqOnlyParseSchema,
                maxTokens: 900,
                temperature: a === 0 ? 0.2 : 0.35,
              })
              vUsage = addUsage(vUsage, r.usage)
              if (r.data && r.data.equationSteps.length >= 2) return { ok: true, usage: vUsage }
            }
            return { ok: false, usage: vUsage }
          }
          return { ok: true, usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 } }
        })()

        // Stage 2A + Stage 3 (Lesson + MCQ + Blind Verifier + 1 Critique Repair)
        const textTask = (async () => {
          let tUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
          let critique: string | undefined
          let lastErr = ''
          let bestText = ''
          for (let attempt = 0; attempt < 2; attempt++) {
            const calcNote = hasCalcSkill
              ? 'An interactive calculator widget is shown alongside this section, so ask a crisp conceptual or single-step application question whose math is completely transparent and unambiguous.'
              : ''
            const sys = [buildCSectionPrompt('concept-only', routerData!.replyLanguage, facts, critique), calcNote]
              .filter(Boolean)
              .join('\n')
            const gen = await callJson(transport, {
              name: 'pd_sec_text',
              system: sys,
              user: { goal: c.goal, sectionTitle: targetObj.title, teachingAngle: routerData!.teachingAngle, alreadyKnows: c.experience },
              jsonSchema: TEXT_SEC_JSON,
              parseSchema: CTextParseSchema,
              maxTokens: 1400,
              temperature: attempt === 0 ? 0.2 : 0.35,
            })
            tUsage = addUsage(tUsage, gen.usage)
            if (!gen.data) {
              critique = 'Previous output truncated or malformed. Write concise, complete sentences.'
              lastErr = gen.truncated ? 'TRUNCATED' : 'BAD_JSON'
              continue
            }
            if ([gen.data.lesson, gen.data.explanation, gen.data.question].some(invalidMath)) {
              critique = 'Fix arithmetic mistake in lesson/explanation.'
              lastErr = 'INVALID_MATH'
              continue
            }
            const { options, correctOptionId } = buildOptions(gen.data.question, gen.data.correctAnswer, gen.data.wrongAnswers)
            const chk = await callJson(transport, {
              name: 'pd_check',
              system: `${C_CHECK_CALIBRATED_SYSTEM}${facts ? `\nREVIEWED FACTS:\n${facts}` : ''}`,
              user: { goal: c.goal, title: targetObj.title, lesson: gen.data.lesson, question: gen.data.question, options },
              jsonSchema: CHECK_SCHEMA_JSON,
              parseSchema: CCheckParseSchema,
              maxTokens: 1100,
              temperature: 0,
            })
            tUsage = addUsage(tUsage, chk.usage)
            const ok =
              chk.data &&
              chk.data.isAboutTitle &&
              chk.data.lessonIsCorrect &&
              !chk.data.answerDisclosed &&
              chk.data.defensibleOptions.length === 1 &&
              chk.data.answer === correctOptionId
            if (ok) {
              bestText = `${gen.data.lesson} ${gen.data.question}`
              return { ok: true, text: bestText, err: '', usage: tUsage }
            }
            const reasons = chk.data
              ? [
                  !chk.data.isAboutTitle && 'off-topic',
                  !chk.data.lessonIsCorrect && 'factual/math error',
                  chk.data.answerDisclosed && 'answer disclosed',
                  chk.data.defensibleOptions.length !== 1 && `ambiguous(${chk.data.defensibleOptions.join(',')})`,
                  chk.data.answer !== correctOptionId && `ans=${chk.data.answer}!=${correctOptionId}`,
                ]
                  .filter(Boolean)
                  .join('; ')
              : 'verifier-parse'
            critique = `Fix these issues (${reasons}): ${chk.data?.working ?? ''}`
            lastErr = `CHECK(${reasons})`
          }
          return { ok: false, text: bestText, err: lastErr, usage: tUsage }
        })()

        const [visRes, txtRes] = await Promise.all([visualTask, textTask])
        usage = addUsage(usage, addUsage(visRes.usage, txtRes.usage))

        if (txtRes.ok) {
          sectionPass = true
          sectionsOk += 1
          sectionLangOk = matchesLang(txtRes.text, c.expectedLang)
          if (sectionLangOk) langOk += 1
          const effectiveVis = visRes.ok ? sectionVisual : 'concept-only'
          sectionVisual = effectiveVis
          if (checkVisualFit(effectiveVis, c)) visualFit += 1
        } else {
          failReason = txtRes.err
        }
      }
    }

    const ms = Date.now() - t0
    const inr = estimateMentorInr(usage)
    totalInr += inr
    msList.push(ms)
    rows.push({ id: c.id, domain: c.domain, outlineOk: Boolean(outlineData), sectionPass, sectionLangOk, sectionVisual, failReason, ms, inr })
    console.log(
      `[P_D_parallel_split] ${c.id} (${c.domain.padEnd(22)}) out=${outlineData ? 'OK' : 'NO'} sec=${sectionPass ? 'PASS' : 'FAIL'} lang=${sectionLangOk ? 'OK' : 'NO'} vis=${sectionVisual.padEnd(16)} ${ms}ms ${failReason}`,
    )
  }

  const sorted = [...msList].sort((a, b) => a - b)
  return {
    candidate: 'P_D_parallel_split',
    outlines: `${outlinesOk}/${CASES.length}`,
    sectionsVerified: `${sectionsOk}/${CASES.length}`,
    langMatched: `${langOk}/${CASES.length}`,
    visualFit: `${visualFit}/${CASES.length}`,
    medianMs: sorted[Math.floor(sorted.length / 2)] ?? 0,
    totalInr: Number(totalInr.toFixed(5)),
    rows,
  }
}

async function main() {
  const outPath = resolve(process.cwd(), 'docs/evidence/planner-ablation-eval.json')
  const transport = createSarvamTransport({ timeoutMs: 45_000 })
  const policy = createDevEvalPolicy({ maxCalls: 150, maxInr: 8.0, nodeEnv: 'development' })
  // Meter all calls through a lightweight policy wrapper
  const gatedTransport: SarvamTransport = {
    ...transport,
    async postJson<T>(...args: Parameters<SarvamTransport['postJson']>) {
      const gate = await withPaidGate(
        {
          operation: 'section_expand',
          idempotencyKey: `pl-ablation-${Date.now()}-${Math.random()}`,
          estimatedMaxInr: 0.08,
          execute: async () => {
            const res = await transport.postJson<T>(...args)
            return { result: res, usage: res.usage }
          },
        },
        policy,
      )
      if (!gate.ok) throw new Error(`Policy denied: ${gate.code}`)
      return gate.data
    },
  }

  if (process.argv.includes('--pd-only')) {
    console.log('\n================ P_D_parallel_split ================')
    const rD = await runPD(gatedTransport)
    const existing = JSON.parse(readFileSync(outPath, 'utf8')) as {
      date: string
      model: string
      totalCases: number
      results: { candidate: string }[]
    }
    const filtered = existing.results.filter(r => r.candidate !== rD.candidate)
    filtered.push(rD)
    existing.date = new Date().toISOString()
    existing.results = filtered
    writeFileSync(outPath, `${JSON.stringify(existing, null, 2)}\n`, 'utf8')
    console.log(
      `\n${rD.candidate.padEnd(26)} | Outlines: ${rD.outlines.padEnd(5)} | Verified Sec: ${rD.sectionsVerified.padEnd(5)} | Lang Fit: ${rD.langMatched.padEnd(5)} | Visual Fit: ${rD.visualFit.padEnd(5)} | Med: ${rD.medianMs}ms | Total: ₹${rD.totalInr}`,
    )
    return
  }

  if (process.argv.includes('--pc2-only')) {
    console.log('\n================ P_C2_two_stage_calibrated ================')
    const rC2 = await runPC2(gatedTransport)
    const existing = JSON.parse(readFileSync(outPath, 'utf8')) as {
      date: string
      model: string
      totalCases: number
      results: { candidate: string }[]
    }
    const filtered = existing.results.filter(r => r.candidate !== rC2.candidate)
    filtered.push(rC2)
    existing.date = new Date().toISOString()
    existing.results = filtered
    writeFileSync(outPath, `${JSON.stringify(existing, null, 2)}\n`, 'utf8')
    console.log(
      `\n${rC2.candidate.padEnd(26)} | Outlines: ${rC2.outlines.padEnd(5)} | Verified Sec: ${rC2.sectionsVerified.padEnd(5)} | Lang Fit: ${rC2.langMatched.padEnd(5)} | Visual Fit: ${rC2.visualFit.padEnd(5)} | Med: ${rC2.medianMs}ms | Total: ₹${rC2.totalInr}`,
    )
    return
  }

  console.log('\n================ P_A_pr25_baseline ================')
  const rA = await runPA(gatedTransport)
  console.log('\n================ P_B_repair_loop ================')
  const rB = await runPB(gatedTransport)
  console.log('\n================ P_C_two_stage_gen ================')
  const rC = await runPC(gatedTransport)
  console.log('\n================ P_C2_two_stage_calibrated ================')
  const rC2 = await runPC2(gatedTransport)

  const summary = {
    date: new Date().toISOString(),
    model: 'sarvam-105b',
    totalCases: CASES.length,
    results: [rA, rB, rC, rC2],
    policyStats: policy.stats(),
  }

  console.log('\n================ COURSE PLANNER ABLATION COMPARISON ================')
  for (const r of summary.results) {
    console.log(
      `${r.candidate.padEnd(26)} | Outlines: ${r.outlines.padEnd(5)} | Verified Sec: ${r.sectionsVerified.padEnd(5)} | Lang Fit: ${r.langMatched.padEnd(5)} | Visual Fit: ${r.visualFit.padEnd(5)} | Med: ${r.medianMs}ms | Total: ₹${r.totalInr}`,
    )
  }

  writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  console.log(`Saved planner ablation report to ${outPath}`)
}

main().catch(err => {
  console.error('Planner ablation failed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
