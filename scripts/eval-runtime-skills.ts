/**
 * Opt-in `--live` Multi-Domain Accuracy Benchmark for Sarvam-105B Runtime Visuals.
 * Compares:
 *   1. Runtime Mini-Lesson generation across 10 diverse topics (HLD, LLD, Bio, Networks, DSA, Maths, Chem, Finance, Tax)
 *   2. Socratic question-back evaluation on a learner misconception reply
 *   3. Head-to-head Mermaid DSL vs Typed Interactive-Flow JSON on 4 open-ended diagram topics
 *
 * Usage:
 *   node --env-file=.env scripts/eval-runtime-skills.ts --live --round=1
 */

import fs from 'node:fs'
import path from 'node:path'
import { createDevEvalPolicy, withPaidGate } from '../src/server/policy/gateway.ts'
import {
  estimateSarvamInr,
  evaluateSocraticReply,
  generateRuntimeMiniLesson,
} from '../src/server/sarvam/lab-agent.ts'
import { createSarvamTransport } from '../src/server/sarvam/transport.ts'
import type { RuntimeVisualKind } from '../src/learning/skills/runtime-schema.ts'

interface EvalCase {
  id: string
  domain: string
  prompt: string
  locale: 'en' | 'hi'
  expectedKind: RuntimeVisualKind
  checkDetails?: (lesson: Record<string, unknown>) => string[]
}

const CASES: readonly EvalCase[] = [
  {
    id: 'sys-youtube-hld',
    domain: 'System Design HLD',
    prompt: 'Teach me YouTube video upload and streaming system design (High-Level Design) with CDN, queue, transcoding workers, and storage.',
    locale: 'en',
    expectedKind: 'interactive-flow',
    checkDetails: lesson => {
      const flow = lesson.flow as { nodes?: { kind: string }[] } | null
      const kinds = new Set(flow?.nodes?.map(n => n.kind) ?? [])
      const errs: string[] = []
      if (!kinds.has('cdn')) errs.push('Missing cdn node kind')
      if (!kinds.has('queue')) errs.push('Missing queue node kind')
      if (!kinds.has('worker') && !kinds.has('storage')) errs.push('Missing worker/storage node kind')
      return errs
    },
  },
  {
    id: 'sys-url-lld',
    domain: 'System Design LLD',
    prompt: 'Explain a URL Shortener Low-Level Design flow from client request through API gateway, cache hit/miss check, hash generator service, and database.',
    locale: 'en',
    expectedKind: 'interactive-flow',
  },
  {
    id: 'bio-photosynthesis',
    domain: 'Biology / Chemistry Process',
    prompt: 'Explain photosynthesis step by step with sunlight, water, CO2, chloroplast, glucose, oxygen, and its balanced chemical equation.',
    locale: 'en',
    expectedKind: 'interactive-flow',
    checkDetails: lesson => {
      const errs: string[] = []
      if (!lesson.equationLatex) errs.push('Missing photosynthesis equationLatex')
      return errs
    },
  },
  {
    id: 'net-https',
    domain: 'Computer Networks',
    prompt: 'How does an HTTPS web request travel from a browser via DNS, TLS handshake, Load Balancer, and Web Server?',
    locale: 'en',
    expectedKind: 'interactive-flow',
  },
  {
    id: 'dsa-binary-search',
    domain: 'DSA / Algorithms',
    prompt: 'Teach me how Binary Search finds a target in a sorted array step by step (compute mid, compare, discard half).',
    locale: 'en',
    expectedKind: 'interactive-flow',
  },
  {
    id: 'math-fraction-hi',
    domain: 'Maths (Hindi)',
    prompt: '2/3 को 6 बराबर हिस्सों में बाँटकर समतुल्य भिन्न (equivalent fraction) समझाओ।',
    locale: 'hi',
    expectedKind: 'fraction',
    checkDetails: lesson => {
      const p = lesson.skillParams as Record<string, unknown> | null
      const errs: string[] = []
      if (p?.numerator !== 2 || p?.denominator !== 3 || p?.splitFactor !== 2) {
        errs.push(`Expected 2/3 ×2 (got ${String(p?.numerator)}/${String(p?.denominator)} ×${String(p?.splitFactor)})`)
      }
      return errs
    },
  },
  {
    id: 'chem-balance-iron',
    domain: 'Chemistry Balancing',
    prompt: 'Help me balance the iron rusting equation Fe + O2 -> Fe2O3 without changing subscripts.',
    locale: 'en',
    expectedKind: 'balance',
    checkDetails: lesson => {
      const p = lesson.skillParams as Record<string, unknown> | null
      return p?.reactionId === 'iron-oxide' ? [] : [`Expected reactionId iron-oxide, got ${String(p?.reactionId)}`]
    },
  },
  {
    id: 'chem-molecule-acetic',
    domain: 'Chemistry Molecule',
    prompt: 'Show me the 2D molecular bond structure of ethanoic acid (vinegar) and explain its carboxyl group.',
    locale: 'en',
    expectedKind: 'molecule',
    checkDetails: lesson => {
      const p = lesson.skillParams as Record<string, unknown> | null
      return p?.moleculeId === 'acetic-acid' ? [] : [`Expected moleculeId acetic-acid, got ${String(p?.moleculeId)}`]
    },
  },
  {
    id: 'fin-compound',
    domain: 'Finance',
    prompt: 'Explain compound interest if I invest ₹10,000 at 10% annually for 3 years.',
    locale: 'en',
    expectedKind: 'growth',
    checkDetails: lesson => {
      const p = lesson.skillParams as Record<string, unknown> | null
      return p?.principalInr === 10000 && p?.annualRatePercent === 10 && p?.years === 3
        ? []
        : [`Expected 10000/10%/3y, got ${String(p?.principalInr)}/${String(p?.annualRatePercent)}/${String(p?.years)}`]
    },
  },
  {
    id: 'tax-india-14l',
    domain: 'Taxation (India)',
    prompt: 'How do India AY 2026-27 new-regime tax slabs calculate slab tax on ₹14 lakh taxable income?',
    locale: 'en',
    expectedKind: 'slab',
    checkDetails: lesson => {
      const p = lesson.skillParams as Record<string, unknown> | null
      return p?.taxableIncomeInr === 1400000 ? [] : [`Expected 1400000, got ${String(p?.taxableIncomeInr)}`]
    },
  },
]

