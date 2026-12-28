import { plannerTrace } from './diagnostics.ts'
import type { z } from 'zod'
import { createSarvamTransport } from '../sarvam/transport.ts'
import { readBody } from '../speech/http.ts'
import { plannerMode, plannerPolicy } from './access.ts'
import { createFixturePlanner } from './fixture.ts'
import { createPlannerService, FALLBACK_COURSE_ID, type PlannerService } from './service.ts'

const MAX_REQUEST_BYTES = 16 * 1024
const STATUS: Record<string, number> = {
  AUTH_REQUIRED: 401, PAID_DISABLED: 503, QUOTA_EXCEEDED: 429, INVALID_PLAN: 422,
  ANSWER_LEAK_DETECTED: 422, TRANSLATION_INTEGRITY_FAILED: 422, UNAVAILABLE: 503,
}

// One instance per server process, so a repeated request can reuse its result.
const service = plannerMode() === 'course-json' ? createFixturePlanner()
  : createPlannerService({ transport: createSarvamTransport({ timeoutMs: 45_000 }), policy: plannerPolicy() })

const reply = (body: object, status: number) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })

export function plannerRoute<TRequest, TResponse extends { ok: true } | { ok: false, code: string }>(
  schema: z.ZodType<TRequest>,
  handle: (service: PlannerService, request: TRequest) => Promise<TResponse>,
) {
  return async function POST(request: Request): Promise<Response> {
    let json: unknown = null
    try {
      const body = await readBody(request, MAX_REQUEST_BYTES)
      if (body) json = JSON.parse(new TextDecoder().decode(body))
    } catch {
      // Rejected by the schema below.
    }
    const parsed = schema.safeParse(json)
    if (!parsed.success) return reply({ ok: false, code: 'UNAVAILABLE', fallbackCourseId: FALLBACK_COURSE_ID }, 400)
    return plannerTrace.run({}, async () => {
      const response = await handle(service, parsed.data)
      if (response.ok) return reply(response, 200)
      const reason = plannerTrace.getStore()?.rejection
      const status = reason && reason !== 'invalid_checker_reply' && reason !== 'invalid_draft'
        ? 422 : STATUS[response.code] ?? 503
      const result = reply(response, status)
      const id = crypto.randomUUID()
      result.headers.set('x-request-id', id)
      console.error('planner request rejected', { id, status, code: response.code, reason })
      return result
    })
  }
}
