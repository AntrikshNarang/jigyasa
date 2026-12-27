// Server-only Mini-Agent generator for `/lab` experimentation & prompt accuracy evaluation.
// Strictly uses the shared Sarvam transport (never called from browser directly).

import { z } from 'zod'
import {
  computeIndiaTaxSlabs,
  MOLECULES,
  REACTIONS,
  type MoleculeId,
  type ReactionId,
} from '../../learning/skills/calculators.ts'
import {
  alignFlowStepsTopologically,
  FollowUpEvaluationSchema,
  RuntimeLessonSchema,
  verifyRuntimeLesson,
  type FollowUpEvaluation,
  type RuntimeLesson,
  type RuntimeVerificationResult,
} from '../../learning/skills/runtime-schema.ts'
import { createSarvamTransport, type SarvamTransport, type SarvamUsage } from './transport.ts'

// Approximate Sarvam-105B INR rates from docs/AFFORDABILITY.md (uncached ~₹20/1M in, ₹60/1M out; cached ~₹5/1M)
export function estimateSarvamInr(usage: SarvamUsage): number {
  const cached = usage.cachedInputTokens ?? 0
  const uncachedIn = Math.max(0, (usage.inputTokens ?? 0) - cached)
  const out = usage.outputTokens ?? 0
  const inr = (uncachedIn * 20 + cached * 5 + out * 60) / 1_000_000
  return Number(inr.toFixed(6))
}

/**
 * Strips only `$schema` before sending JSON Schema to Sarvam's constrained decoder.
 * Keeping `minLength` prevents empty-string outputs (caught on Devanagari tc-09),
 * and keeping generous `maxLength` (260..420 in RuntimeLessonSchema) prevents both
 * mid-sentence chops AND runaway 2,200-token repetition loops!
 */
function sanitizeJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(sanitizeJsonSchema)
  if (!node || typeof node !== 'object') return node
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === '$schema') continue
    out[k] = sanitizeJsonSchema(v)
  }
  return out
}

const RUNTIME_LESSON_JSON_SCHEMA = sanitizeJsonSchema(
  z.toJSONSchema(RuntimeLessonSchema),
) as Record<string, unknown>
const FOLLOWUP_JSON_SCHEMA = sanitizeJsonSchema(
  z.toJSONSchema(FollowUpEvaluationSchema),
) as Record<string, unknown>

export type EffectiveLanguageMode = 'en' | 'hi' | 'hinglish'

const DEVANAGARI_RE = /[\u0900-\u097F]/
const HINGLISH_CUE_RE =
  /\b(mujhe|mujeh|samjhao|samjhaana|batao|bataiye|kaise|kya|kyun|agar|toh|mein|wala|karo|kitna|kitni|hota|hoti|hoge|chahiye|ka|ki|ke|ek baar|aur|yaa)\b/i

export function detectPromptLanguage(prompt: string, uiLocale: 'en' | 'hi'): EffectiveLanguageMode {
  if (DEVANAGARI_RE.test(prompt)) return 'hi'
  if (HINGLISH_CUE_RE.test(prompt)) return 'hinglish'
  return uiLocale === 'hi' ? 'hi' : 'en'
}

function buildLanguageDirective(lang: EffectiveLanguageMode): string {
  if (lang === 'hinglish') {
    return [
      'MANDATORY LANGUAGE RULE (HINGLISH): The learner wrote in Hinglish!',
      'Write EVERY learner-facing string — `title`, `summary`, `keyTakeaway`, `flow.nodes[].detail`, `flow.steps[].caption`, `equationSteps[].explanation`, `mcq.question`, `mcq.correctConcept`, ALL `mcq.options[].label`, ALL `mcq.options[].feedback`, `mcq.hint`, and `socraticQuestion` — in natural conversational Hinglish (Roman Hindi + standard English tech terms like CDN, Queue, Load Balancer, API Gateway).',
      'STRICT EXAMPLE of Hinglish MCQ (match this style — NEVER write English-only MCQ questions or option labels!):',
      '  question: "Upload server aur transcoding worker ke beech Message Queue kyun lagate hain?"',
      '  options[0].label: "Taaki user ka upload fast complete ho aur transcoding background mein chale"',
      '  options[0].feedback: "Bilkul sahi! Queue se upload server block nahi hota aur spikes safely handle hote hain."',
    ].join('\n')
  }
  if (lang === 'hi') {
    return [
      'MANDATORY LANGUAGE RULE (HINDI): The learner chose Hindi!',
      'Write `title`, `summary`, `keyTakeaway`, `flow.nodes[].detail`, `flow.steps[].caption`, `equationSteps[].explanation`, `mcq.question`, `mcq.options[].label`, `mcq.options[].feedback`, `mcq.hint`, and `socraticQuestion` in clear, natural Hindi (Devanagari, keeping standard tech names like CDN, Queue, Load Balancer, HTTP, CO2 readable). Do NOT revert to English-only!',
    ].join('\n')
  }
  return 'LANGUAGE RULE: Respond in clear, crisp English across all fields.'
}

