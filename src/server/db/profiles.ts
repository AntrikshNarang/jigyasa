// Learner profile auto-upsert on Google login + full Profile Dashboard aggregator.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { AuthSession } from '../../learning/contracts/auth.ts'
import type { Locale } from '../../learning/contracts/common.ts'
import { DEFAULT_VOICE_PRESET, type VoicePresetId } from '../../learning/contracts/speech.ts'
import { createSupabaseServerClient } from '../auth/supabase.ts'
import { listUserLessonCheckpoints, type StoredLessonCheckpoint } from './checkpoints.ts'
import {
  listUserCoursesAndEnrollments,
  type StoredCourseSummary,
  type StoredEnrollmentWithCourse,
} from './courses.ts'
import { isMissingSchemaError, type UpdateProfileInput } from './helpers.ts'
import { listRecentMentorThreads, type StoredMentorThread } from './threads.ts'
import { getUserDailyAllowance, type DailyAllowanceDetail } from './usage.ts'

export interface LearnerProfile {
  id: string
  displayName: string
  avatarUrl: string | null
  preferredLocale: Locale
  preferredVoice: VoicePresetId
  showOnLeaderboard: boolean
  updatedAt: string
}

function parseVoicePreset(raw: unknown): VoicePresetId {
  return raw === 'shubh' ? 'shubh' : DEFAULT_VOICE_PRESET
}

export interface ProfileDashboardData {
  profile: LearnerProfile
  inProgressCourses: StoredEnrollmentWithCourse[]
  completedCourses: StoredEnrollmentWithCourse[]
  createdCourses: StoredCourseSummary[]
  lessonCheckpoints: StoredLessonCheckpoint[]
  recentThreads: StoredMentorThread[]
  allowance: DailyAllowanceDetail
  stats: {
    coursesStarted: number
    coursesCompleted: number
    sectionsCompleted: number
    lessonsCompleted: number
    publishedCourses: number
    mentorThreadsCount: number
  }
  dbReady: boolean
}

/**
 * Automatically creates or refreshes the learner's profile row right after Google OAuth login.
 * Preserves existing `preferred_locale` and `show_on_leaderboard` preferences on returning logins.
 * Best-effort: never blocks login if migrations haven't been run yet.
 */
export async function upsertLearnerProfile(
  supabase: SupabaseClient,
  session: AuthSession,
): Promise<void> {
  if (session.status !== 'authenticated') return
  try {
    const nowIso = new Date().toISOString()
    await supabase.from('learner_profiles').upsert(
      {
        id: session.userId,
        display_name: session.displayName.slice(0, 120),
        avatar_url: session.avatarUrl ?? null,
        updated_at: nowIso,
      },
      { onConflict: 'id' },
    )
  } catch {
    // Non-blocking: login succeeds cleanly even before SQL migrations are applied.
  }
}

export async function updateLearnerProfile(
  session: AuthSession,
  patch: UpdateProfileInput,
): Promise<{ ok: true; profile: LearnerProfile } | { ok: false; code: 'AUTH_REQUIRED' | 'DB_UNAVAILABLE' }> {
  if (session.status !== 'authenticated') return { ok: false, code: 'AUTH_REQUIRED' }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { ok: false, code: 'DB_UNAVAILABLE' }

    const nowIso = new Date().toISOString()
    // Ensure profile row exists first before updating preference flags
    await upsertLearnerProfile(supabase, session)

    const updateFields: Record<string, unknown> = { updated_at: nowIso }
    if (patch.showOnLeaderboard !== undefined) {
      updateFields.show_on_leaderboard = patch.showOnLeaderboard
    }
    if (patch.preferredLocale !== undefined) {
      updateFields.preferred_locale = patch.preferredLocale
    }
    if (patch.preferredVoice !== undefined) {
      updateFields.preferred_voice = patch.preferredVoice
    }

    const { data, error } = await supabase
      .from('learner_profiles')
      .update(updateFields)
      .eq('id', session.userId)
      .select('*')
      .single()

    if (error || !data) {
      return { ok: false, code: 'DB_UNAVAILABLE' }
    }

    return {
      ok: true,
      profile: {
        id: String(data.id),
        displayName: String(data.display_name ?? session.displayName),
        avatarUrl: typeof data.avatar_url === 'string' ? data.avatar_url : null,
        preferredLocale: data.preferred_locale === 'hi' ? 'hi' : 'en',
        preferredVoice: parseVoicePreset(data.preferred_voice),
        showOnLeaderboard: Boolean(data.show_on_leaderboard),
        updatedAt: String(data.updated_at ?? nowIso),
      },
    }
  } catch {
    return { ok: false, code: 'DB_UNAVAILABLE' }
  }
}

