import { getLeaderboard } from '../../../server/db/activity.ts'
import {
  enforceApiBurstLimit,
  RATE_LIMIT_TIERS,
  rateLimitedResponse,
} from '../../../server/policy/rate-limit.ts'

export const runtime = 'nodejs'

export async function GET(request: Request): Promise<Response> {
  const burst = enforceApiBurstLimit(request, 'public:leaderboard', RATE_LIMIT_TIERS.publicRead)
  if (!burst.ok) return rateLimitedResponse(burst.retryAfterSec)
  const url = new URL(request.url)
  const rawLimit = Number(url.searchParams.get('limit') ?? '25')
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, rawLimit)) : 25
  const { entries, dbReady } = await getLeaderboard(limit)
  return Response.json(
    { ok: true, entries, dbReady },
    { status: 200, headers: { 'cache-control': 'public, max-age=30, stale-while-revalidate=60' } },
  )
}