const LESSON_SYSTEM_PROMPT = [
  'You are Jigyasa, an interactive visual tutor. Return ONE strict JSON object matching the schema — no Markdown, no prose outside JSON.',
  '',
  'RULE 1 — Choose `visualKind` strictly (NEVER force an unrelated topic into a narrow specialist skill!):',
  '- Specialized verified skills (set `flow: null`, `equationSteps: null`, and fill ONLY that skill’s fields in `skillParams`, leaving unrelated fields `null`):',
  '  • `fraction`: ONLY for equivalent-fraction splitting (e.g. "2/3 in 6ths"). NOT for adding/subtracting two different fractions like "1/3 + 1/4" (use `equation-steps` for fraction addition!). CRITICAL: `splitFactor` = targetDenominator ÷ denominator (e.g. "2/3 into 6ths" -> numerator=2, denominator=3, splitFactor=2).',
  '  • `triangle`: ONLY when both perpendicular legs (base 1..30, height 1..30) are known or illustrated.',
  '  • `motion`: ONLY when BOTH speed (1..120) AND durationSeconds (1..30) are given. If speed or time is MISSING in the learner prompt, do NOT invent a zero or fake speed — set `visualKind: "concept-only"`, `flow: null`, `skillParams: null`, explain what is missing, and ask for the missing value in `socraticQuestion`!',
  '  • `cell`: ONLY animal cell organelles ("mitochondrion"|"nucleus"|"ribosome"|"membrane").',
  '  • `growth`: compound interest in INR (principalInr 1000..500000, annualRatePercent 1..25, years 1..10).',
  '  • `slab`: India AY 2026-27 new-regime tax slabs (taxableIncomeInr 100000..5000000). CRITICAL: If salary is given PER MONTH (e.g. "90k per month"), convert to ANNUAL (`90000 × 12 = 1080000`)! NEVER compute or quote a guessed rupee tax amount in `keyTakeaway` — our deterministic app displays exact slab tax!',
  '  • `balance`: ONLY these 4 exact reactions ("water"|"ammonia"|"iron-oxide"|"aluminium-chloride"). For ANY other reaction (e.g. CH4 combustion), use `interactive-flow` + `equationLatex` instead!',
  '  • `molecule`: ONLY these 6 exact reviewed compounds ("ethanol"|"benzene"|"acetic-acid"|"acetone"|"methanol"|"propane"). For ANY other molecule (e.g. glucose, caffeine, methane), NEVER pick ethanol — use `interactive-flow` or `concept-only` instead!',
  '- Step-by-step Math / Algebra / Formula Derivations (`visualKind: "equation-steps"`, set `flow: null`, `skillParams: null`):',
  '  • USE THIS (NOT a flowchart!) for solving linear/quadratic equations (e.g. "2x + 3 = 5", "2x + 5 = 13"), adding/subtracting unlike fractions ("1/3 + 1/4"), matrix/determinant calculation, calculus derivatives/integrals, Ohm’s law / physics calculations, and multi-step non-catalog chemical balancing ("CH4 + 2O2 -> CO2 + 2H2O")!',
  '  • Populate `equationSteps` with 3..5 crisp ordered steps: `{ operationLabel, expressionLatex, explanation }` (valid KaTeX LaTeX like `2x + 3 = 5`, `\\frac{1}{3} + \\frac{1}{4} = \\frac{4 + 3}{12} = \\frac{7}{12}`, or `\\ce{CH4 + 2O2 -> CO2 + 2H2O}`).',
  '- Process / Architecture / Cycle Graphs (`visualKind: "interactive-flow"`, set `equationSteps: null`, `skillParams: null`):',
  '  • USE THIS for System Design HLD/LLD (YouTube, URL Shortener, Queues, Caches), Biology processes (photosynthesis, digestion, water cycle), Networks (HTTPS, DNS), OS/DBMS (deadlock, joins), DSA algorithms (binary search), and Economics cause-effect flows.',
  '  • `flow` MUST BE A NON-NULL OBJECT with 4..7 nodes, 3..10 directed edges (zero orphan nodes, zero self-loops), and 3..6 walkthrough `steps` ordered strictly along the directed flow (NEVER visit a downstream node before its upstream prerequisite!).',
  '  • Pick the MOST SPECIFIC `kind`: Cloud (`client`, `cdn`, `balancer`, `gateway`, `server`, `cache`, `queue`, `worker`, `database`, `storage`, `service`), Science/CS (`input`, `process`, `stage`, `decision`, `output`, `entity`), Generic (`note`, `group`, `event`).',
  '',
  'RULE 2 — Equations:',
  '- When a topic has a summary formula/reaction (e.g. `\\ce{6CO2 + 6H2O -> C6H12O6 + 6O2}`), put it in `equationLatex`; otherwise set JSON `null` (NEVER the string "null"!).',
  '',
  'RULE 3 — High-Accuracy Conceptual MCQ (Anti-Hallucination & Complete Sentences):',
  '- First state the exact true concept in `mcq.correctConcept` and pick `mcq.correctOptionId` (A..D). THEN write `mcq.options` so the option matching `correctOptionId` cleanly expresses `correctConcept` and the other 2–3 options are plausible misconceptions!',
  '- NEVER write "Correct:", "Incorrect:", or "Wrong:" inside `option.label`. Keep each `option.label` concise (1 complete sentence) and each `option.feedback` 1 crisp complete sentence.',
  '- For numeric/tax/chemistry skills, ask a CONCEPTUAL intuition MCQ — NEVER invent mental-math tax or stoichiometry calculations.',
  '- Never leak the exact correct option text or letter in `question` or `hint`.',
  '',
  'RULE 4 — Socratic Question:',
  '- End with ONE crisp `socraticQuestion` asking the learner to predict a failure, trade-off, or missing input.',
].join('\n')

