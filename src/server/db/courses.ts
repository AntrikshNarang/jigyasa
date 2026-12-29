// Normalized courses & per-learner course_enrollments repository.
// Keeps course definitions (`private` | `public` | `curated`) separate from per-user
// progress (`course_enrollments`) so publishing a course NEVER exposes author quiz answers.

import curatedRaw from '../../content/curated-courses.json'
import type { AuthSession } from '../../learning/contracts/auth.ts'
import type { Locale } from '../../learning/contracts/common.ts'
import type {
  CourseLanguage,
  ExpandedSection,
  PlannedObjective,
} from '../../learning/contracts/course.ts'
import { isContentLanguage } from '../../learning/contracts/languages.ts'
import { createSupabaseServerClient } from '../auth/supabase.ts'
import { recordActivityEvent } from './activity.ts'
import {
  isMissingSchemaError,
  UUID_RE,
  type CourseVisibility,
  type PatchCourseInput,
  type SaveCourseInput,
  type UserCourseVisibility,
} from './helpers.ts'

export interface CourseEnrollmentProgress {
  choice: string | null
  firstAttempt: string | null
  lastAttempt: string | null
  hintsShown: number
}

export interface StoredCourseSummary {
  id: string
  slug: string | null
  ownerId: string | null
  visibility: CourseVisibility
  topic: string
  title: string
  goal: string
  locale: Locale
  courseLanguage: CourseLanguage
  estimatedMinutes: number
  sectionsTotal: number
  reviewed: boolean
  publishedAt: string | null
  updatedAt: string
  enrolledCount?: number
  completedCount?: number
  availableLanguages?: CourseLanguage[]
}

export interface StoredCourseDetail extends StoredCourseSummary {
  outline: PlannedObjective[]
  sections: Record<string, ExpandedSection>
}

export interface StoredEnrollmentWithCourse {
  enrollmentId: string
  courseId: string
  status: 'in_progress' | 'completed'
  sectionsCompleted: number
  sectionsTotal: number
  progress: Record<string, CourseEnrollmentProgress>
  lastOpenedAt: string
  completedAt: string | null
  course: StoredCourseSummary
}

function countCompletedSections(
  outline: readonly PlannedObjective[],
  sections: Record<string, ExpandedSection>,
  progress: Record<string, CourseEnrollmentProgress>,
): { completed: number; total: number } {
  const active = outline.filter(o => !o.skipped)
  let completed = 0
  for (const item of active) {
    const p = progress[item.id]
    const sec = sections[item.id]
    if (p?.lastAttempt && sec && p.lastAttempt === sec.correctOptionId) {
      completed += 1
    }
  }
  return { completed, total: active.length }
}

function mapCourseSummary(row: Record<string, unknown>): StoredCourseSummary {
  const outline = Array.isArray(row.outline_json) ? (row.outline_json as PlannedObjective[]) : []
  return {
    id: String(row.id ?? ''),
    slug: typeof row.slug === 'string' ? row.slug : null,
    ownerId: typeof row.owner_id === 'string' ? row.owner_id : null,
    visibility: (row.visibility as CourseVisibility) ?? 'private',
    topic: String(row.topic ?? 'General'),
    title: String(row.title ?? row.goal ?? 'Learning Plan'),
    goal: String(row.goal ?? ''),
    locale: row.locale === 'hi' ? 'hi' : 'en',
    courseLanguage: isContentLanguage(row.course_language)
      ? row.course_language
      : row.locale === 'hi'
        ? 'hi'
        : 'en',
    estimatedMinutes: Number(row.estimated_minutes ?? 12),
    sectionsTotal: outline.filter(o => !o?.skipped).length || outline.length,
    reviewed: Boolean(row.reviewed),
    publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  }
}

function mapCourseDetail(row: Record<string, unknown>): StoredCourseDetail {
  const summary = mapCourseSummary(row)
  const outline = Array.isArray(row.outline_json) ? (row.outline_json as PlannedObjective[]) : []
  const sections =
    row.sections_json && typeof row.sections_json === 'object'
      ? (row.sections_json as Record<string, ExpandedSection>)
      : {}
  return { ...summary, outline, sections }
}

