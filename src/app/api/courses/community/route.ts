import { listPublicCourses } from '../../../../server/db/courses.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../../server/policy/rate-limit.ts'

export const runtime = 'nodejs'

export async function GET(request?: Request): Promise<Response> {
  if (request) {
    const burst = enforceApiBurstLimit(request, 'public:community', RATE_LIMIT_TIERS.publicRead)
    if (!burst.ok) return rateLimitedResponse(burst.retryAfterSec)
  }
  const { courses, dbReady } = await listPublicCourses(30)
  return Response.json(
    { ok: true, courses, dbReady },
    { status: 200, headers: { 'cache-control': 'public, max-age=30, stale-while-revalidate=60' } },
  )
}