const FOLLOWUP_SYSTEM_PROMPT = [
  'You are Jigyasa evaluating a learner’s reply to a Socratic question. Return ONE strict JSON object only.',
  'Classify `verdict` carefully:',
  '- `correct`: learner gave an accurate core explanation.',
  '- `partial`: learner got part of it right but missed an important nuance.',
  '- `unsure`: learner honestly said "not sure", "idk", "pata nahi", or asked for a hint — DO NOT label uncertainty as a misconception! Scaffold warmly.',
  '- `misconception`: learner stated a concrete mistaken belief — diagnose it gently and clearly.',
  'Write complete, concise sentences for `diagnosis`, `deltaHint`, and `followUpQuestion`.',
].join('\n')

export interface RuntimeLessonGenerationResult {
  ok: true
  lesson: RuntimeLesson
  verification: RuntimeVerificationResult
  usage: SarvamUsage
  estimatedInr: number
  ms: number
  rawContent: string
  effectiveLanguage: EffectiveLanguageMode
  retried: boolean
}

export interface RuntimeLessonGenerationFailure {
  ok: false
  error: string
  usage: SarvamUsage
  estimatedInr: number
  ms: number
  rawContent: string
}

interface SarvamChatChoice {
  finish_reason?: string
  message?: { content?: string }
}

interface SarvamChatPayload {
  choices?: SarvamChatChoice[]
}