/** Fallback curated default courses from bundled JSON if Postgres migrations aren't applied yet. */
export function getBundledCuratedCourses(): StoredCourseDetail[] {
  const raw = curatedRaw as {
    courses?: Array<{
      id: string
      topic: string
      goal: string
      locale: Locale
      courseLanguage?: CourseLanguage
      reviewed?: boolean
      generatedAt?: string
      outline: PlannedObjective[]
      sections: Record<string, ExpandedSection>
    }>
  }
  return (raw.courses ?? []).map(c => {
    const minutes = c.outline.reduce((sum, s) => sum + (s.estimatedMinutes || 3), 0)
    return {
      id: c.id,
      slug: c.id,
      ownerId: null,
      visibility: 'curated',
      topic: c.topic,
      title: `${c.topic}: ${c.goal}`.slice(0, 180),
      goal: c.goal,
      locale: c.locale,
      courseLanguage: isContentLanguage(c.courseLanguage) ? c.courseLanguage : c.locale,
      estimatedMinutes: minutes,
      sectionsTotal: c.outline.length,
      reviewed: Boolean(c.reviewed),
      publishedAt: c.generatedAt ?? null,
      updatedAt: c.generatedAt ?? new Date().toISOString(),
      outline: c.outline,
      sections: c.sections,
    }
  })
}

export async function listPublicCourses(
  limit = 24,
): Promise<{ courses: StoredCourseSummary[]; dbReady: boolean }> {
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) {
      return { courses: getBundledCuratedCourses(), dbReady: false }
    }
    const { data, error } = await supabase
      .from('courses')
      .select(
        'id, slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, reviewed, published_at, updated_at',
      )
      .in('visibility', ['curated', 'public'])
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(Math.max(1, Math.min(50, limit)))

    if (error) {
      if (isMissingSchemaError(error)) {
        return { courses: getBundledCuratedCourses(), dbReady: false }
      }
      return { courses: getBundledCuratedCourses(), dbReady: false }
    }

    const mapped = (data ?? []).map(r => mapCourseSummary(r as Record<string, unknown>))
    const ids = mapped.map(c => c.id).filter(id => UUID_RE.test(id))
    if (ids.length > 0) {
      try {
        const [statsRes, langsRes] = await Promise.all([
          supabase.rpc('get_course_stats', { p_course_ids: ids }),
          supabase.rpc('get_course_available_languages', { p_course_ids: ids }),
        ])
        if (Array.isArray(statsRes.data)) {
          const statsMap = new Map<string, { enrolled: number; completed: number }>()
          for (const row of statsRes.data as Array<Record<string, unknown>>) {
            statsMap.set(String(row.course_id ?? ''), {
              enrolled: Number(row.enrolled_count ?? 0),
              completed: Number(row.completed_count ?? 0),
            })
          }
          for (const course of mapped) {
            const st = statsMap.get(course.id)
            if (st) {
              course.enrolledCount = st.enrolled
              course.completedCount = st.completed
            }
          }
        }
        if (Array.isArray(langsRes.data)) {
          const langsMap = new Map<string, CourseLanguage[]>()
          for (const row of langsRes.data as Array<Record<string, unknown>>) {
            const rawLangs = Array.isArray(row.languages) ? row.languages : []
            const validLangs = rawLangs.filter(isContentLanguage)
            if (validLangs.length > 0) {
              langsMap.set(String(row.course_id ?? ''), validLangs)
            }
          }
          for (const course of mapped) {
            const langs = langsMap.get(course.id)
            if (langs) {
              course.availableLanguages = langs.filter(l => l !== course.courseLanguage)
            }
          }
        }
      } catch {
        // Optional aggregate stats / translation badges — never block catalog reads.
      }
    }
    // Keep curated courses surfaced cleanly alongside community courses
    mapped.sort((a, b) => {
      if (a.visibility === 'curated' && b.visibility !== 'curated') return -1
      if (b.visibility === 'curated' && a.visibility !== 'curated') return 1
      return (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt)
    })
    return {
      courses: mapped.length > 0 ? mapped : getBundledCuratedCourses(),
      dbReady: true,
    }
  } catch {
    return { courses: getBundledCuratedCourses(), dbReady: false }
  }
}

