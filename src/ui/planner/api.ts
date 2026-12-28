import {
  ExpandSectionResponseSchema, PlanCourseResponseSchema,
  type ExpandSectionRequest, type ExpandSectionResponse, type PlanCourseRequest, type PlanCourseResponse,
} from '../../learning/contracts/course'
import type { PlannedObjective } from '../../learning/contracts/course'
import type { Plan } from './storage'
import { API_ROUTES } from '../../learning/contracts/registry'

export type FailureCode = 'SECTION_REJECTED' | Extract<PlanCourseResponse | ExpandSectionResponse, { ok: false }>['code']

async function post(url: string, body: object) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // Expansion makes two sequential calls, or four after a quick rejection. Allow time for them and HTTP overhead.
      signal: AbortSignal.timeout(url === API_ROUTES.courseExpand ? 110_000 : 55_000),
    })
    return { status: response.status, body: await response.json() as unknown }
  } catch {
    return null
  }
}

const unavailable = { ok: false, code: 'UNAVAILABLE' } as const

export async function requestPlan(request: PlanCourseRequest) {
  return PlanCourseResponseSchema.safeParse((await post(API_ROUTES.coursePlan, request))?.body).data ?? unavailable
}

/** Rejects a reply for a different section or language instead of showing it in the wrong place. */
export async function requestSection(request: ExpandSectionRequest) {
  const reply = await post(API_ROUTES.courseExpand, request)
  const response = ExpandSectionResponseSchema.safeParse(reply?.body).data
  if (!response) return unavailable
  if (!response.ok && response.code === 'UNAVAILABLE' && reply?.status === 422)
    return { ok: false, code: 'SECTION_REJECTED' } as const
  if (response.ok && (response.section.objectiveId !== request.objectiveId || response.section.locale !== request.locale)) return unavailable
  return response
}

/** Errors belong to the transient retry UI. Never overwrite saved work with a failed or stale reply. */
export function applyExpansion(plan: Plan, item: PlannedObjective, response: Awaited<ReturnType<typeof requestSection>>): Plan {
  if (!response.ok || !plan.outline.some(row => row.id === item.id && row.title === item.title)) return plan
  return { ...plan, sections: { ...plan.sections, [item.id]: response.section } }
}