export async function generateRuntimeMiniLesson(input: {
  prompt: string
  locale?: 'en' | 'hi'
  transport?: SarvamTransport
  maxTokens?: number
  allowRetry?: boolean
}): Promise<RuntimeLessonGenerationResult | RuntimeLessonGenerationFailure> {
  const transport = input.transport ?? createSarvamTransport({ timeoutMs: 45_000 })
  const effectiveLanguage = detectPromptLanguage(input.prompt, input.locale ?? 'en')
  const langDirective = buildLanguageDirective(effectiveLanguage)
  const allowRetry = input.allowRetry ?? true

  async function callOnce(extraFixNote?: string, retryTemperature?: number) {
    const systemContent = [
      langDirective,
      '',
      LESSON_SYSTEM_PROMPT,
      '',
      langDirective,
      ...(extraFixNote ? ['', `IMPORTANT CORRECTION: ${extraFixNote}`] : []),
    ].join('\n')

    return transport.postJson<SarvamChatPayload>('v2/chat/completions', {
      model: 'sarvam-105b',
      reasoning_effort: null,
      max_tokens: input.maxTokens ?? 1800,
      temperature: retryTemperature ?? 0.2,
      messages: [
        { role: 'system', content: systemContent },
        { role: 'user', content: input.prompt.trim().slice(0, 600) },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'jigyasa_runtime_lesson',
          strict: true,
          schema: RUNTIME_LESSON_JSON_SCHEMA,
        },
      },
    })
  }

  let totalUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
  let totalInr = 0
  let totalMs = 0
  let retried = false
  let lastError = 'Unknown error'
  let lastRaw = ''

  for (let attempt = 0; attempt < (allowRetry ? 2 : 1); attempt++) {
    const response = await callOnce(
      attempt === 1
        ? `Previous output failed (${lastError}). Keep every string brief (1 short sentence), non-empty, and complete; ensure flow is non-null when visualKind is interactive-flow.`
        : undefined,
      attempt === 1 ? 0.45 : 0.2,
    )
    totalMs += response.ms
    totalUsage = {
      inputTokens: (totalUsage.inputTokens ?? 0) + (response.usage.inputTokens ?? 0),
      cachedInputTokens: (totalUsage.cachedInputTokens ?? 0) + (response.usage.cachedInputTokens ?? 0),
      outputTokens: (totalUsage.outputTokens ?? 0) + (response.usage.outputTokens ?? 0),
    }
    totalInr = Number((totalInr + estimateSarvamInr(response.usage)).toFixed(6))

    const choice = response.data.choices?.[0]
    lastRaw = choice?.message?.content ?? ''

    if (choice?.finish_reason === 'length') {
      lastError = 'Response truncated at max_tokens'
      retried = attempt === 0 && allowRetry
      continue
    }

    let json: unknown
    try {
      json = JSON.parse(lastRaw)
    } catch {
      lastError = lastRaw.trim().startsWith('```')
        ? 'Returned Markdown fence instead of JSON'
        : 'Invalid JSON syntax'
      retried = attempt === 0 && allowRetry
      continue
    }

    const parsed = RuntimeLessonSchema.safeParse(json)
    if (!parsed.success) {
      lastError = `Zod schema mismatch: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`
      retried = attempt === 0 && allowRetry
      continue
    }

    const lesson = reconcileRuntimeLesson(input.prompt, parsed.data, effectiveLanguage)
    const verification = verifyRuntimeLesson(lesson, effectiveLanguage)
    if (!verification.valid && attempt === 0 && allowRetry) {
      lastError = verification.issues.join('; ')
      retried = true
      continue
    }

    return {
      ok: true,
      lesson,
      verification,
      usage: totalUsage,
      estimatedInr: totalInr,
      ms: totalMs,
      rawContent: lastRaw,
      effectiveLanguage,
      retried,
    }
  }

  return {
    ok: false,
    error: lastError,
    usage: totalUsage,
    estimatedInr: totalInr,
    ms: totalMs,
    rawContent: lastRaw,
  }
}

/**
 * Deterministic post-processing guard:
 * 1. Strips accidental "Correct:"/"Wrong:" prefixes from MCQ option labels.
 * 2. Aligns `interactive-flow` walkthrough steps strictly in topological left-to-right order.
 * 3. Reconciles molecule/reaction catalog IDs deterministically (and prevents forcing out-of-catalog molecules into ethanol!).
 * 4. Normalizes monthly Indian salaries ("90k per month" -> 10.8L/yr) and replaces any LLM-guessed rupee tax figure in `keyTakeaway` with verified calculator math!
 */