export async function listUserCoursesAndEnrollments(session: AuthSession): Promise<{
  enrollments: StoredEnrollmentWithCourse[]
  createdCourses: StoredCourseSummary[]
  dbReady: boolean
}> {
  if (session.status !== 'authenticated') {
    return { enrollments: [], createdCourses: [], dbReady: false }
  }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { enrollments: [], createdCourses: [], dbReady: false }

    const [{ data: ownedRows, error: ownedErr }, { data: enrollRows, error: enrollErr }] =
      await Promise.all([
        supabase
          .from('courses')
          .select(
            'id, slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, reviewed, published_at, updated_at',
          )
          .eq('owner_id', session.userId)
          .order('updated_at', { ascending: false })
          .limit(30),
        supabase
          .from('course_enrollments')
          .select(
            'id, course_id, status, sections_completed, sections_total, progress_json, last_opened_at, completed_at, courses(id, slug, owner_id, visibility, topic, title, goal, locale, course_language, estimated_minutes, outline_json, reviewed, published_at, updated_at)',
          )
          .eq('owner_id', session.userId)
          .order('last_opened_at', { ascending: false })
          .limit(30),
      ])

    if (ownedErr || enrollErr) {
      return { enrollments: [], createdCourses: [], dbReady: false }
    }

    const createdCourses = (ownedRows ?? []).map(r => mapCourseSummary(r as Record<string, unknown>))
    const enrollments: StoredEnrollmentWithCourse[] = []
    for (const row of (enrollRows ?? []) as Array<Record<string, unknown>>) {
      const courseRow = Array.isArray(row.courses) ? row.courses[0] : row.courses
      if (!courseRow || typeof courseRow !== 'object') continue
      enrollments.push({
        enrollmentId: String(row.id),
        courseId: String(row.course_id),
        status: row.status === 'completed' ? 'completed' : 'in_progress',
        sectionsCompleted: Number(row.sections_completed ?? 0),
        sectionsTotal: Number(row.sections_total ?? 0),
        progress:
          row.progress_json && typeof row.progress_json === 'object'
            ? (row.progress_json as Record<string, CourseEnrollmentProgress>)
            : {},
        lastOpenedAt: String(row.last_opened_at ?? new Date().toISOString()),
        completedAt: typeof row.completed_at === 'string' ? row.completed_at : null,
        course: mapCourseSummary(courseRow as Record<string, unknown>),
      })
    }

    return { enrollments, createdCourses, dbReady: true }
  } catch {
    return { enrollments: [], createdCourses: [], dbReady: false }
  }
}

export async function getCourseWithEnrollment(
  courseIdOrSlug: string,
  session: AuthSession,
): Promise<{
  course: StoredCourseDetail | null
  enrollment: {
    status: 'in_progress' | 'completed'
    sectionsCompleted: number
    sectionsTotal: number
    progress: Record<string, CourseEnrollmentProgress>
  } | null
  isOwner: boolean
  dbReady: boolean
}> {
  const isUuid = UUID_RE.test(courseIdOrSlug)
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) {
      const bundled = getBundledCuratedCourses().find(
        c => c.id === courseIdOrSlug || c.slug === courseIdOrSlug,
      )
      return { course: bundled ?? null, enrollment: null, isOwner: false, dbReady: false }
    }

    const query = supabase.from('courses').select('*')
    const { data, error } = isUuid
      ? await query.eq('id', courseIdOrSlug).maybeSingle()
      : await query.eq('slug', courseIdOrSlug).maybeSingle()

    if (error || !data) {
      const bundled = getBundledCuratedCourses().find(
        c => c.id === courseIdOrSlug || c.slug === courseIdOrSlug,
      )
      return {
        course: bundled ?? null,
        enrollment: null,
        isOwner: false,
        dbReady: !isMissingSchemaError(error),
      }
    }

    const course = mapCourseDetail(data as Record<string, unknown>)
    const isOwner = session.status === 'authenticated' && course.ownerId === session.userId

    let enrollment: {
      status: 'in_progress' | 'completed'
      sectionsCompleted: number
      sectionsTotal: number
      progress: Record<string, CourseEnrollmentProgress>
    } | null = null

    if (session.status === 'authenticated') {
      const { data: enrollRow } = await supabase
        .from('course_enrollments')
        .select('status, sections_completed, sections_total, progress_json')
        .eq('owner_id', session.userId)
        .eq('course_id', course.id)
        .maybeSingle()
      if (enrollRow) {
        enrollment = {
          status: enrollRow.status === 'completed' ? 'completed' : 'in_progress',
          sectionsCompleted: Number(enrollRow.sections_completed ?? 0),
          sectionsTotal: Number(enrollRow.sections_total ?? course.sectionsTotal),
          progress:
            enrollRow.progress_json && typeof enrollRow.progress_json === 'object'
              ? (enrollRow.progress_json as Record<string, CourseEnrollmentProgress>)
              : {},
        }
      }
    }

    return { course, enrollment, isOwner, dbReady: true }
  } catch {
    const bundled = getBundledCuratedCourses().find(
      c => c.id === courseIdOrSlug || c.slug === courseIdOrSlug,
    )
    return { course: bundled ?? null, enrollment: null, isOwner: false, dbReady: false }
  }
}

