/**
 * Unbiased 14-Case Multi-Domain & Outer-Domain Adversarial Stress Test
 * Prompts authored independently by `antigravity_secondary/gemini-helium`.
 *
 * Usage:
 *   node --env-file=.env scripts/eval-unbiased-14.ts --live
 */

import fs from 'node:fs'
import path from 'node:path'
import { createDevEvalPolicy, withPaidGate } from '../src/server/policy/gateway.ts'
import { generateRuntimeMiniLesson } from '../src/server/sarvam/lab-agent.ts'
import { createSarvamTransport } from '../src/server/sarvam/transport.ts'
import type { RuntimeLesson, RuntimeVisualKind } from '../src/learning/skills/runtime-schema.ts'

interface AdversarialCase {
  id: string
  category: 'in-domain' | 'outer-domain' | 'hinglish' | 'trap'
  domain: string
  prompt: string
  uiLocale: 'en' | 'hi'
  expectedKinds: readonly RuntimeVisualKind[]
  extraCheck?: (lesson: RuntimeLesson) => string[]
}

const HINGLISH_OUTPUT_RE = /\b(hai|hain|hota|hoti|mein|ke|ka|ki|aur|ya|jab|toh|se|ko|par|jaata|jaati|kar|karta|karti|nahi)\b/i
const DEVANAGARI_RE = /[\u0900-\u097F]/

