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

  /** Writes a section, then has it checked. Each provider call has its own reservation, so both count towards the cap. */
  async function writeAndCheck(request: ExpandSectionRequest): ReturnType<typeof generateSection> {
    const written = await generateSection(deps.transport, request)
    const { result } = written
    if (!result.ok) return written
    const rejected = { usage: written.usage, result: { ok: false, code: 'UNAVAILABLE' } } as const
    try {
      const check = await withPaidGate({
        operation: 'section_expand',
        idempotencyKey: `${request.idempotencyKey}-check`,
        estimatedMaxInr: PLANNER_MAX_INR,
        execute: () => checkSection(deps.transport, result.value, request.goal),
      }, deps.policy)
      if (check.ok && check.data.ok) return written
      console.error(`planner section check: ${check.ok ? 'answer or lesson rejected' : check.code}`)
    } catch (error) {
      // The section itself was already billed, so settle it normally instead of throwing.
      reportFailure('section_check', error)
    }
    return rejected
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
      const outcome = await metered('section_expand', request, () => writeAndCheck(request))
      if (!outcome.ok) return { ok: false, code: outcome.code, fallbackCourseId: FALLBACK_COURSE_ID }
      return { ok: true, source: 'generated', section: outcome.value, paidCalls: outcome.paidCalls && 2 }
    },
  }
}

export type PlannerService = ReturnType<typeof createPlannerService>