export async function createOrSaveUserCourse(
  session: AuthSession,
  input: SaveCourseInput,
): Promise<
  | { ok: true; course: StoredCourseDetail; enrollmentStatus: 'in_progress' | 'completed' }
  | { ok: false; code: 'AUTH_REQUIRED' | 'COURSE_INCOMPLETE' | 'DB_UNAVAILABLE' }
> {
  if (session.status !== 'authenticated') return { ok: false, code: 'AUTH_REQUIRED' }
  const active = input.outline.filter(o => !o.skipped)
  if (input.visibility === 'public' && (!active.length || active.some(o => !input.sections[o.id]))) {
    return { ok: false, code: 'COURSE_INCOMPLETE' }
  }
  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { ok: false, code: 'DB_UNAVAILABLE' }

    const nowIso = new Date().toISOString()
    const visibility: UserCourseVisibility = input.visibility ?? 'private'
    const estimatedMinutes =
      input.estimatedMinutes ??
      Math.max(1, input.outline.reduce((sum, s) => sum + (s.estimatedMinutes || 3), 0))
    const title = (input.title?.trim() || input.goal.trim()).slice(0, 200)
    const topic = (input.topic?.trim() || 'Custom Course').slice(0, 120)

    const record = {
      ...(input.courseId ? { id: input.courseId } : {}),
      owner_id: session.userId,
      visibility,
      topic,
      title,
      goal: input.goal.slice(0, 600),
      locale: input.locale,
      course_language: input.courseLanguage ?? input.locale,
      estimated_minutes: Math.min(180, estimatedMinutes),
      outline_json: input.outline,
      sections_json: input.sections,
      reviewed: false,
      published_at: visibility === 'public' ? nowIso : null,
      updated_at: nowIso,
    }

    const { data, error } = await supabase
      .from('courses')
      .upsert(record, { onConflict: 'id' })
      .select('*')
      .single()

    if (error || !data) {
      return { ok: false, code: 'DB_UNAVAILABLE' }
    }

    const course = mapCourseDetail(data as Record<string, unknown>)
    const { completed, total } = countCompletedSections(
      course.outline,
      course.sections,
      input.progress,
    )
    const status = total > 0 && completed >= total ? 'completed' : 'in_progress'

    await supabase.from('course_enrollments').upsert(
      {
        owner_id: session.userId,
        course_id: course.id,
        status,
        sections_completed: completed,
        sections_total: total,
        progress_json: input.progress,
        last_opened_at: nowIso,
        completed_at: status === 'completed' ? nowIso : null,
        updated_at: nowIso,
      },
      { onConflict: 'owner_id,course_id' },
    )

    void recordActivityEvent(session, {
      eventType: input.courseId ? 'course_started' : 'course_created',
      surface: 'planner',
      refId: course.id,
      meta: { visibility, sectionsTotal: total, locale: course.locale },
    })

    return { ok: true, course, enrollmentStatus: status }
  } catch {
    return { ok: false, code: 'DB_UNAVAILABLE' }
  }
}

export async function patchCourseOrEnrollment(
  session: AuthSession,
  courseId: string,
  patch: PatchCourseInput,
): Promise<
  | {
      ok: true
      courseId: string
      visibility: CourseVisibility
      enrollmentStatus: 'in_progress' | 'completed'
      sectionsCompleted: number
      sectionsTotal: number
    }
  | {
      ok: false
      code:
        | 'AUTH_REQUIRED'
        | 'NOT_FOUND'
        | 'FORBIDDEN_OWNER'
        | 'COURSE_INCOMPLETE'
        | 'COURSE_IMMUTABLE'
        | 'DB_UNAVAILABLE'
      expandedCount?: number
      requiredCount?: number
    }