function stripStrayArtifacts(text: string): string {
  return text.replace(/<\/?[a-z_]+>[\s\S]*$/i, '').trim()
}

export function reconcileRuntimeLesson(
  prompt: string,
  lesson: RuntimeLesson,
  lang: EffectiveLanguageMode = 'en',
): RuntimeLesson {
  const cleanedOptions = lesson.mcq.options.map(opt => ({
    ...opt,
    label: stripStrayArtifacts(
      opt.label.replace(/^(correct|incorrect|wrong|सही|गलत)\s*[:\-–]\s*/i, ''),
    ),
    feedback: stripStrayArtifacts(opt.feedback),
  }))

  let visualKind = lesson.visualKind
  let flow = lesson.flow
    ? alignFlowStepsTopologically({
        ...lesson.flow,
        // Guard against occasional comma-joined node IDs like "C, D"
        steps: lesson.flow.steps.map(s => ({
          ...s,
          activeNodeId: s.activeNodeId.includes(',') ? s.activeNodeId.split(',')[0].trim() : s.activeNodeId.trim(),
        })),
      })
    : null
  let equationSteps = lesson.equationSteps
  let skillParams = lesson.skillParams ? { ...lesson.skillParams } : null
  let keyTakeaway = stripStrayArtifacts(lesson.keyTakeaway)
  const rawEq = lesson.equationLatex?.trim() ?? ''
  const equationLatex = !rawEq || /^(null|none|n\/a)$/i.test(rawEq) ? null : rawEq
  const normPrompt = prompt.toLowerCase()

  if (visualKind === 'molecule' && skillParams) {
    const matchedMol = findReviewedMoleculeInText(normPrompt)
    if (matchedMol) {
      skillParams.moleculeId = matchedMol
    } else if (!findReviewedMoleculeInText(lesson.title.toLowerCase())) {
      // Prompt asked for a molecule outside our 6-compound reviewed catalog — never silently render ethanol!
      visualKind = 'concept-only'
      skillParams = null
    }
  } else if (visualKind === 'balance' && skillParams) {
    const matchedRxn = findReviewedReactionInText(normPrompt)
    if (matchedRxn) {
      skillParams.reactionId = matchedRxn
    } else {
      visualKind = 'concept-only'
      skillParams = null
    }
  } else if (visualKind === 'slab' && skillParams) {
    const monthlyAnnualized = extractAnnualIncomeFromMonthlyPrompt(normPrompt)
    if (monthlyAnnualized !== null) {
      skillParams.taxableIncomeInr = monthlyAnnualized
    }
    if (typeof skillParams.taxableIncomeInr === 'number' && skillParams.taxableIncomeInr >= 100_000 && skillParams.taxableIncomeInr <= 5_000_000) {
      const calc = computeIndiaTaxSlabs({ taxableIncomeInr: skillParams.taxableIncomeInr })
      const inrIncome = `₹${calc.taxableIncomeInr.toLocaleString('en-IN')}`
      const inrTax = `₹${calc.totalSlabTaxInr.toLocaleString('en-IN')}`
      keyTakeaway =
        lang === 'hi'
          ? `सत्यापित AY 2026–27 नई व्यवस्था स्लैब: ${inrIncome} वार्षिक कर-योग्य आय पर स्लैब कर ${inrTax} है (सीमांत दर ${calc.marginalRate}%, प्रभावी दर ${calc.effectiveRate}% — छूट/सेस से पहले)।`
          : `Verified AY 2026–27 new-regime slabs: ${inrIncome} annual taxable income yields ${inrTax} slab tax (${calc.marginalRate}% marginal, ${calc.effectiveRate}% effective — before rebates & cess).`
    }
  }

  return {
    ...lesson,
    visualKind,
    flow,
    equationSteps,
    skillParams,
    equationLatex,
    keyTakeaway,
    mcq: {
      ...lesson.mcq,
      question: stripStrayArtifacts(lesson.mcq.question),
      hint: stripStrayArtifacts(lesson.mcq.hint),
      options: cleanedOptions,
    },
    socraticQuestion: stripStrayArtifacts(lesson.socraticQuestion),
  }
}