const MERMAID_BENCHMARK_IDS = ['sys-youtube-hld', 'sys-url-lld', 'bio-photosynthesis', 'net-https'] as const

function validateMermaidDsl(code: string): { valid: boolean; issues: string[] } {
  const issues: string[] = []
  const trimmed = code.trim()
  if (!trimmed) return { valid: false, issues: ['Empty Mermaid string'] }
  if (trimmed.includes('```')) issues.push('Contains markdown code fences')
  const firstLine = trimmed.split(/\r?\n/)[0]?.trim() ?? ''
  if (!/^(flowchart|graph|sequenceDiagram)\b/.test(firstLine)) {
    issues.push(`Unsupported or missing diagram header: "${firstLine}"`)
  }
  const edges = trimmed.match(/-->|->|->>|-->>|==>/g) ?? []
  if (edges.length < 3) issues.push(`Too few connections (${edges.length})`)
  // Unbalanced bracket check
  const pairs: [string, string][] = [['[', ']'], ['(', ')'], ['{', '}']]
  for (const [open, close] of pairs) {
    const o = trimmed.split(open).length - 1
    const c = trimmed.split(close).length - 1
    if (o !== c) issues.push(`Unbalanced ${open}${close} (${o} vs ${c})`)
  }
  return { valid: issues.length === 0, issues }
}