export async function getProfileDashboardData(
  session: AuthSession,
): Promise<ProfileDashboardData | null> {
  if (session.status !== 'authenticated') return null

  const fallbackProfile: LearnerProfile = {
    id: session.userId,
    displayName: session.displayName,
    avatarUrl: session.avatarUrl ?? null,
    preferredLocale: 'en',
    preferredVoice: DEFAULT_VOICE_PRESET,
    showOnLeaderboard: true,
    updatedAt: new Date().toISOString(),
  }

  let profile = fallbackProfile
  let profileDbReady = false

  try {
    const supabase = await createSupabaseServerClient()
    if (supabase) {
      const { data, error } = await supabase
        .from('learner_profiles')
        .select('*')
        .eq('id', session.userId)
        .maybeSingle()

      if (!error && data) {
        profileDbReady = true
        profile = {
          id: String(data.id),
          displayName: String(data.display_name ?? session.displayName),
          avatarUrl:
            typeof data.avatar_url === 'string'
              ? data.avatar_url
              : (session.avatarUrl ?? null),
          preferredLocale: data.preferred_locale === 'hi' ? 'hi' : 'en',
          preferredVoice: parseVoicePreset(data.preferred_voice),
          showOnLeaderboard: Boolean(data.show_on_leaderboard),
          updatedAt: String(data.updated_at ?? new Date().toISOString()),
        }
      } else if (!error && !data) {
        // First visit after migrations were applied — auto-create row seamlessly!
        await upsertLearnerProfile(supabase, session)
        profileDbReady = true
      } else if (!isMissingSchemaError(error)) {
        profileDbReady = true
      }
    }
  } catch {
    profileDbReady = false
  }

  const [courseBundle, checkpointsRes, threadsRes, allowance] = await Promise.all([
    listUserCoursesAndEnrollments(session),
    listUserLessonCheckpoints(session),
    listRecentMentorThreads(session, 10),
    getUserDailyAllowance(session),
  ])

  const inProgressCourses = courseBundle.enrollments.filter(e => e.status !== 'completed')
  const completedCourses = courseBundle.enrollments.filter(e => e.status === 'completed')
  const sectionsCompleted = courseBundle.enrollments.reduce(
    (sum, e) => sum + e.sectionsCompleted,
    0,
  )
  const lessonsCompleted = checkpointsRes.items.filter(c => c.isCompleted).length
  const publishedCourses = courseBundle.createdCourses.filter(c => c.visibility === 'public').length

  return {
    profile,
    inProgressCourses,
    completedCourses,
    createdCourses: courseBundle.createdCourses,
    lessonCheckpoints: checkpointsRes.items,
    recentThreads: threadsRes.threads,
    allowance,
    stats: {
      coursesStarted: courseBundle.enrollments.length,
      coursesCompleted: completedCourses.length,
      sectionsCompleted,
      lessonsCompleted,
      publishedCourses,
      mentorThreadsCount: threadsRes.threads.length,
    },
    dbReady: profileDbReady && courseBundle.dbReady,
  }
}
