import { plannerTrace } from './diagnostics.ts'
import type { PaidGateErrorCode, PaidOperation } from '../../learning/contracts/auth.ts'
import type {
  CourseLanguage,
  ExpandSectionRequest,
  ExpandSectionResponse,
  PlanCourseRequest,
  PlanCourseResponse,
} from '../../learning/contracts/course.ts'
import { totalMinutes } from '../../learning/planner.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import {
  checkSection,
  generateOutline,
  generateSection,
  generateVisualAttachment,
  PLANNER_MAX_INR,
  routeSectionVisual,
  type Generated,
  type SectionFailure,
} from '../sarvam/planner.ts'
import { SarvamTransportError, type SarvamTransport, type SarvamUsage } from '../sarvam/transport.ts'

export const FALLBACK_COURSE_ID = 'system-design-lb'
const MAX_SAVED = 100
/** Starts a rewrite only while two more calls can still finish before the browser stops waiting. */
const REWRITE_WITHIN_MS = 10_000

type AccessCode = 'AUTH_REQUIRED' | 'PAID_DISABLED' | 'QUOTA_EXCEEDED' | 'UNAVAILABLE'
type Outcome<T, Code> = { ok: true; value: T; paidCalls: 0 | 1 } | { ok: false; code: Code | AccessCode }

const GATE_CODES: Record<PaidGateErrorCode, AccessCode> = {
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  SESSION_EXPIRED: 'AUTH_REQUIRED',
  FORBIDDEN_OWNER: 'AUTH_REQUIRED',
  PAID_DISABLED: 'PAID_DISABLED',
  VOICE_PAUSED_AT_80_CAP: 'PAID_DISABLED',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  RATE_LIMITED: 'QUOTA_EXCEEDED',
  IDEMPOTENCY_CONFLICT: 'UNAVAILABLE',
  BUDGET_STORE_UNAVAILABLE: 'UNAVAILABLE',
}

/** Carries the first request's failure to anyone waiting on the same work. */
class SharedFailure extends Error {
  readonly outcome: { ok: false; code: string }
  constructor(outcome: { ok: false; code: string }) {
    super('Shared request failed')
    this.outcome = outcome
  }
}

/** Records the reason only. Never the goal, the answer or the learner. */
function reportFailure(operation: string, error: unknown) {
  const reason =
    error instanceof SarvamTransportError
      ? [error.code, error.status].filter(Boolean).join(' ')
      : error instanceof Error
        ? error.name
        : 'UnknownError'
  console.error(`planner ${operation} failed: ${reason}`)
}

function addUsage(a: SarvamUsage, b: SarvamUsage): SarvamUsage {
  return {
    inputTokens: (a.inputTokens ?? 0) + (b.inputTokens ?? 0),
    cachedInputTokens: (a.cachedInputTokens ?? 0) + (b.cachedInputTokens ?? 0),
    outputTokens: (a.outputTokens ?? 0) + (b.outputTokens ?? 0),
  }
}

