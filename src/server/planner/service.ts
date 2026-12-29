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
  repairSectionQuestion,
  routeSectionVisual,
  type Generated,
  type SectionFailure,
} from '../sarvam/planner.ts'
import { COURSE_VISUALS } from '../../learning/visuals.ts'
import { SarvamTransportError, type SarvamTransport, type SarvamUsage } from '../sarvam/transport.ts'

export const FALLBACK_COURSE_ID = 'system-design-lb'
const MAX_SAVED = 100
/** Starts a rewrite while remaining calls can finish well within browser timeout. */
const REWRITE_WITHIN_MS = 10_000
const LIVE_REPAIR_WITHIN_MS = 22_000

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
    policyOverride?: PaidGatePolicy,
  ): Promise<Outcome<T, Code>> {
    const activePolicy = policyOverride ?? deps.policy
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
          activePolicy,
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
   * P_D_parallel_split + Symmetric Verifier + Fast MCQ-only Repair inside ONE metered envelope:
   * 1. Route visual modality & locked courseLanguage semantically (Stage 1)
   * 2. Run tiny Lesson+MCQ generator IN PARALLEL with tiny Flow/Equation visual generator (Stage 2)
   * 3. Run symmetric blind verifier (`checkSection`) with exact same `coveredSummaries` & `facts`,
   *    accumulating ALL sub-call token usage into the single outer `section_expand` ledger entry!
   * 4. On rejection within REWRITE_WITHIN_MS, run up to 2 targeted repairs:
   *    - Fast MCQ-only repair when `lessonIsCorrect && isAboutTitle` already passed!
   *    - Full section rewrite only when lesson itself was wrong/off-topic.
   */
  async function writeAndCheck(
    request: ExpandSectionRequest,
    onCall: () => void,
    activePolicy: PaidGatePolicy,
  ): ReturnType<typeof generateSection> {
    const started = Date.now()
    let totalUsage: SarvamUsage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }

    onCall()
    const routed = await routeSectionVisual(deps.transport, request)
    totalUsage = addUsage(totalUsage, routed.usage)

    const isLiveRouted = !routed.route.passthroughDraft
    const resolvedFacts =
      isLiveRouted
        ? routed.route.visualKind in COURSE_VISUALS
          ? COURSE_VISUALS[routed.route.visualKind].facts
          : null
        : undefined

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
            internalStep: true,
            estimatedMaxInr: PLANNER_MAX_INR,
            execute: () => {
              onCall()
              return checkSection(deps.transport, sectionRes.value, request.goal, {
                coveredSummaries: request.outlineContext?.coveredSummaries,
                ...(isLiveRouted ? { factsOverride: resolvedFacts ?? null } : {}),
              })
            },
          },
          activePolicy,
        )
        if (!check.ok) {
          console.error(`planner section ${step}: ${check.code}`)
          return { ok: false, code: 'UNAVAILABLE' }
        }
        if (check.data.ok) return sectionRes
        console.error(`planner section ${step}: answer or lesson rejected (${check.data.reason ?? check.data.code})`)
        return check.data
      } catch (error) {
        reportFailure(`section_${step}`, error)
        return { ok: false, code: 'UNAVAILABLE' }
      }
    }

    let currentCandidate = attachVisual(firstWritten).result
    let verdict = await runCheck(currentCandidate, 'check')

    const maxRepairs = isLiveRouted ? 2 : 1
    const withinMs = isLiveRouted ? LIVE_REPAIR_WITHIN_MS : REWRITE_WITHIN_MS

    for (let attempt = 0; attempt < maxRepairs; attempt++) {
      if (verdict.ok || !verdict.reason || Date.now() - started > withinMs) {
        return { usage: totalUsage, result: verdict }
      }
      const failedVerdict = verdict

      console.error(`planner section repair #${attempt + 1}: ${failedVerdict.reason} (lessonValid=${Boolean(failedVerdict.lessonValid)})`)
      const repairKey = attempt === 0 ? `${request.idempotencyKey}-rewrite` : `${request.idempotencyKey}-repair-${attempt + 1}`
      const checkStep = attempt === 0 ? 'rewrite-check' : `repair-check-${attempt + 1}`
      const temp = attempt === 0 ? 0.35 : 0.55

      try {
        const repairGate = await withPaidGate(
          {
            operation: 'section_expand',
            idempotencyKey: repairKey,
            internalStep: true,
            estimatedMaxInr: PLANNER_MAX_INR,
            execute: () => {
              onCall()
              const trace = plannerTrace.getStore()
              if (trace) delete trace.rejection
              if (isLiveRouted && failedVerdict.lessonValid && currentCandidate.ok) {
                return repairSectionQuestion(deps.transport, request, currentCandidate.value, {
                  route: routed.route,
                  critique: failedVerdict.critique ?? failedVerdict.notes ?? `Fix ${failedVerdict.reason}`,
                  temperature: temp,
                  skipHeuristicLeak: true,
                })
              }
              const prevSection = currentCandidate.ok ? currentCandidate.value : null
              return generateSection(deps.transport, request, {
                route: { ...routed.route, passthroughDraft: undefined },
                flow: visualRes.flow,
                equationSteps: visualRes.equationSteps,
                critique: failedVerdict.critique,
                rejected: {
                  reason: failedVerdict.reason,
                  question: failedVerdict.question,
                  notes: failedVerdict.notes,
                  ...(prevSection
                    ? {
                        previousLesson: prevSection.instruction,
                        previousCorrectAnswer: prevSection.options.find(
                          o => o.id === prevSection.correctOptionId,
                        )?.label,
                        previousWrongAnswers: prevSection.options
                          .filter(o => o.id !== prevSection.correctOptionId)
                          .map(o => o.label),
                      }
                    : {}),
                },
                temperature: temp,
                skipHeuristicLeak: isLiveRouted,
              })
            },
          },
          activePolicy,
        )
        if (!repairGate.ok) {
          console.error(`planner section repair #${attempt + 1}: ${repairGate.code}`)
          return { usage: totalUsage, result: verdict }
        }
        currentCandidate = attachVisual({ usage: totalUsage, result: repairGate.data }).result
        verdict = await runCheck(currentCandidate, checkStep)
      } catch (error) {
        reportFailure(`section_repair_${attempt + 1}`, error)
        return { usage: totalUsage, result: verdict }
      }
    }

    return { usage: totalUsage, result: verdict }
  }

  return {
    async plan(
      request: PlanCourseRequest,
      options?: { policy?: PaidGatePolicy },
    ): Promise<PlanCourseResponse> {
      let resolvedCourseLanguage: CourseLanguage | undefined = request.courseLanguage
      const outcome = await metered(
        'course_plan',
        request,
        async () => {
          const res = await generateOutline(deps.transport, request)
          if (res.courseLanguage) resolvedCourseLanguage = res.courseLanguage
          return res
        },
        options?.policy,
      )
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
    async expand(
      request: ExpandSectionRequest,
      options?: { policy?: PaidGatePolicy },
    ): Promise<ExpandSectionResponse> {
      let calls = 0
      const activePolicy = options?.policy ?? deps.policy
      const outcome = await metered(
        'section_expand',
        request,
        () =>
          writeAndCheck(
            request,
            () => {
              calls += 1
            },
            activePolicy,
          ),
        activePolicy,
      )
      if (!outcome.ok) return { ok: false, code: outcome.code, fallbackCourseId: FALLBACK_COURSE_ID }
      return { ok: true, source: 'generated', section: outcome.value, paidCalls: outcome.paidCalls && calls }
    },
  }
}

export type PlannerService = ReturnType<typeof createPlannerService>
