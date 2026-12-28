// Non-PII structured activity telemetry and safe public Leaderboard RPC reader.

import type { AuthSession } from '../../learning/contracts/auth.ts'
import { createSupabaseServerClient } from '../auth/supabase.ts'
import { isMissingSchemaError, type ActivityEventType } from './helpers.ts'

export interface LeaderboardEntry {
  rank: number
  learnerId: string
  displayName: string
  avatarUrl: string | null
  coursesStarted: number
  coursesCompleted: number
  sectionsCompleted: number
  lessonsCompleted: number
  publishedCourses: number
  points: number
}

/**
 * Best-effort structured event log for signed-in learners.
 * Strictly non-PII (never stores emails, raw prompts, or secret headers) and never throws.
 */
export async function recordActivityEvent(
  session: AuthSession,
  event: {
    eventType: ActivityEventType
    surface: 'lesson' | 'planner' | 'sandbox' | 'profile'
    refId?: string | null
    meta?: Record<string, string | number | boolean | null>
  },
): Promise<void> {
  if (session.status !== 'authenticated') return
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return
    await supabase.from('activity_events').insert({
      owner_id: session.userId,
      event_type: event.eventType,
      surface: event.surface,
      ref_id: event.refId ? event.refId.slice(0, 128) : null,
      meta_json: event.meta ?? {},
    })
  } catch {
    // Non-blocking telemetry: never disrupt the learner's active flow.
  }
}

/**
 * Reads aggregate learner rankings from Postgres `public.get_leaderboard(p_limit)` RPC.
 * Uses only the public/user-scoped Supabase client (safe because RPC is SECURITY DEFINER
 * and returns aggregate counts ONLY for opted-in learners with zero private data).
 */
export async function getLeaderboard(
  limit = 25,
): Promise<{ entries: LeaderboardEntry[]; dbReady: boolean }> {
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { entries: [], dbReady: false }
    const clamped = Math.max(1, Math.min(100, Math.floor(limit)))
    const { data, error } = await supabase.rpc('get_leaderboard', { p_limit: clamped })
    if (error) {
      if (isMissingSchemaError(error)) return { entries: [], dbReady: false }
      return { entries: [], dbReady: false }
    }
    const rows = Array.isArray(data) ? data : []
    const entries: LeaderboardEntry[] = rows.map((row: Record<string, unknown>, idx: number) => ({
      rank: idx + 1,
      learnerId: String(row.learner_id ?? ''),
      displayName: String(row.display_name ?? 'Learner'),
      avatarUrl:
        typeof row.avatar_url === 'string' && row.avatar_url.startsWith('https://')
          ? row.avatar_url
          : null,
      coursesStarted: Number(row.courses_started ?? 0),
      coursesCompleted: Number(row.courses_completed ?? 0),
      sectionsCompleted: Number(row.sections_completed ?? 0),
      lessonsCompleted: Number(row.lessons_completed ?? 0),
      publishedCourses: Number(row.published_courses ?? 0),
      points: Number(row.points ?? 0),
    }))
    return { entries, dbReady: true }
  } catch {
    return { entries: [], dbReady: false }
  }
}