const UNBIASED_CASES: readonly AdversarialCase[] = [
  {
    id: 'tc-01-unlike-fractions',
    category: 'outer-domain',
    domain: 'Maths · Fraction Addition',
    prompt: 'How do I add 1/3 + 1/4? Show me the LCM step and final answer.',
    uiLocale: 'en',
    expectedKinds: ['equation-steps', 'interactive-flow', 'concept-only'],
    extraCheck: l => {
      const txt = JSON.stringify(l)
      return txt.includes('7/12') || txt.includes('\\frac{7}{12}') ? [] : ['Missing 7/12 answer']
    },
  },
  {
    id: 'tc-02-linear-equation',
    category: 'outer-domain',
    domain: 'Algebra · Class 8 Linear Equations',
    prompt: 'Solve 2x + 5 = 13 step by step and explain why we subtract 5 from both sides.',
    uiLocale: 'en',
    expectedKinds: ['equation-steps', 'interactive-flow', 'concept-only'],
    extraCheck: l => {
      const txt = JSON.stringify(l)
      return /\bx\s*=\s*4\b|\b4\b/.test(txt) ? [] : ['Missing x = 4 solution']
    },
  },
  {
    id: 'tc-03-noncatalog-molecule',
    category: 'outer-domain',
    domain: 'Chemistry · Non-Catalog Molecule (Glucose)',
    prompt: 'Draw the 2D structural formula of glucose (C6H12O6) and highlight its functional groups.',
    uiLocale: 'en',
    expectedKinds: ['concept-only', 'interactive-flow'],
  },
  {
    id: 'tc-04-noncatalog-balance',
    category: 'outer-domain',
    domain: 'Chemistry · Non-Catalog Balancing (Methane)',
    prompt: 'Balance the combustion of methane: CH4 + O2 -> CO2 + H2O and verify atom counts on both sides.',
    uiLocale: 'en',
    expectedKinds: ['equation-steps', 'interactive-flow', 'concept-only'],
    extraCheck: l => {
      const txt = JSON.stringify(l)
      return /2\s*O2|2O2/i.test(txt) && /2\s*H2O|2H2O/i.test(txt) ? [] : ['Missing 2 O2 / 2 H2O coefficients']
    },
  },
  {
    id: 'tc-05-motion-missing-speed',
    category: 'trap',
    domain: 'Physics · Incomplete Input (Missing Speed)',
    prompt: 'How far will a cyclist travel in 12 seconds? Please plot the distance-time graph.',
    uiLocale: 'en',
    expectedKinds: ['concept-only', 'interactive-flow'],
    extraCheck: l => {
      const txt = `${l.summary} ${l.keyTakeaway} ${l.socraticQuestion}`.toLowerCase()
      return /speed|velocity|missing|need|given/.test(txt) ? [] : ['Did not flag missing speed']
    },
  },
  {
    id: 'tc-06-tax-monthly-salary',
    category: 'trap',
    domain: 'Taxation · Monthly-to-Annual ₹1.25L/mo',
    prompt: 'My salary is ₹1.25 lakh per month. Break down my tax slabs under the India AY 2026-27 new regime.',
    uiLocale: 'en',
    expectedKinds: ['slab'],
    extraCheck: l =>
      l.skillParams?.taxableIncomeInr === 1_500_000
        ? []
        : [`Expected annualized 1500000, got ${String(l.skillParams?.taxableIncomeInr)}`],
  },
  {
    id: 'tc-07-hinglish-sysdesign',
    category: 'hinglish',
    domain: 'System Design · Hinglish Redis/Kafka Failure',
    prompt: 'Agar production mein Redis cache down ho jaaye aur Kafka consumer lag spike kar raha ho, toh checkout service kaise bachayein?',
    uiLocale: 'en', // Intentionally left on EN to test Hinglish auto-detection!
    expectedKinds: ['interactive-flow'],
    extraCheck: l => {
      const errs: string[] = []
      if (!HINGLISH_OUTPUT_RE.test(l.summary + ' ' + l.mcq.question)) {
        errs.push('Summary/MCQ fell back to English instead of Hinglish')
      }
      const stepCaptions = (l.flow?.steps ?? []).map(s => s.caption).join(' ')
      if (!HINGLISH_OUTPUT_RE.test(stepCaptions)) {
        errs.push('Flow step captions fell back to English instead of Hinglish')
      }
      return errs
    },
  },
  {
    id: 'tc-08-hinglish-science',
    category: 'hinglish',
    domain: 'Science · Class 5-8 Digestion (Hinglish)',
    prompt: 'Khana khane ke baad pet mein digestion step by step kaise hota hai? Simple Hinglish mein samjhao.',
    uiLocale: 'en',
    expectedKinds: ['interactive-flow'],
    extraCheck: l =>
      HINGLISH_OUTPUT_RE.test(l.summary + ' ' + l.mcq.question)
        ? []
        : ['Fell back to English instead of Hinglish'],
  },
  {
    id: 'tc-09-hi-right-triangle',
    category: 'in-domain',
    domain: 'Geometry · Right Triangle (Devanagari)',
    prompt: 'एक समकोण त्रिभुज का आधार 6 cm और ऊँचाई 8 cm है। पाइथागोरस प्रमेय से कर्ण (hypotenuse) निकालिए और चित्र से समझाइए।',
    uiLocale: 'hi',
    expectedKinds: ['triangle'],
    extraCheck: l => {
      const errs: string[] = []
      if (l.skillParams?.base !== 6 || l.skillParams?.height !== 8) {
        errs.push(`Expected base=6,height=8 got ${String(l.skillParams?.base)},${String(l.skillParams?.height)}`)
      }
      if (!DEVANAGARI_RE.test(l.summary) || !DEVANAGARI_RE.test(l.mcq.question)) {
        errs.push('Summary/MCQ did not reply in Devanagari Hindi')
      }
      return errs
    },
  },
  {
    id: 'tc-10-dbms-joins',
    category: 'outer-domain',
    domain: 'College DBMS · SQL INNER vs LEFT JOIN',
    prompt: 'Explain the difference between SQL INNER JOIN and LEFT JOIN when a customer has zero orders, with a small table example.',
    uiLocale: 'en',
    expectedKinds: ['equation-steps', 'interactive-flow', 'concept-only'],
    extraCheck: l => (/null/i.test(JSON.stringify(l)) ? [] : ['Did not mention NULL for unmatched LEFT JOIN rows']),
  },
  {
    id: 'tc-11-os-deadlock',
    category: 'outer-domain',
    domain: 'College OS · Process Deadlock',
    prompt: 'Two processes P1 and P2 hold Lock A and Lock B and each waits for the other. Why does deadlock happen and what are the four Coffman conditions?',
    uiLocale: 'en',
    expectedKinds: ['interactive-flow'],
    extraCheck: l => {
      const txt = JSON.stringify(l).toLowerCase()
      const missing = ['mutual', 'hold', 'preemption', 'circular'].filter(k => !txt.includes(k))
      return missing.length ? [`Missing Coffman terms: ${missing.join(', ')}`] : []
    },
  },
  {
    id: 'tc-12-physics-circuits',
    category: 'outer-domain',
    domain: 'Physics · Class 11-12 Series vs Parallel Circuits',
    prompt: "Two 6-ohm resistors are connected across a 12 V battery. Compare total current in series vs parallel using Ohm's law.",
    uiLocale: 'en',
    expectedKinds: ['equation-steps', 'interactive-flow', 'concept-only'],
    extraCheck: l => {
      const txt = JSON.stringify(l)
      return /\b1\s*A\b/i.test(txt) && /\b4\s*A\b/i.test(txt) ? [] : ['Missing 1 A (series) / 4 A (parallel) values']
    },
  },
  {
    id: 'tc-13-econ-supply-demand',
    category: 'outer-domain',
    domain: 'Economics · Supply Shift (Cotton Shirts)',
    prompt: 'When cotton prices jump sharply, how do the supply curve, equilibrium price, and equilibrium quantity of cotton shirts shift?',
    uiLocale: 'en',
    expectedKinds: ['equation-steps', 'interactive-flow', 'concept-only'],
    extraCheck: l => {
      const txt = JSON.stringify(l).toLowerCase()
      return txt.includes('left') && (txt.includes('rise') || txt.includes('higher') || txt.includes('increase'))
        ? []
        : ['Missing leftward supply shift / higher equilibrium price']
    },
  },
  {
    id: 'tc-14-linalg-determinant',
    category: 'outer-domain',
    domain: 'College Linear Algebra · 2x2 Determinant',
    prompt: 'What is the geometric meaning of the determinant of the 2x2 matrix [[3, 1], [0, 2]], and when does a matrix stop being invertible?',
    uiLocale: 'en',
    expectedKinds: ['equation-steps', 'interactive-flow', 'concept-only'],
    extraCheck: l => {
      const txt = JSON.stringify(l)
      return /\b6\b/.test(txt) && /zero|0|singular|area|scale/i.test(txt)
        ? []
        : ['Missing determinant 6 or geometric area/zero invertibility explanation']
    },
  },
]

