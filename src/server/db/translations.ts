// Shared server-cached linked course translations (`course_translations` + `course_section_translations`).
// Reads go through RLS-scoped client (respecting parent course visibility); writes go strictly
// through the server-only `service_role` client with ON CONFLICT idempotency.

import type { CourseLanguage } from '../../learning/contracts/course.ts'
import { createSupabaseServerClient } from '../auth/supabase.ts'
import { getSupabaseServiceClient } from '../policy/supabase-budget.ts'
import {
  OutlineTranslationOverlaySchema,
  SectionTranslationOverlaySchema,
  type OutlineTranslationOverlay,
  type SectionTranslationOverlay,
} from '../sarvam/translate-course.ts'
import { UUID_RE } from './helpers.ts'

async function resolveCanonicalCourseUuid(courseIdOrSlug: string): Promise<string | null> {
  if (UUID_RE.test(courseIdOrSlug)) return courseIdOrSlug
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return null
    const { data } = await supabase
      .from('courses')
      .select('id')
      .eq('slug', courseIdOrSlug)
      .maybeSingle()
    return typeof data?.id === 'string' && UUID_RE.test(data.id) ? data.id : null
  } catch {
    return null
  }
}

export async function getCachedOutlineTranslation(
  courseIdOrSlug: string,
  targetLanguage: CourseLanguage,
): Promise<{ courseUuid: string; overlay: OutlineTranslationOverlay } | null> {
  try {
    const courseUuid = await resolveCanonicalCourseUuid(courseIdOrSlug)
    if (!courseUuid) return null
    const supabase = await createSupabaseServerClient()
    if (!supabase) return null
    const { data, error } = await supabase
      .from('course_translations')
      .select('title, goal, outline_json')
      .eq('course_id', courseUuid)
      .eq('target_language', targetLanguage)
      .maybeSingle()
    if (error || !data) return null
    const parsed = OutlineTranslationOverlaySchema.safeParse({
      title: data.title,
      goal: data.goal,
      outline: data.outline_json,
    })
    return parsed.success ? { courseUuid, overlay: parsed.data } : null
  } catch {
    return null
  }
}

export async function saveOutlineTranslation(input: {
  courseIdOrSlug: string
  targetLanguage: CourseLanguage
  overlay: OutlineTranslationOverlay
  createdByUserId?: string
}): Promise<boolean> {
  try {
    const admin = getSupabaseServiceClient()
    if (!admin) return false
    const courseUuid = await resolveCanonicalCourseUuid(input.courseIdOrSlug)
    if (!courseUuid) return false
    const { error } = await admin.from('course_translations').upsert(
      {
        course_id: courseUuid,
        target_language: input.targetLanguage,
        title: input.overlay.title,
        goal: input.overlay.goal,
        outline_json: input.overlay.outline,
        provider_model: 'sarvam-105b',
        created_by:
          input.createdByUserId && UUID_RE.test(input.createdByUserId)
            ? input.createdByUserId
            : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'course_id,target_language', ignoreDuplicates: true },
    )
    return !error
  } catch {
    return false
  }
}

export async function getCachedSectionTranslation(
  courseIdOrSlug: string,
  sectionId: string,
  targetLanguage: CourseLanguage,
): Promise<{ courseUuid: string; overlay: SectionTranslationOverlay } | null> {
  try {
    const courseUuid = await resolveCanonicalCourseUuid(courseIdOrSlug)
    if (!courseUuid) return null
    const supabase = await createSupabaseServerClient()
    if (!supabase) return null
    const { data, error } = await supabase
      .from('course_section_translations')
      .select('overlay_json')
      .eq('course_id', courseUuid)
      .eq('section_id', sectionId)
      .eq('target_language', targetLanguage)
      .maybeSingle()
    if (error || !data) return null
    const parsed = SectionTranslationOverlaySchema.safeParse(data.overlay_json)
    return parsed.success ? { courseUuid, overlay: parsed.data } : null
  } catch {
    return null
  }
}

export async function saveSectionTranslation(input: {
  courseIdOrSlug: string
  sectionId: string
  targetLanguage: CourseLanguage
  overlay: SectionTranslationOverlay
  createdByUserId?: string
}): Promise<boolean> {
  try {
    const admin = getSupabaseServiceClient()
    if (!admin) return false
    const courseUuid = await resolveCanonicalCourseUuid(input.courseIdOrSlug)
    if (!courseUuid) return false
    const { error } = await admin.from('course_section_translations').upsert(
      {
        course_id: courseUuid,
        section_id: input.sectionId,
        target_language: input.targetLanguage,
        overlay_json: input.overlay,
        provider_model: 'sarvam-105b',
        created_by:
          input.createdByUserId && UUID_RE.test(input.createdByUserId)
            ? input.createdByUserId
            : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'course_id,section_id,target_language', ignoreDuplicates: true },
    )
    return !error
  } catch {
    return false
  }
}
