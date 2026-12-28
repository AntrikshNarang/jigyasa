// Owner-scoped AI mentor conversation persistence across Lesson Mentor, Sandbox Flow Mentor, and Section Tutor.

import type { AuthSession } from '../../learning/contracts/auth.ts'
import { createSupabaseServerClient } from '../auth/supabase.ts'
import {
  isMissingSchemaError,
  StoredMentorMessageSchema,
  type MentorSurface,
  type SaveMentorThreadInput,
  type StoredMentorMessage,
} from './helpers.ts'

export interface StoredMentorThread {
  id: string
  surface: MentorSurface
  refId: string
  title: string
  messageCount: number
  messages: StoredMentorMessage[]
  updatedAt: string
}

function parseThreadRow(row: Record<string, unknown>): StoredMentorThread {
  const rawList = Array.isArray(row.messages_json) ? row.messages_json : []
  const messages: StoredMentorMessage[] = []
  for (const item of rawList) {
    const parsed = StoredMentorMessageSchema.safeParse(item)
    if (parsed.success) messages.push(parsed.data)
  }
  return {
    id: String(row.id ?? ''),
    surface: row.surface as MentorSurface,
    refId: String(row.ref_id ?? ''),
    title: String(row.title ?? ''),
    messageCount: Number(row.message_count ?? messages.length),
    messages,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  }
}

export async function getMentorThread(
  session: AuthSession,
  surface: MentorSurface,
  refId: string,
): Promise<{ thread: StoredMentorThread | null; dbReady: boolean }> {
  if (session.status !== 'authenticated') return { thread: null, dbReady: false }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { thread: null, dbReady: false }
    const { data, error } = await supabase
      .from('mentor_threads')
      .select('*')
      .eq('owner_id', session.userId)
      .eq('surface', surface)
      .eq('ref_id', refId)
      .maybeSingle()

    if (error) {
      return { thread: null, dbReady: !isMissingSchemaError(error) }
    }
    if (!data) return { thread: null, dbReady: true }
    return { thread: parseThreadRow(data as Record<string, unknown>), dbReady: true }
  } catch {
    return { thread: null, dbReady: false }
  }
}

export async function saveMentorThread(
  session: AuthSession,
  input: SaveMentorThreadInput,
): Promise<{ ok: true; updatedAt: string } | { ok: false; code: 'AUTH_REQUIRED' | 'DB_UNAVAILABLE' }> {
  if (session.status !== 'authenticated') return { ok: false, code: 'AUTH_REQUIRED' }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { ok: false, code: 'DB_UNAVAILABLE' }
    const bounded = input.messages.slice(-30)
    const nowIso = new Date().toISOString()

    const { error } = await supabase.from('mentor_threads').upsert(
      {
        owner_id: session.userId,
        surface: input.surface,
        ref_id: input.refId.slice(0, 128),
        title: input.title.slice(0, 200),
        message_count: bounded.length,
        messages_json: bounded,
        updated_at: nowIso,
      },
      { onConflict: 'owner_id,surface,ref_id' },
    )
    if (error) return { ok: false, code: 'DB_UNAVAILABLE' }
    return { ok: true, updatedAt: nowIso }
  } catch {
    return { ok: false, code: 'DB_UNAVAILABLE' }
  }
}

export async function listRecentMentorThreads(
  session: AuthSession,
  limit = 10,
): Promise<{ threads: StoredMentorThread[]; dbReady: boolean }> {
  if (session.status !== 'authenticated') return { threads: [], dbReady: false }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { threads: [], dbReady: false }
    const { data, error } = await supabase
      .from('mentor_threads')
      .select('*')
      .eq('owner_id', session.userId)
      .order('updated_at', { ascending: false })
      .limit(Math.max(1, Math.min(30, limit)))
    if (error) return { threads: [], dbReady: !isMissingSchemaError(error) }
    return {
      threads: (data ?? []).map(r => parseThreadRow(r as Record<string, unknown>)),
      dbReady: true,
    }
  } catch {
    return { threads: [], dbReady: false }
  }
}
