// Owner-scoped guided lesson checkpoints with optimistic version concurrency (#10 AC #5).

import type { AuthSession } from '../../learning/contracts/auth.ts'
import { AnyCheckpointSchema, type AnyCheckpoint } from '../../learning/contracts/lesson.ts'
import { createSupabaseServerClient } from '../auth/supabase.ts'
import { recordActivityEvent } from './activity.ts'
import { isMissingSchemaError, type SaveCheckpointInput } from './helpers.ts'

export interface StoredLessonCheckpoint {
  lessonId: string
  courseId: string
  courseRevision: number
  lessonRevision: number
  version: number
  activeStepId: string
  completedSteps: number
  totalSteps: number
  isCompleted: boolean
  checkpoint: AnyCheckpoint
  details?: { views: Record<string, unknown>; summary: boolean }
  updatedAt: string
}

export type SaveCheckpointResult =
  | { ok: true; version: number; updatedAt: string; isCompleted: boolean }
  | {
      ok: false
      code: 'AUTH_REQUIRED' | 'STALE_VERSION' | 'DB_UNAVAILABLE'
      serverCheckpoint?: StoredLessonCheckpoint
    }

function parseRow(row: Record<string, unknown>): StoredLessonCheckpoint | null {
  const payload = row.checkpoint_json as
    | { checkpoint?: unknown; details?: { views: Record<string, unknown>; summary: boolean } }
    | null
  const rawCp = payload && typeof payload === 'object' && 'checkpoint' in payload ? payload.checkpoint : payload
  const parsed = AnyCheckpointSchema.safeParse(rawCp)
  if (!parsed.success) return null
  return {
    lessonId: String(row.lesson_id),
    courseId: String(row.course_id),
    courseRevision: Number(row.course_revision ?? 1),
    lessonRevision: Number(row.lesson_revision ?? 1),
    version: Number(row.version ?? parsed.data.checkpointVersion),
    activeStepId: String(row.active_step_id ?? parsed.data.activeStepId),
    completedSteps: Number(row.completed_steps ?? parsed.data.completedStepIds.length),
    totalSteps: Number(row.total_steps ?? 3),
    isCompleted: Boolean(row.is_completed),
    checkpoint: parsed.data,
    details:
      payload && typeof payload === 'object' && 'details' in payload ? payload.details : undefined,
    updatedAt: String(row.updated_at ?? parsed.data.updatedAt),
  }
}

export async function getLessonCheckpoint(
  session: AuthSession,
  lessonId: string,
): Promise<{ checkpoint: StoredLessonCheckpoint | null; dbReady: boolean }> {
  if (session.status !== 'authenticated') return { checkpoint: null, dbReady: false }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { checkpoint: null, dbReady: false }
    const { data, error } = await supabase
      .from('lesson_checkpoints')
      .select('*')
      .eq('owner_id', session.userId)
      .eq('lesson_id', lessonId)
      .maybeSingle()

    if (error) {
      if (isMissingSchemaError(error)) return { checkpoint: null, dbReady: false }
      return { checkpoint: null, dbReady: false }
    }
    if (!data) return { checkpoint: null, dbReady: true }
    return { checkpoint: parseRow(data as Record<string, unknown>), dbReady: true }
  } catch {
    return { checkpoint: null, dbReady: false }
  }
}

export async function listUserLessonCheckpoints(
  session: AuthSession,
): Promise<{ items: StoredLessonCheckpoint[]; dbReady: boolean }> {
  if (session.status !== 'authenticated') return { items: [], dbReady: false }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { items: [], dbReady: false }
    const { data, error } = await supabase
      .from('lesson_checkpoints')
      .select('*')
      .eq('owner_id', session.userId)
      .order('updated_at', { ascending: false })
      .limit(20)
    if (error) {
      return { items: [], dbReady: !isMissingSchemaError(error) }
    }
    const items = (data ?? [])
      .map(r => parseRow(r as Record<string, unknown>))
      .filter((x): x is StoredLessonCheckpoint => x !== null)
    return { items, dbReady: true }
  } catch {
    return { items: [], dbReady: false }
  }
}

export async function saveLessonCheckpoint(
  session: AuthSession,
  input: SaveCheckpointInput,
): Promise<SaveCheckpointResult> {
  if (session.status !== 'authenticated') {
    return { ok: false, code: 'AUTH_REQUIRED' }
  }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { ok: false, code: 'DB_UNAVAILABLE' }

    const cp = input.checkpoint
    const { data: existing, error: readErr } = await supabase
      .from('lesson_checkpoints')
      .select('*')
      .eq('owner_id', session.userId)
      .eq('lesson_id', cp.lessonId)
      .maybeSingle()

    if (readErr) {
      return { ok: false, code: 'DB_UNAVAILABLE' }
    }

    const existingParsed = existing ? parseRow(existing as Record<string, unknown>) : null
    if (existingParsed && !input.forceOverwrite && cp.checkpointVersion < existingParsed.version) {
      return {
        ok: false,
        code: 'STALE_VERSION',
        serverCheckpoint: existingParsed,
      }
    }

    const nextVersion = existingParsed
      ? input.forceOverwrite
        ? Math.max(cp.checkpointVersion, existingParsed.version + 1)
        : Math.max(cp.checkpointVersion, existingParsed.version)
      : cp.checkpointVersion

    const completedSteps = cp.completedStepIds.length
    const totalSteps = Math.max(input.totalSteps, completedSteps, 1)
    const isCompleted = completedSteps >= totalSteps
    const nowIso = new Date().toISOString()
    const normalizedCp: AnyCheckpoint = { ...cp, checkpointVersion: nextVersion, updatedAt: nowIso }

    const { error: upsertErr } = await supabase.from('lesson_checkpoints').upsert(
      {
        owner_id: session.userId,
        lesson_id: cp.lessonId,
        course_id: cp.courseId,
        course_revision: cp.courseRevision,
        lesson_revision: cp.lessonRevision,
        version: nextVersion,
        active_step_id: cp.activeStepId,
        completed_steps: completedSteps,
        total_steps: totalSteps,
        is_completed: isCompleted,
        checkpoint_json: input.details
          ? { checkpoint: normalizedCp, details: input.details }
          : { checkpoint: normalizedCp },
        updated_at: nowIso,
      },
      { onConflict: 'owner_id,lesson_id' },
    )

    if (upsertErr) {
      return { ok: false, code: 'DB_UNAVAILABLE' }
    }

    const justCompleted = isCompleted && !existingParsed?.isCompleted
    void recordActivityEvent(session, {
      eventType: justCompleted ? 'lesson_completed' : 'lesson_checkpoint_saved',
      surface: 'lesson',
      refId: cp.lessonId,
      meta: { completedSteps, totalSteps, version: nextVersion },
    })

    return { ok: true, version: nextVersion, updatedAt: nowIso, isCompleted }
  } catch {
    return { ok: false, code: 'DB_UNAVAILABLE' }
  }
}
