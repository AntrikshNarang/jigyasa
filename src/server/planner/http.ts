import { plannerTrace } from './diagnostics.ts'
import type { z } from 'zod'
import { resolveApiRequestPolicy } from '../auth/supabase.ts'
import { logApiRequest } from '../observability/dev-log.ts'
import type { PaidGatePolicy } from '../policy/gateway.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../policy/rate-limit.ts'
import { createSarvamTransport } from '../sarvam/transport.ts'
import { readBody } from '../speech/http.ts'
import { plannerMode, plannerPolicy } from './access.ts'
import { createFixturePlanner } from './fixture.ts'
import { createPlannerService, FALLBACK_COURSE_ID, type PlannerService } from './service.ts'

const MAX_REQUEST_BYTES = 16 * 1024
const STATUS: Record<string, number> = {
  AUTH_REQUIRED: 401, PAID_DISABLED: 503, QUOTA_EXCEEDED: 429, RATE_LIMITED: 429, INVALID_PLAN: 422,
  ANSWER_LEAK_DETECTED: 422, TRANSLATION_INTEGRITY_FAILED: 422, UNAVAILABLE: 503,
}

// One instance per server process, so a repeated request can reuse its result.
const sharedTransport = createSarvamTransport({ timeoutMs: 45_000 })
const fixtureService = createFixturePlanner()
const liveService = createPlannerService({ transport: sharedTransport, policy: plannerPolicy() })

const reply = (body: object, status: number) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })

export function plannerRoute<TRequest, TResponse extends { ok: true } | { ok: false, code: string }>(
  schema: z.ZodType<TRequest>,
  handle: (service: PlannerService, request: TRequest, options?: { policy?: PaidGatePolicy }) => Promise<TResponse>,
) {
  return async function POST(request: Request): Promise<Response> {
    const started = Date.now()
    const routePath = new URL(request.url).pathname
    let json: unknown = null
    try {
      const body = await readBody(request, MAX_REQUEST_BYTES)
      if (body) json = JSON.parse(new TextDecoder().decode(body))
    } catch {
      // Rejected by the schema below.
    }
    const parsed = schema.safeParse(json)
    if (!parsed.success) return reply({ ok: false, code: 'UNAVAILABLE', fallbackCourseId: FALLBACK_COURSE_ID }, 400)

    const { policy, session, hasAuthCookie } = await resolveApiRequestPolicy()
    const burst = enforceApiBurstLimit(request, `planner:${routePath}`, RATE_LIMIT_TIERS.paidAi, session)
    if (!burst.ok) {
      logApiRequest({
        route: routePath,
        session,
        hasAuthCookie,
        statusCode: 429,
        outcomeCode: 'RATE_LIMITED',
        ms: Date.now() - started,
      })
      return rateLimitedResponse(burst.retryAfterSec, { fallbackCourseId: FALLBACK_COURSE_ID })
    }

    const mode = plannerMode()
    const isRealSignedIn = session.status === 'authenticated'
    // Real signed-in learners (Google OAuth or local Docker dev-local) always get the live Sarvam planner
    // unless explicitly closed via PLANNER_DEV_LIVE=0 (used by offline E2E suites).
    const useLiveForSignedInDev = mode === 'course-json' && isRealSignedIn
    const activeService =
      mode === 'course-json' && !useLiveForSignedInDev ? fixtureService : liveService
    const usePerRequestPolicy =
      useLiveForSignedInDev ||
      (mode !== 'course-json' && (isRealSignedIn || process.env.NODE_ENV === 'production'))

    return plannerTrace.run({}, async () => {
      const response = await handle(
        activeService,
        parsed.data,
        usePerRequestPolicy ? { policy } : undefined,
      )
      if (response.ok) {
        logApiRequest({
          route: routePath,
          session,
          hasAuthCookie,
          statusCode: 200,
          outcomeCode: 'ok',
          paidCalls: 'paidCalls' in response && typeof response.paidCalls === 'number' ? response.paidCalls : undefined,
          ms: Date.now() - started,
        })
        return reply(response, 200)
      }
      const reason = plannerTrace.getStore()?.rejection
      const status = reason && reason !== 'invalid_checker_reply' && reason !== 'invalid_draft'
        ? 422 : STATUS[response.code] ?? 503
      const result = reply(response, status)
      const id = crypto.randomUUID()
      result.headers.set('x-request-id', id)
      console.error('planner request rejected', { id, status, code: response.code, reason })
      logApiRequest({
        route: routePath,
        session,
        hasAuthCookie,
        statusCode: status,
        outcomeCode: reason ?? response.code,
        ms: Date.now() - started,
      })
      return result
    })
  }
}