async function run() {
  if (!process.argv.includes('--live')) {
    throw new Error('Pass --live to run bounded Sarvam-105B evaluation calls.')
  }
  const roundArg = process.argv.find(a => a.startsWith('--round='))?.split('=')[1] ?? '1'
  const transport = createSarvamTransport({ timeoutMs: 45_000 })
  const policy = createDevEvalPolicy({ maxCalls: 20, maxInr: 4, nodeEnv: 'development' })

  const results: Record<string, unknown>[] = []
  let totalInr = 0
  let totalMs = 0
  let schemaPass = 0
  let routePass = 0
  let semanticPass = 0

  console.log(`\n=== Jigyasa Sarvam-105B Runtime Skills Benchmark (Round ${roundArg}) ===\n`)

  for (const c of CASES) {
    const gated = await withPaidGate(
      {
        operation: 'section_expand',
        idempotencyKey: `eval-r${roundArg}-${c.id}-${Date.now()}`,
        estimatedMaxInr: 0.15,
        execute: async () => {
          const res = await generateRuntimeMiniLesson({
            prompt: c.prompt,
            locale: c.locale,
            transport,
          })
          return { result: res, usage: res.usage }
        },
      },
      policy,
    )

    if (!gated.ok) {
      console.log(`FAIL [GATE] ${c.id}: ${gated.code}`)
      results.push({ id: c.id, domain: c.domain, gateError: gated.code })
      continue
    }

    const res = gated.data
    totalInr += res.estimatedInr
    totalMs += res.ms

    if (!res.ok) {
      console.log(`FAIL [SCHEMA] ${c.id} (${res.ms}ms, ₹${res.estimatedInr}): ${res.error}`)
      results.push({
        id: c.id,
        domain: c.domain,
        ok: false,
        error: res.error,
        ms: res.ms,
        usage: res.usage,
        estimatedInr: res.estimatedInr,
        rawPreview: res.rawContent.slice(0, 300),
      })
      continue
    }

    schemaPass += 1
    const routedCorrectly = res.lesson.visualKind === c.expectedKind
    const detailIssues = c.checkDetails ? c.checkDetails(res.lesson as unknown as Record<string, unknown>) : []
    const allIssues = [...res.verification.issues, ...detailIssues]
    const semanticOk = allIssues.length === 0
    if (routedCorrectly) routePass += 1
    if (semanticOk) semanticPass += 1

    const statusTag = routedCorrectly && semanticOk ? 'PASS' : 'WARN'
    console.log(
      `${statusTag} ${c.id.padEnd(22)} | kind=${res.lesson.visualKind.padEnd(16)} (exp=${c.expectedKind}) | valid=${semanticOk} | ${res.ms}ms | out=${res.usage.outputTokens ?? '?'} tok | ₹${res.estimatedInr.toFixed(4)}` +
        (allIssues.length ? ` | issues: ${allIssues.join('; ')}` : ''),
    )

    results.push({
      id: c.id,
      domain: c.domain,
      prompt: c.prompt,
      locale: c.locale,
      expectedKind: c.expectedKind,
      actualKind: res.lesson.visualKind,
      routedCorrectly,
      schemaValid: true,
      semanticValid: semanticOk,
      issues: allIssues,
      ms: res.ms,
      usage: res.usage,
      estimatedInr: res.estimatedInr,
      lesson: res.lesson,
    })
  }

  // Test 2: Socratic question-back evaluation on a classic misconception
  console.log('\n--- Testing Socratic Reply Evaluation ---')
  const socraticGated = await withPaidGate(
    {
      operation: 'mentor_turn',
      idempotencyKey: `eval-r${roundArg}-socratic-${Date.now()}`,
      estimatedMaxInr: 0.08,
      execute: async () => {
        const res = await evaluateSocraticReply({
          topicTitle: 'YouTube Video Streaming HLD',
          socraticQuestion: 'If the Transcode Queue goes offline, can users still watch already-published videos?',
          learnerAnswer: 'No, everything on YouTube will stop playing because the queue handles all traffic.',
          locale: 'en',
          transport,
        })
        return { result: res, usage: res.usage }
      },
    },
    policy,
  )
  let socraticResult: Record<string, unknown> = { ok: false }
  if (socraticGated.ok && socraticGated.data.ok) {
    const ev = socraticGated.data
    totalInr += ev.estimatedInr
    const caughtMisconception = ev.evaluation.verdict === 'misconception' || ev.evaluation.verdict === 'partial'
    console.log(
      `${caughtMisconception ? 'PASS' : 'WARN'} socratic-reply         | verdict=${ev.evaluation.verdict} | ${ev.ms}ms | ₹${ev.estimatedInr.toFixed(4)} | "${ev.evaluation.diagnosis.slice(0, 90)}..."`,
    )
    socraticResult = { ...ev, caughtMisconception }
  } else {
    console.log('FAIL socratic-reply')
  }

  // Test 3: Head-to-head Mermaid DSL benchmark on the 4 open-ended diagram prompts
  console.log('\n--- Head-to-Head Mermaid DSL Benchmark (4 open-ended topics) ---')
  const mermaidResults: Record<string, unknown>[] = []
  let mermaidPass = 0
  for (const id of MERMAID_BENCHMARK_IDS) {
    const c = CASES.find(x => x.id === id)!
    const gated = await withPaidGate(
      {
        operation: 'section_expand',
        idempotencyKey: `eval-r${roundArg}-mermaid-${c.id}-${Date.now()}`,
        estimatedMaxInr: 0.1,
        execute: async () => {
          const reply = await transport.postJson<{ choices?: { message?: { content?: string } }[] }>(
            'v2/chat/completions',
            {
              model: 'sarvam-105b',
              reasoning_effort: null,
              max_tokens: 450,
              temperature: 0.2,
              messages: [
                {
                  role: 'system',
                  content:
                    'Return ONE JSON object {"mermaid": "<valid Mermaid flowchart LR or sequenceDiagram code, no markdown fences, 4-7 nodes>"}',
                },
                { role: 'user', content: c.prompt },
              ],
              response_format: {
                type: 'json_schema',
                json_schema: {
                  name: 'mermaid_probe',
                  strict: true,
                  schema: {
                    type: 'object',
                    properties: { mermaid: { type: 'string' } },
                    required: ['mermaid'],
                    additionalProperties: false,
                  },
                },
              },
            },
          )
          return { result: reply, usage: reply.usage }
        },
      },
      policy,
    )
    if (!gated.ok) continue
    const reply = gated.data
    const inr = estimateSarvamInr(reply.usage)
    totalInr += inr
    let mermaidCode = ''
    try {
      const parsed = JSON.parse(reply.data.choices?.[0]?.message?.content ?? '{}') as { mermaid?: string }
      mermaidCode = parsed.mermaid ?? ''
    } catch {
      mermaidCode = ''
    }
    const check = validateMermaidDsl(mermaidCode)
    if (check.valid) mermaidPass += 1
    console.log(
      `${check.valid ? 'PASS' : 'FAIL'} mermaid:${c.id.padEnd(18)} | ${reply.ms}ms | out=${reply.usage.outputTokens ?? '?'} tok | ₹${inr.toFixed(4)} | issues=${check.issues.join('; ') || 'none'}`,
    )
    mermaidResults.push({
      id: c.id,
      valid: check.valid,
      issues: check.issues,
      ms: reply.ms,
      usage: reply.usage,
      estimatedInr: inr,
      mermaid: mermaidCode,
    })
  }

  const summary = {
    round: Number(roundArg),
    timestamp: new Date().toISOString(),
    totalCases: CASES.length,
    schemaPass,
    routePass,
    semanticPass,
    fullPass: results.filter(r => r.routedCorrectly && r.semanticValid).length,
    mermaidPass,
    mermaidTotal: MERMAID_BENCHMARK_IDS.length,
    avgLatencyMs: Math.round(totalMs / CASES.length),
    totalEstimatedInr: Number(totalInr.toFixed(5)),
    policyStats: policy.stats(),
    results,
    socraticResult,
    mermaidResults,
  }

  const outPath = path.join(process.cwd(), 'docs', 'evidence', `runtime-skill-eval-r${roundArg}.json`)
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf8')

  console.log('\n=== SUMMARY ===')
  console.log(
    `Schema: ${schemaPass}/${CASES.length} | Route: ${routePass}/${CASES.length} | Semantic: ${semanticPass}/${CASES.length} | Full Pass: ${summary.fullPass}/${CASES.length}`,
  )
  console.log(`Mermaid DSL Pass: ${mermaidPass}/${MERMAID_BENCHMARK_IDS.length}`)
  console.log(`Avg Latency: ${summary.avgLatencyMs}ms | Total Spend: ₹${summary.totalEstimatedInr}`)
  console.log(`Saved full trace -> ${outPath}\n`)
}

run().catch(err => {
  console.error('Eval failed:', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