export function createPlannerService(deps: { transport: SarvamTransport; policy: PaidGatePolicy }) {
  // Results are private to their owner and last for one server process.
  const saved = new Map<string, unknown>()
  const running = new Map<string, Promise<Outcome<unknown, string>>>()

  async function metered<T, Code extends string>(
    operation: PaidOperation,
    request: { idempotencyKey: string },
    generate: () => Promise<Generated<T, Code>>,
  ): Promise<Outcome<T, Code>> {
    const { idempotencyKey, ...content } = request
    let claimed: string | null = null
    let settle: (outcome: Outcome<T, Code>) => void = () => {}

    const run = async (): Promise<Outcome<T, Code>> => {
      try {
        const gate = await withPaidGate<Generated<T, Code>['result']>(
          {
            operation,
            idempotencyKey,
            estimatedMaxInr: PLANNER_MAX_INR,
            privateCacheLookup: async ({ userId }) => {
              const id = JSON.stringify([userId, operation, content])
              if (saved.has(id)) return { ok: true, value: saved.get(id) as T }
              const other = running.get(id)
              if (other) {
                const outcome = (await other) as Outcome<T, Code>
                if (!outcome.ok) throw new SharedFailure(outcome)
                return { ok: true, value: outcome.value }
              }
              claimed = id
              running.set(
                id,
                new Promise(resolve => {
                  settle = resolve
                }),
              )
              return null
            },
            // Rejected content was still billed, so it settles with usage instead of throwing.
            execute: generate,
          },
          deps.policy,
        )
        if (!gate.ok) return { ok: false, code: GATE_CODES[gate.code] }
        if (!gate.data.ok) {
          console.error(`planner ${operation} rejected: ${gate.data.code}`)
          return gate.data
        }
        if (claimed) {
          saved.set(claimed, gate.data.value)
          if (saved.size > MAX_SAVED) saved.delete(saved.keys().next().value!)
        }
        return { ok: true, value: gate.data.value, paidCalls: gate.paidCalls }
      } catch (error) {
        if (error instanceof SharedFailure) return error.outcome as { ok: false; code: Code }
        reportFailure(operation, error)
        return { ok: false, code: 'UNAVAILABLE' }
      }
    }

    const outcome = await run()
    if (claimed) {
      running.delete(claimed)
      settle(outcome)
    }
    return outcome
  }

  /**
   * P_D_parallel_split + Krisha PR #25 rejection diagnostics & bounded rewrite:
   * 1. Route visual modality & locked courseLanguage semantically (Stage 1)
   * 2. Run tiny Lesson+MCQ generator IN PARALLEL with tiny Flow/Equation visual generator (Stage 2)
   * 3. Run blind independent verifier (`checkSection`) — metered under its own reservation — and if
   *    content is rejected within REWRITE_WITHIN_MS, run ONE targeted critique-driven repair retry on
   *    ONLY the tiny Lesson+MCQ stage (reusing any valid visual!) with its own metered reservation.
   */
  async function writeAndCheck(
    request: ExpandSectionRequest,
    onCall: () => void,
  ): ReturnType<typeof generateSection> {
    const started = Date.now()
    let totalUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }

    onCall()
    const routed = await routeSectionVisual(deps.transport, request)
    totalUsage = addUsage(totalUsage, routed.usage)

    const isLiveRouted = !routed.route.passthroughDraft
    const [visualRes, firstWritten] = await Promise.all([
      generateVisualAttachment(deps.transport, request, routed.route),
      generateSection(deps.transport, request, {
        route: routed.route,
        skipHeuristicLeak: isLiveRouted,
      }),
    ])
    totalUsage = addUsage(totalUsage, addUsage(visualRes.usage, firstWritten.usage))

    const attachVisual = (written: Awaited<ReturnType<typeof generateSection>>) => {
      if (!written.result.ok) return written
      const value = written.result.value
      const merged = {
        ...value,
        ...(visualRes.flow ? { flow: visualRes.flow } : {}),
        ...(visualRes.equationSteps ? { equationSteps: visualRes.equationSteps } : {}),
      }
      return { ...written, result: { ok: true as const, value: merged } }
    }

    const runCheck = async (
      sectionRes: Awaited<ReturnType<typeof generateSection>>['result'],
      step: string,
    ): Promise<Awaited<ReturnType<typeof generateSection>>['result']> => {
      if (!sectionRes.ok) return sectionRes
      try {
        const check = await withPaidGate(
          {
            operation: 'section_expand',
            idempotencyKey: `${request.idempotencyKey}-${step}`,
            estimatedMaxInr: PLANNER_MAX_INR,
            execute: () => {
              onCall()
              return checkSection(deps.transport, sectionRes.value, request.goal)
            },
          },
          deps.policy,
        )
        if (!check.ok) {
          console.error(`planner section ${step}: ${check.code}`)
          return { ok: false, code: 'UNAVAILABLE' }
        }
        if (check.data.ok) return sectionRes
        console.error('planner section check: answer or lesson rejected')
        return check.data
      } catch (error) {
        reportFailure(`section_${step}`, error)
        return { ok: false, code: 'UNAVAILABLE' }
      }
    }

    const firstWrapped = attachVisual(firstWritten)
    const first = await runCheck(firstWrapped.result, 'check')
    if (first.ok || !first.reason || Date.now() - started > REWRITE_WITHIN_MS) {
      return { usage: totalUsage, result: first }
    }

    console.error(`planner section rewrite: ${first.reason}`)
    try {
      const rewriteGate = await withPaidGate(
        {
          operation: 'section_expand',
          idempotencyKey: `${request.idempotencyKey}-rewrite`,
          estimatedMaxInr: PLANNER_MAX_INR,
          execute: () => {
            onCall()
            const trace = plannerTrace.getStore()
            if (trace) delete trace.rejection
            return generateSection(deps.transport, request, {
              route: { ...routed.route, passthroughDraft: undefined },
              flow: visualRes.flow,
              equationSteps: visualRes.equationSteps,
              critique: first.critique,
              rejected: { reason: first.reason, question: first.question, notes: first.notes },
              temperature: 0.35,
              skipHeuristicLeak: isLiveRouted,
            })
          },
        },
        deps.policy,
      )
      if (!rewriteGate.ok) {
        console.error(`planner section rewrite: ${rewriteGate.code}`)
        return { usage: totalUsage, result: first }
      }
      const secondResult = attachVisual({ usage: totalUsage, result: rewriteGate.data }).result
      const checkedSecond = await runCheck(secondResult, 'rewrite-check')
      return { usage: totalUsage, result: checkedSecond }
    } catch (error) {
      reportFailure('section_rewrite', error)
      return { usage: totalUsage, result: first }
    }
  }

  return {
    async plan(request: PlanCourseRequest): Promise<PlanCourseResponse> {
      let resolvedCourseLanguage: CourseLanguage | undefined = request.courseLanguage
      const outcome = await metered('course_plan', request, async () => {
        const res = await generateOutline(deps.transport, request)
        if (res.courseLanguage) resolvedCourseLanguage = res.courseLanguage
        return res
      })
      if (!outcome.ok) return { ok: false, code: outcome.code, fallbackCourseId: FALLBACK_COURSE_ID }
      return {
        ok: true,
        source: 'generated',
        matchedCourseId: null,
        outline: outcome.value,
        totalMinutes: totalMinutes(outcome.value),
        ...(resolvedCourseLanguage ? { courseLanguage: resolvedCourseLanguage } : {}),
        paidCalls: outcome.paidCalls,
      }
    },
    async expand(request: ExpandSectionRequest): Promise<ExpandSectionResponse> {
      let calls = 0
      const outcome = await metered('section_expand', request, () =>
        writeAndCheck(request, () => {
          calls += 1
        }),
      )
      if (!outcome.ok) return { ok: false, code: outcome.code, fallbackCourseId: FALLBACK_COURSE_ID }
      return { ok: true, source: 'generated', section: outcome.value, paidCalls: outcome.paidCalls && calls }
    },
  }
}

export type PlannerService = ReturnType<typeof createPlannerService>
