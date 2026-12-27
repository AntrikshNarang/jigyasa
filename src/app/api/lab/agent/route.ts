import fs from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createDevEvalPolicy, withPaidGate } from '../../../../server/policy/gateway.ts'
import {
  evaluateSocraticReply,
  generateRuntimeMiniLesson,
} from '../../../../server/sarvam/lab-agent.ts'

export const runtime = 'nodejs'

const GenerateRequestSchema = z.strictObject({
  mode: z.literal('generate'),
  prompt: z.string().trim().min(3).max(600),
  locale: z.enum(['en', 'hi']).default('en'),
})

const FollowUpRequestSchema = z.strictObject({
  mode: z.literal('followup'),
  topicTitle: z.string().trim().min(2).max(120),
  socraticQuestion: z.string().trim().min(5).max(300),
  learnerAnswer: z.string().trim().min(1).max(500),
  locale: z.enum(['en', 'hi']).default('en'),
})

const LabAgentRequestSchema = z.discriminatedUnion('mode', [
  GenerateRequestSchema,
  FollowUpRequestSchema,
])

// Strictly dev-only bounded session policy (refuses in production).
let devPolicy: ReturnType<typeof createDevEvalPolicy> | null = null

function getDevPolicy() {
  if (process.env.NODE_ENV === 'production') return null
  if (!devPolicy) {
    devPolicy = createDevEvalPolicy({
      maxCalls: 40,
      maxInr: 5,
      userId: 'local-lab-tester',
      nodeEnv: 'development',
    })
  }
  return devPolicy
}

async function appendLabLog(entry: Record<string, unknown>) {
  try {
    const logPath = path.join(process.cwd(), 'docs', 'evidence', 'lab-agent-runs.jsonl')
    await fs.mkdir(path.dirname(logPath), { recursive: true })
    await fs.appendFile(
      logPath,
      JSON.stringify({ timestamp: new Date().toISOString(), ...entry }) + '\n',
      'utf8',
    )
  } catch {
    // Non-fatal in read-only filesystems
  }
}

export async function POST(req: Request) {
  const policy = getDevPolicy()
  if (!policy) {
    return NextResponse.json(
      { ok: false, error: 'Live lab mini-agent is enabled only in local development.' },
      { status: 403 },
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400 })
  }

  const parsed = LabAgentRequestSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues.map(i => i.message).join('; ') },
      { status: 400 },
    )
  }

  const input = parsed.data
  try {
    if (input.mode === 'generate') {
      const gated = await withPaidGate(
        {
          operation: 'section_expand',
          idempotencyKey: `lab-gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          estimatedMaxInr: 0.12,
          execute: async () => {
            const res = await generateRuntimeMiniLesson({
              prompt: input.prompt,
              locale: input.locale,
            })
            return { result: res, usage: res.usage }
          },
        },
        policy,
      )

      if (!gated.ok) {
        return NextResponse.json({ ok: false, error: `Gate blocked: ${gated.code}` }, { status: 429 })
      }

      const res = gated.data
      if (!res.ok) {
        await appendLabLog({
          mode: 'generate',
          prompt: input.prompt,
          locale: input.locale,
          ok: false,
          error: res.error,
          ms: res.ms,
          usage: res.usage,
          estimatedInr: res.estimatedInr,
        })
        return NextResponse.json(
          { ok: false, error: res.error, ms: res.ms, usage: res.usage, estimatedInr: res.estimatedInr },
          { status: 422 },
        )
      }

      await appendLabLog({
        mode: 'generate',
        prompt: input.prompt,
        locale: input.locale,
        ok: true,
        visualKind: res.lesson.visualKind,
        verified: res.verification.valid,
        issues: res.verification.issues,
        ms: res.ms,
        usage: res.usage,
        estimatedInr: res.estimatedInr,
        lesson: res.lesson,
      })

      return NextResponse.json({
        ok: true,
        lesson: res.lesson,
        verification: res.verification,
        usage: res.usage,
        estimatedInr: res.estimatedInr,
        ms: res.ms,
        sessionStats: policy.stats(),
      })
    }

    // Socratic follow-up reply evaluation
    const gated = await withPaidGate(
      {
        operation: 'mentor_turn',
        idempotencyKey: `lab-fu-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        estimatedMaxInr: 0.06,
        execute: async () => {
          const res = await evaluateSocraticReply({
            topicTitle: input.topicTitle,
            socraticQuestion: input.socraticQuestion,
            learnerAnswer: input.learnerAnswer,
            locale: input.locale,
          })
          return { result: res, usage: res.usage }
        },
      },
      policy,
    )

    if (!gated.ok) {
      return NextResponse.json({ ok: false, error: `Gate blocked: ${gated.code}` }, { status: 429 })
    }

    const res = gated.data
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error }, { status: 422 })
    }

    await appendLabLog({
      mode: 'followup',
      topicTitle: input.topicTitle,
      learnerAnswer: input.learnerAnswer,
      verdict: res.evaluation.verdict,
      ms: res.ms,
      usage: res.usage,
      estimatedInr: res.estimatedInr,
    })

    return NextResponse.json({
      ok: true,
      evaluation: res.evaluation,
      usage: res.usage,
      estimatedInr: res.estimatedInr,
      ms: res.ms,
      sessionStats: policy.stats(),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected Sarvam agent error'
    return NextResponse.json({ ok: false, error: message }, { status: 500 })
  }
}
