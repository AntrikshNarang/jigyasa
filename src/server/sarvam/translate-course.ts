// Server-only course & section prose translator powered by Sarvam's dedicated Translate API
// (`POST /translate` — `sarvam-translate:v1` across all 11 core Indian languages & English,
// and `mayura:v1` `code-mixed` for Hinglish).
// Translates ONLY learner-facing prose while keeping canonical IDs, correctOptionId,
// visual.skillId/input, flow edges, and KaTeX expressions 100% invariant.

import { z } from 'zod'
import type { CourseLanguage, ExpandedSection } from '../../learning/contracts/course.ts'
import {
  CONTENT_LANGUAGES,
  getContentLanguage,
  type SarvamSpeechLanguageCode,
} from '../../learning/contracts/languages.ts'
import { isInContentLanguage } from '../../learning/planner.ts'
import type { SarvamTransport, SarvamUsage } from './transport.ts'

export const OutlineTranslationOverlaySchema = z.strictObject({
  title: z.string().min(1).max(240),
  goal: z.string().min(1).max(700),
  outline: z.array(z.strictObject({ id: z.string().min(1).max(64), title: z.string().min(1).max(160) })).min(1).max(8),
})
export type OutlineTranslationOverlay = z.infer<typeof OutlineTranslationOverlaySchema>

export const SectionTranslationOverlaySchema = z.strictObject({
  title: z.string().min(1).max(200),
  instruction: z.string().min(10).max(1400),
  formatLabel: z.string().min(1).max(120),
  predictionQuestion: z.string().min(6).max(450),
  optionLabels: z.array(z.strictObject({ id: z.string().min(1).max(64), label: z.string().min(1).max(220) })).min(2).max(4),
  hints: z.array(z.string().min(2).max(320)).min(1).max(2),
  explanation: z.string().min(8).max(900),
  flowNodes: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(64),
        label: z.string().min(1).max(80),
        detail: z.string().max(200),
      }),
    )
    .optional(),
  flowStepCaptions: z.array(z.string().min(1).max(240)).optional(),
  equationStepsText: z
    .array(
      z.strictObject({
        operationLabel: z.string().min(1).max(140),
        explanation: z.string().min(1).max(280),
      }),
    )
    .optional(),
})
export type SectionTranslationOverlay = z.infer<typeof SectionTranslationOverlaySchema>

interface SarvamTranslateResp {
  translated_text?: string
}

const MAX_BATCH_CHARS = 1650