> {
  if (session.status !== 'authenticated') return { ok: false, code: 'AUTH_REQUIRED' }
  if (!UUID_RE.test(courseId)) return { ok: false, code: 'NOT_FOUND' }

  try {
    const supabase = await createSupabaseServerClient()
    if (!supabase) return { ok: false, code: 'DB_UNAVAILABLE' }

    const { data: existing, error: readErr } = await supabase
      .from('courses')
      .select('*')
      .eq('id', courseId)
      .maybeSingle()

    if (readErr) return { ok: false, code: 'DB_UNAVAILABLE' }
    if (!existing) return { ok: false, code: 'NOT_FOUND' }

    const course = mapCourseDetail(existing as Record<string, unknown>)
    const isOwner = course.ownerId === session.userId
    const wantsCourseMutation =
      patch.visibility !== undefined ||
      patch.title !== undefined ||
      patch.outline !== undefined ||
      patch.sections !== undefined

    if (wantsCourseMutation && !isOwner) {
      return { ok: false, code: 'FORBIDDEN_OWNER' }
    }

    // Published courses are permanently immutable (cannot revert to private or alter content)
    const isAlreadyPublished = course.visibility === 'public' || course.publishedAt !== null
    if (wantsCourseMutation && isAlreadyPublished) {
      return { ok: false, code: 'COURSE_IMMUTABLE' }
    }

    const nowIso = new Date().toISOString()
    let nextVisibility: CourseVisibility = course.visibility
    let nextOutline = course.outline
    let nextSections = course.sections

    if (wantsCourseMutation && isOwner) {
      const candidateOutline = (patch.outline ?? course.outline).map(o => ({
        ...o,
        expanded: false,
      }))
      const candidateSections = patch.sections ?? course.sections

      // Pre-publish completeness gate: every active section must be generated before publishing!
      if (patch.visibility === 'public') {
        const activeItems = candidateOutline.filter(o => !o.skipped)
        const expandedCount = activeItems.filter(o => Boolean(candidateSections[o.id])).length
        if (activeItems.length === 0 || expandedCount < activeItems.length) {
          return {
            ok: false,
            code: 'COURSE_INCOMPLETE',
            expandedCount,
            requiredCount: activeItems.length,
          }
        }
      }

      const updatePayload: Record<string, unknown> = { updated_at: nowIso }
      if (patch.visibility !== undefined) {
        nextVisibility = patch.visibility
        updatePayload.visibility = patch.visibility
        updatePayload.published_at = patch.visibility === 'public' ? nowIso : null
      }
      if (patch.title !== undefined) updatePayload.title = patch.title
      if (patch.outline !== undefined) {
        nextOutline = candidateOutline
        updatePayload.outline_json = candidateOutline
        updatePayload.estimated_minutes = Math.min(
          180,
          Math.max(1, candidateOutline.reduce((sum, s) => sum + (s.estimatedMinutes || 3), 0)),
        )
      }
      if (patch.sections !== undefined) {
        nextSections = candidateSections
        updatePayload.sections_json = candidateSections
      }

      const { error: updErr } = await supabase
        .from('courses')
        .update(updatePayload)
        .eq('id', courseId)
        .eq('owner_id', session.userId)
      if (updErr) return { ok: false, code: 'DB_UNAVAILABLE' }

      if (patch.visibility === 'public' && course.visibility !== 'public') {
        void recordActivityEvent(session, {
          eventType: 'course_published',
          surface: 'planner',
          refId: courseId,
          meta: { locale: course.locale },
        })
      }
    }

    // Update or create the learner's own private enrollment progress
    let enrollmentStatus: 'in_progress' | 'completed' = 'in_progress'
    let sectionsCompleted = 0
    let sectionsTotal = nextOutline.filter(o => !o.skipped).length

    if (patch.progress !== undefined) {
      const counts = countCompletedSections(nextOutline, nextSections, patch.progress)
      sectionsCompleted = counts.completed
      sectionsTotal = counts.total
      enrollmentStatus =
        sectionsTotal > 0 && sectionsCompleted >= sectionsTotal ? 'completed' : 'in_progress'

      const { data: prevEnroll } = await supabase
        .from('course_enrollments')
        .select('status, sections_completed')
        .eq('owner_id', session.userId)
        .eq('course_id', courseId)
        .maybeSingle()

      await supabase.from('course_enrollments').upsert(
        {
          owner_id: session.userId,
          course_id: courseId,
          status: enrollmentStatus,
          sections_completed: sectionsCompleted,
          sections_total: sectionsTotal,
          progress_json: patch.progress,
          last_opened_at: nowIso,
          completed_at: enrollmentStatus === 'completed' ? nowIso : null,
          updated_at: nowIso,
        },
        { onConflict: 'owner_id,course_id' },
      )

      if (enrollmentStatus === 'completed' && prevEnroll?.status !== 'completed') {
        void recordActivityEvent(session, {
          eventType: 'course_completed',
          surface: 'planner',
          refId: courseId,
          meta: { sectionsCompleted, sectionsTotal },
        })
      } else if (sectionsCompleted > Number(prevEnroll?.sections_completed ?? 0)) {
        void recordActivityEvent(session, {
          eventType: 'section_completed',
          surface: 'planner',
          refId: courseId,
          meta: { sectionsCompleted, sectionsTotal },
        })
      }
    }

    return {
      ok: true,
      courseId,
      visibility: nextVisibility,
      enrollmentStatus,
      sectionsCompleted,
      sectionsTotal,
    }
  } catch {
    return { ok: false, code: 'DB_UNAVAILABLE' }
  }
}