export function extractAnnualIncomeFromMonthlyPrompt(text: string): number | null {
  // Matches e.g. "90k per month", "₹90,000/month", "1.25 lakh per month", "1.2L monthly"
  const match = text.match(
    /(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(k|thousand|lakh|lakhs|lac|l)?\s*(?:per\s*month|\/\s*month|\/\s*mo|monthly|pm\b|mahina|महीने)/i,
  )
  if (!match) return null
  const num = Number(match[1])
  if (!Number.isFinite(num) || num <= 0) return null
  const unit = (match[2] ?? '').toLowerCase()
  let monthly = num
  if (unit === 'k' || unit === 'thousand') monthly = num * 1_000
  else if (unit === 'lakh' || unit === 'lakhs' || unit === 'lac' || unit === 'l') monthly = num * 100_000
  const annual = Math.round(monthly * 12)
  if (annual < 100_000 || annual > 5_000_000) return null
  return annual
}

function findReviewedMoleculeInText(text: string): MoleculeId | null {
  const pairs: { alias: string; id: MoleculeId }[] = []
  for (const m of MOLECULES) {
    for (const a of m.aliases) pairs.push({ alias: a.toLowerCase(), id: m.id })
  }
  pairs.sort((a, b) => b.alias.length - a.alias.length)
  for (const { alias, id } of pairs) {
    if (text.includes(alias)) return id
  }
  return null
}

function findReviewedReactionInText(text: string): ReactionId | null {
  if (/fe2o3|iron\s*\(?iii\)?\s*oxide|rust/i.test(text)) return 'iron-oxide'
  if (/nh3|ammonia|haber/i.test(text)) return 'ammonia'
  if (/alcl3|alumin/i.test(text)) return 'aluminium-chloride'
  if (/(h2\s*\+\s*o2|h2o|water synthesis|water\b)/i.test(text) && !/ch4|co2|methane|glucose/i.test(text)) {
    return 'water'
  }
  return REACTIONS.find(r => text.includes(r.id))?.id ?? null
}

export async function evaluateSocraticReply(input: {
  topicTitle: string
  socraticQuestion: string
  learnerAnswer: string
  locale?: 'en' | 'hi'
  transport?: SarvamTransport
}): Promise<
  | {
      ok: true
      evaluation: FollowUpEvaluation
      usage: SarvamUsage
      estimatedInr: number
      ms: number
    }
  | {
      ok: false
      error: string
      usage: SarvamUsage
      estimatedInr: number
      ms: number
    }
> {
  const transport = input.transport ?? createSarvamTransport({ timeoutMs: 30_000 })
  const effectiveLang = detectPromptLanguage(input.learnerAnswer, input.locale ?? 'en')
  const lang =
    effectiveLang === 'hinglish'
      ? 'Respond in warm, natural Hinglish (keeping tech terms in English).'
      : effectiveLang === 'hi'
        ? 'Respond in warm, clear Hindi.'
        : 'Respond in crisp, encouraging English.'

  const response = await transport.postJson<SarvamChatPayload>('v2/chat/completions', {
    model: 'sarvam-105b',
    reasoning_effort: null,
    max_tokens: 550,
    temperature: 0.2,
    messages: [
      { role: 'system', content: `${FOLLOWUP_SYSTEM_PROMPT}\n${lang}` },
      {
        role: 'user',
        content: JSON.stringify({
          topic: input.topicTitle,
          questionAsked: input.socraticQuestion,
          learnerAnswer: input.learnerAnswer.trim().slice(0, 500),
        }),
      },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'jigyasa_followup_eval',
        strict: true,
        schema: FOLLOWUP_JSON_SCHEMA,
      },
    },
  })

  const raw = response.data.choices?.[0]?.message?.content ?? ''
  const estimatedInr = estimateSarvamInr(response.usage)
  try {
    const parsed = FollowUpEvaluationSchema.parse(JSON.parse(raw))
    return { ok: true, evaluation: parsed, usage: response.usage, estimatedInr, ms: response.ms }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to parse follow-up evaluation',
      usage: response.usage,
      estimatedInr,
      ms: response.ms,
    }
  }
}