function flattenLine(text: string): string {
  return text.replace(/\s*\r?\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

/**
 * Pure Unicode script detector returning an explicit Sarvam language code (`en-IN`, `hi-IN`,
 * `ta-IN`, etc.) — `sarvam-translate:v1` requires an explicit source code rather than `'auto'`.
 */
export function detectSourceSarvamCode(
  lines: readonly string[],
  explicitSource?: CourseLanguage | 'auto',
): SarvamSpeechLanguageCode {
  if (explicitSource && explicitSource !== 'auto') {
    // Roman Hinglish input is Latin script; `en-IN` works cleanly on `sarvam-translate:v1`.
    if (explicitSource === 'hinglish') return 'en-IN'
    return getContentLanguage(explicitSource).sarvamCode
  }
  const sample = lines.join(' ')
  let bestCode: SarvamSpeechLanguageCode = 'en-IN'
  let bestCount = 0
  for (const meta of CONTENT_LANGUAGES) {
    if (!meta.scriptRegex) continue
    // Marathi and Hindi share Devanagari; default ambiguous Devanagari to hi-IN unless explicit.
    if (meta.code === 'mr') continue
    const globalRe = new RegExp(meta.scriptRegex.source, 'gu')
    const count = sample.match(globalRe)?.length ?? 0
    if (count > bestCount) {
      bestCount = count
      bestCode = meta.sarvamCode
    }
  }
  return bestCount >= 3 ? bestCode : 'en-IN'
}

async function callSarvamTranslateSingle(
  transport: SarvamTransport,
  input: string,
  sourceCode: SarvamSpeechLanguageCode,
  targetLanguage: CourseLanguage,
): Promise<string | null> {
  const targetMeta = getContentLanguage(targetLanguage)
  const isMayura = targetLanguage === 'hinglish'
  const body: Record<string, unknown> = {
    input,
    source_language_code: sourceCode,
    target_language_code: targetMeta.sarvamCode,
    model: isMayura ? 'mayura:v1' : 'sarvam-translate:v1',
    mode: isMayura ? 'code-mixed' : 'formal',
  }
  if (isMayura) {
    body.output_script = 'roman'
  }
  const reply = await transport.postJson<SarvamTranslateResp>('translate', body)
  const rawText = reply.data?.translated_text
  return typeof rawText === 'string' && rawText.trim() ? rawText : null
}

/**
 * Translates an array of single-line strings via Sarvam's dedicated `/translate` API,
 * chunking cleanly under 1,650 chars per call so line alignment stays strictly 1-to-1,
 * with per-line fallback if a batch ever adds or merges an unexpected newline.
 */
async function translateLinesWithSarvam(
  transport: SarvamTransport,
  lines: readonly string[],
  targetLanguage: CourseLanguage,
  sourceLanguage: CourseLanguage | 'auto' = 'auto',
): Promise<{ translated: string[] | null; usage: SarvamUsage }> {
  const sanitized = lines.map(flattenLine)
  const nonEmptyIndices: number[] = []
  for (let i = 0; i < sanitized.length; i += 1) {
    if (sanitized[i].length > 0) nonEmptyIndices.push(i)
  }
  if (nonEmptyIndices.length === 0) {
    return { translated: [...sanitized], usage: { characters: 0 } }
  }

  const targetMeta = getContentLanguage(targetLanguage)
  const sourceCode = detectSourceSarvamCode(sanitized, sourceLanguage)
  const isMayura = targetLanguage === 'hinglish'

  // No-op fast path if source and target are already the exact same language
  if (!isMayura && sourceCode === targetMeta.sarvamCode) {
    return { translated: [...sanitized], usage: { characters: 0 } }
  }

  const chunks: number[][] = []
  let current: number[] = []
  let currentChars = 0
  for (const idx of nonEmptyIndices) {
    const len = sanitized[idx].length + 1
    if (current.length > 0 && currentChars + len > MAX_BATCH_CHARS) {
      chunks.push(current)
      current = []
      currentChars = 0
    }
    current.push(idx)
    currentChars += len
  }
  if (current.length > 0) chunks.push(current)

  const output = [...sanitized]
  let totalChars = 0

  for (const chunk of chunks) {
    const input = chunk.map(i => sanitized[i]).join('\n')
    totalChars += input.length
    const rawText = await callSarvamTranslateSingle(transport, input, sourceCode, targetLanguage)
    if (!rawText) {
      return { translated: null, usage: { characters: totalChars } }
    }
    const parts = rawText
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean)

    if (chunk.length === 1) {
      output[chunk[0]] = parts.join(' ')
      continue
    }

    if (parts.length === chunk.length) {
      for (let j = 0; j < chunk.length; j += 1) {
        output[chunk[j]] = parts[j]
      }
      continue
    }

    // Batch drifted line count (e.g. model added a newline inside a long paragraph):
    // fall back to translating lines individually in bounded groups of 4 so 1-to-1 alignment is guaranteed.
    for (let offset = 0; offset < chunk.length; offset += 4) {
      const slice = chunk.slice(offset, offset + 4)
      const results = await Promise.all(
        slice.map(async idx => {
          totalChars += sanitized[idx].length
          const single = await callSarvamTranslateSingle(
            transport,
            sanitized[idx],
            sourceCode,
            targetLanguage,
          )
          return single ? flattenLine(single) : null
        }),
      )
      for (let k = 0; k < slice.length; k += 1) {
        if (!results[k]) return { translated: null, usage: { characters: totalChars } }
        output[slice[k]] = results[k]!
      }
    }
  }

  return { translated: output, usage: { characters: totalChars } }
}

/**
 * Pure structural merge: applies translated prose overlay onto a canonical section WITHOUT ever
 * altering `objectiveId`, option IDs, `correctOptionId`, `visual.skillId/input`, `flow.edges`,
 * node IDs/kinds, or KaTeX `expressionLatex`.
 */
export function applySectionTranslationOverlay(
  canonical: ExpandedSection,
  overlay: SectionTranslationOverlay,
): ExpandedSection {
  const optMap = new Map(overlay.optionLabels.map(o => [o.id, o.label]))
  const mergedOptions = canonical.options.map(opt => ({
    id: opt.id,
    label: optMap.get(opt.id)?.trim() || opt.label,
  }))

  let mergedFlow = canonical.flow
  if (canonical.flow && (overlay.flowNodes?.length || overlay.flowStepCaptions?.length)) {
    const nodeMap = new Map((overlay.flowNodes ?? []).map(n => [n.id, n]))
    mergedFlow = {
      ...canonical.flow,
      nodes: canonical.flow.nodes.map(n => {
        const tr = nodeMap.get(n.id)
        return tr
          ? {
              ...n,
              label: tr.label.trim() || n.label,
              detail: tr.detail.trim() || n.detail,
            }
          : n
      }),
      steps: canonical.flow.steps.map((s, idx) => ({
        ...s,
        caption: overlay.flowStepCaptions?.[idx]?.trim() || s.caption,
      })),
    }
  }

  let mergedEq = canonical.equationSteps
  if (canonical.equationSteps && overlay.equationStepsText?.length) {
    mergedEq = canonical.equationSteps.map((step, idx) => {
      const tr = overlay.equationStepsText?.[idx]
      return tr
        ? {
            ...step,
            operationLabel: tr.operationLabel.trim() || step.operationLabel,
            explanation: tr.explanation.trim() || step.explanation,
          }
        : step
    })
  }

  return {
    ...canonical,
    title: overlay.title.trim() || canonical.title,
    instruction: overlay.instruction.trim() || canonical.instruction,
    formatLabel: overlay.formatLabel.trim() || canonical.formatLabel,
    predictionQuestion: overlay.predictionQuestion.trim() || canonical.predictionQuestion,
    options: mergedOptions,
    hints: overlay.hints.length > 0 ? overlay.hints : canonical.hints,
    explanation: overlay.explanation.trim() || canonical.explanation,
    ...(mergedFlow ? { flow: mergedFlow } : {}),
    ...(mergedEq ? { equationSteps: mergedEq } : {}),
  }
}

export async function translateOutlineWithSarvam(
  transport: SarvamTransport,
  input: {
    title: string
    goal: string
    outline: readonly { id: string; title: string }[]
    targetLanguage: CourseLanguage
    sourceLanguage?: CourseLanguage
  },
): Promise<{ overlay: OutlineTranslationOverlay | null; usage: SarvamUsage }> {
  const lines = [input.title, input.goal, ...input.outline.map(o => o.title)]
  const { translated, usage } = await translateLinesWithSarvam(
    transport,
    lines,
    input.targetLanguage,
    input.sourceLanguage ?? 'auto',
  )
  if (!translated || translated.length !== lines.length) {
    return { overlay: null, usage }
  }
  const [title, goal, ...titles] = translated
  const sample = `${title} ${goal} ${titles.join(' ')}`
  if (!isInContentLanguage(sample, input.targetLanguage, 0.25)) {
    return { overlay: null, usage }
  }
  const parsed = OutlineTranslationOverlaySchema.safeParse({
    title: title.slice(0, 240),
    goal: goal.slice(0, 700),
    outline: input.outline.map((o, idx) => ({
      id: o.id,
      title: (titles[idx] ?? o.title).slice(0, 160),
    })),
  })
  return { overlay: parsed.success ? parsed.data : null, usage }
}

export async function translateSectionWithSarvam(
  transport: SarvamTransport,
  input: {
    section: ExpandedSection
    targetLanguage: CourseLanguage
    sourceLanguage?: CourseLanguage
  },
): Promise<{ overlay: SectionTranslationOverlay | null; usage: SarvamUsage }> {
  const { section } = input
  const lines: string[] = []
  const push = (val: string) => {
    const idx = lines.length
    lines.push(val)
    return idx
  }

  const titleIdx = push(section.title)
  const instIdx = push(section.instruction)
  const fmtIdx = push(section.formatLabel)
  const qIdx = push(section.predictionQuestion)
  const expIdx = push(section.explanation)
  const optIdxs = section.options.map(o => push(o.label))
  const hintIdxs = section.hints.map(h => push(h))
  const flowLabelIdxs = (section.flow?.nodes ?? []).map(n => push(n.label))
  const flowDetailIdxs = (section.flow?.nodes ?? []).map(n => push(n.detail ?? ''))
  const flowStepIdxs = (section.flow?.steps ?? []).map(s => push(s.caption))
  const eqOpIdxs = (section.equationSteps ?? []).map(s => push(s.operationLabel))
  const eqExpIdxs = (section.equationSteps ?? []).map(s => push(s.explanation))

  const { translated, usage } = await translateLinesWithSarvam(
    transport,
    lines,
    input.targetLanguage,
    input.sourceLanguage ?? 'auto',
  )
  if (!translated || translated.length !== lines.length) {
    return { overlay: null, usage }
  }

  const core = `${translated[instIdx]} ${translated[qIdx]} ${translated[expIdx]}`
  if (!isInContentLanguage(core, input.targetLanguage, 0.25)) {
    return { overlay: null, usage }
  }

  const flowNodes = section.flow
    ? section.flow.nodes.map((n, i) => ({
        id: n.id,
        label: (translated[flowLabelIdxs[i]] || n.label).slice(0, 80),
        detail: (translated[flowDetailIdxs[i]] || n.detail || '').slice(0, 200),
      }))
    : undefined

  const flowStepCaptions = section.flow
    ? section.flow.steps.map((s, i) => (translated[flowStepIdxs[i]] || s.caption).slice(0, 240))
    : undefined

  const equationStepsText = section.equationSteps
    ? section.equationSteps.map((s, i) => ({
        operationLabel: (translated[eqOpIdxs[i]] || s.operationLabel).slice(0, 140),
        explanation: (translated[eqExpIdxs[i]] || s.explanation).slice(0, 280),
      }))
    : undefined

  const parsed = SectionTranslationOverlaySchema.safeParse({
    title: translated[titleIdx].slice(0, 200),
    instruction: translated[instIdx].slice(0, 1400),
    formatLabel: translated[fmtIdx].slice(0, 120),
    predictionQuestion: translated[qIdx].slice(0, 450),
    optionLabels: section.options.map((o, i) => ({
      id: o.id,
      label: (translated[optIdxs[i]] || o.label).slice(0, 220),
    })),
    hints: section.hints.map((h, i) => (translated[hintIdxs[i]] || h).slice(0, 320)),
    explanation: translated[expIdx].slice(0, 900),
    ...(flowNodes ? { flowNodes } : {}),
    ...(flowStepCaptions ? { flowStepCaptions } : {}),
    ...(equationStepsText ? { equationStepsText } : {}),
  })
  return { overlay: parsed.success ? parsed.data : null, usage }
}
