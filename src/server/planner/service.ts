import { plannerTrace } from './diagnostics.ts'
import type { PaidGateErrorCode, PaidOperation } from '../../learning/contracts/auth.ts'
import type {
  ExpandSectionRequest, ExpandSectionResponse, PlanCourseRequest, PlanCourseResponse,
} from '../../learning/contracts/course.ts'
import { totalMinutes } from '../../learning/planner.ts'
import { withPaidGate, type PaidGatePolicy } from '../policy/gateway.ts'
import { checkSection, generateOutline, generateSection, PLANNER_MAX_INR, type Generated } from '../sarvam/planner.ts'
import { SarvamTransportError, type SarvamTransport } from '../sarvam/transport.ts'

export const FALLBACK_COURSE_ID = 'system-design-lb'
const MAX_SAVED = 100
/** Starts a rewrite only while two more calls can still finish before the browser stops waiting. */
const REWRITE_WITHIN_MS = 10_000

type AccessCode = 'AUTH_REQUIRED' | 'PAID_DISABLED' | 'QUOTA_EXCEEDED' | 'UNAVAILABLE'
type Outcome<T, Code> = { ok: true, value: T, paidCalls: 0 | 1 } | { ok: false, code: Code | AccessCode }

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
  readonly outcome: { ok: false, code: string }
  constructor(outcome: { ok: false, code: string }) {
    super('Shared request failed')
    this.outcome = outcome
  }
}

/** Records the reason only. Never the goal, the answer or the learner. */
function reportFailure(operation: string, error: unknown) {
  const reason = error instanceof SarvamTransportError
    ? [error.code, error.status].filter(Boolean).join(' ')
    : error instanceof Error ? error.name : 'UnknownError'
  console.error(`planner ${operation} failed: ${reason}`)
}

export function createPlannerService(deps: { transport: SarvamTransport, policy: PaidGatePolicy }) {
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
        const gate = await withPaidGate<Generated<T, Code>['result']>({
          operation,
          idempotencyKey,
          estimatedMaxInr: PLANNER_MAX_INR,
          privateCacheLookup: async ({ userId }) => {
            const id = JSON.stringify([userId, operation, content])
            if (saved.has(id)) return { ok: true, value: saved.get(id) as T }
            const other = running.get(id)
            if (other) {
              const outcome = await other as Outcome<T, Code>
              if (!outcome.ok) throw new SharedFailure(outcome)
              return { ok: true, value: outcome.value }
            }
            claimed = id
            running.set(id, new Promise(resolve => { settle = resolve }))
            return null
          },
          // Rejected content was still billed, so it settles with usage instead of throwing.
          execute: generate,
        }, deps.policy)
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
        if (error instanceof SharedFailure) return error.outcome as { ok: false, code: Code }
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
   * Writes a section and has it checked. Rejected content is written again once, with the reason.
   * Each provider call has its own reservation, so all of them count towards the cap: usually two, never more than four.
   */
  async function writeAndCheck(request: ExpandSectionRequest, onCall: () => void): ReturnType<typeof generateSection> {
    const started = Date.now()
    type Reply = Awaited<ReturnType<typeof generateSection>>
    /** Null when the call was refused or failed. Its cause is not the content, so it never leads to a rewrite. */
    async function reserved(step: string, execute: () => Promise<Reply>): Promise<Reply['result'] | null> {
      try {
        const gate = await withPaidGate({
          operation: 'section_expand', idempotencyKey: `${request.idempotencyKey}-${step}`, estimatedMaxInr: PLANNER_MAX_INR,
          execute: () => {
            onCall()
            return execute()
          },
        }, deps.policy)
        if (gate.ok) return gate.data
        console.error(`planner section ${step}: ${gate.code}`)
      } catch (error) {
        // The first call was already billed, so settle it normally instead of throwing.
        reportFailure(`section_${step}`, error)
      }
      return null
    }
    const check = async (result: Reply['result'], step: string): Promise<Reply['result']> => result.ok
      ? await reserved(step, () => checkSection(deps.transport, result.value, request.goal)) ?? { ok: false, code: 'UNAVAILABLE' }
      : result

    onCall()
    const written = await generateSection(deps.transport, request)
    const first = await check(written.result, 'check')
    if (first.ok || !first.reason || Date.now() - started > REWRITE_WITHIN_MS) return { usage: written.usage, result: first }

    const { reason, question, notes } = first
    console.error(`planner section rewrite: ${reason}`)
    const second = await reserved('rewrite', () => {
      const trace = plannerTrace.getStore()
      if (trace) delete trace.rejection
      return generateSection(deps.transport, request, { reason, question, notes })
    })
    return { usage: written.usage, result: second ? await check(second, 'rewrite-check') : first }
  }

  return {
    async plan(request: PlanCourseRequest): Promise<PlanCourseResponse> {
      const outcome = await metered('course_plan', request, () => generateOutline(deps.transport, request))
      if (!outcome.ok) return { ok: false, code: outcome.code, fallbackCourseId: FALLBACK_COURSE_ID }
      return {
        ok: true, source: 'generated', matchedCourseId: null, outline: outcome.value,
        totalMinutes: totalMinutes(outcome.value), paidCalls: outcome.paidCalls,
      }
    },
    async expand(request: ExpandSectionRequest): Promise<ExpandSectionResponse> {
      let calls = 0
      const outcome = await metered('section_expand', request, () => writeAndCheck(request, () => { calls += 1 }))
      if (!outcome.ok) return { ok: false, code: outcome.code, fallbackCourseId: FALLBACK_COURSE_ID }
      return { ok: true, source: 'generated', section: outcome.value, paidCalls: outcome.paidCalls && calls }
    },
  }
}

export type PlannerService = ReturnType<typeof createPlannerService>