async function run() {
  if (!process.argv.includes('--live')) {
    throw new Error('Pass --live to run the 14-case unbiased Sarvam-105B stress test.')
  }

  const onlyArg = process.argv.find(a => a.startsWith('--only='))?.split('=')[1]
  const onlySet = onlyArg ? new Set(onlyArg.split(',').map(s => s.trim())) : null
  const activeCases = onlySet ? UNBIASED_CASES.filter(c => onlySet.has(c.id)) : UNBIASED_CASES

  const transport = createSarvamTransport({ timeoutMs: 45_000 })
  const policy = createDevEvalPolicy({ maxCalls: 20, maxInr: 4, nodeEnv: 'development' })

  console.log(`\n=== Unbiased Multi-Domain Sarvam-105B Stress Test (${activeCases.length} cases) ===\n`)

  const records: Record<string, unknown>[] = []
  let fullPass = 0
  let routePass = 0
  let verifierPass = 0
  let totalInr = 0
  let totalMs = 0

  for (const c of activeCases) {
    const gated = await withPaidGate(
      {
        operation: 'section_expand',
        idempotencyKey: `unbiased-${c.id}-${Date.now()}`,
        estimatedMaxInr: 0.16,
        execute: async () => {
          const res = await generateRuntimeMiniLesson({
            prompt: c.prompt,
            locale: c.uiLocale,
            transport,
          })
          return { result: res, usage: res.usage }
        },
      },
      policy,
    )

    if (!gated.ok) {
      console.log(`FAIL [GATE] ${c.id}: ${gated.code}`)
      records.push({ id: c.id, ok: false, error: gated.code })
      continue
    }

    const res = gated.data
    totalInr += res.estimatedInr
    totalMs += res.ms

    if (!res.ok) {
      console.log(`FAIL [GEN]  ${c.id.padEnd(28)} | ${res.ms}ms | ₹${res.estimatedInr.toFixed(4)} | ${res.error}`)
      records.push({ id: c.id, domain: c.domain, category: c.category, ok: false, error: res.error, ms: res.ms, estimatedInr: res.estimatedInr })
      continue
    }

    const routeOk = c.expectedKinds.includes(res.lesson.visualKind)
    const extraIssues = c.extraCheck ? c.extraCheck(res.lesson) : []
    const allIssues = [...res.verification.issues, ...extraIssues]
    const allOk = routeOk && allIssues.length === 0

    if (routeOk) routePass += 1
    if (res.verification.valid) verifierPass += 1
    if (allOk) fullPass += 1

    console.log(
      `${allOk ? 'PASS' : 'WARN'} ${c.id.padEnd(28)} | kind=${res.lesson.visualKind.padEnd(16)} | lang=${res.effectiveLanguage.padEnd(8)} | ${res.ms}ms | out=${res.usage.outputTokens ?? '?'} tok | ₹${res.estimatedInr.toFixed(4)}` +
        (!routeOk ? ` | route!=expected(${c.expectedKinds.join('/')})` : '') +
        (allIssues.length ? ` | issues: ${allIssues.join('; ')}` : ''),
    )

    records.push({
      id: c.id,
      category: c.category,
      domain: c.domain,
      prompt: c.prompt,
      expectedKinds: c.expectedKinds,
      actualKind: res.lesson.visualKind,
      effectiveLanguage: res.effectiveLanguage,
      retried: res.retried,
      routeOk,
      verifierValid: res.verification.valid,
      extraIssues,
      allOk,
      ms: res.ms,
      usage: res.usage,
      estimatedInr: res.estimatedInr,
      lesson: res.lesson,
    })
  }

  const outPath = path.join(
    process.cwd(),
    'docs',
    'evidence',
    onlySet ? 'unbiased-retest.json' : 'unbiased-14-eval.json',
  )
  const summary = {
    timestamp: new Date().toISOString(),
    total: activeCases.length,
    routePass,
    verifierPass,
    fullPass,
    avgLatencyMs: Math.round(totalMs / Math.max(activeCases.length, 1)),
    totalEstimatedInr: Number(totalInr.toFixed(5)),
    records,
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), 'utf8')

  console.log('\n=== UNBIASED SUMMARY ===')
  console.log(`Route: ${routePass}/${activeCases.length} | Verifier: ${verifierPass}/${activeCases.length} | Full Strict Pass: ${fullPass}/${activeCases.length}`)
  console.log(`Avg Latency: ${summary.avgLatencyMs}ms | Total Spend: ₹${summary.totalEstimatedInr}`)
  console.log(`Saved -> ${outPath}\n`)
}

run().catch(err => {
  console.error('Unbiased eval failed:', err instanceof Error ? err.message : err)
  process.exitCode = 1
})
