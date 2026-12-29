// Everything the planner keeps on this device. Reads never throw and ignore anything malformed.
import { z } from 'zod'
import { LabelSchema, LocaleSchema, LongTextSchema, ShortIdSchema, type Locale } from '../../learning/contracts/common'
import {
  CourseLanguageSchema,
  ExpandedSectionSchema,
  PlannedObjectiveSchema,
  type CourseLanguage,
} from '../../learning/contracts/course'
import {
  getContentLanguage,
  isContentLanguage,
  toUiLocale,
} from '../../learning/contracts/languages'

export const PLANNER_ROUTE = '/courses/plan'
export const STUDY_TIMES = [10, 20, 30, 45, 60] as const
export const MAX_GOAL = 600

const GOAL_KEY = 'jigyasa.goal.v1'
const PLAN_KEY = 'jigyasa.plan.v1'
const GUEST_COURSE_PROGRESS_PREFIX = 'jigyasa.course-progress.v1.'

export interface LearningGoal {
  goal: string
  experience: string
  minutes: number
  locale: Locale
  courseLanguage?: CourseLanguage
}
export const emptyGoal: LearningGoal = { goal: '', experience: '', minutes: 20, locale: 'en' }

const StoredGoalSchema = z.object({
  topic: z.string(),
  language: z.string().min(1).max(40),
  time: z.enum(['10', '20', '30', '45', '60']),
  experience: z.string().max(256).optional(),
})

export const ProgressSchema = z.strictObject({
  choice: ShortIdSchema.nullable(),
  /** The first submitted answer never changes, even after a retry. */
  firstAttempt: ShortIdSchema.nullable(),
  lastAttempt: ShortIdSchema.nullable(),
  hintsShown: z.number().int().min(0).max(2),
})
export type Progress = z.infer<typeof ProgressSchema>
export const noProgress: Progress = { choice: null, firstAttempt: null, lastAttempt: null, hintsShown: 0 }

export const PlanSchema = z.strictObject({
  version: z.literal(1),
  id: ShortIdSchema,
  source: z.enum(['generated', 'curated', 'fixture', 'sample']),
  goal: LongTextSchema,
  experience: LabelSchema,
  minutes: z.number().int().min(5).max(60),
  locale: LocaleSchema,
  courseLanguage: CourseLanguageSchema.optional(),
  outline: z.array(PlannedObjectiveSchema).min(3).max(5),
  sections: z.record(z.string(), ExpandedSectionSchema),
  progress: z.record(z.string(), ProgressSchema),
})
export type Plan = z.infer<typeof PlanSchema>

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function readGoal(): LearningGoal | null {
  const stored = StoredGoalSchema.safeParse(read(GOAL_KEY))
  if (!stored.success) return null
  const { topic, language, time, experience } = stored.data
  if (language === 'Hinglish') {
    return { goal: topic, experience: experience ?? '', minutes: Number(time), locale: 'en', courseLanguage: 'hinglish' }
  }
  if (language === 'Hindi') {
    return { goal: topic, experience: experience ?? '', minutes: Number(time), locale: 'hi', courseLanguage: 'hi' }
  }
  if (language === 'English') {
    return { goal: topic, experience: experience ?? '', minutes: Number(time), locale: 'en', courseLanguage: 'en' }
  }
  if (isContentLanguage(language)) {
    return {
      goal: topic,
      experience: experience ?? '',
      minutes: Number(time),
      locale: toUiLocale(language),
      courseLanguage: language,
    }
  }
  return { goal: topic, experience: experience ?? '', minutes: Number(time), locale: 'en', courseLanguage: 'en' }
}

export const writeGoal = ({ goal, experience, minutes, locale, courseLanguage }: LearningGoal) => {
  const lang = courseLanguage ?? locale
  const serializedLang =
    lang === 'hinglish' ? 'Hinglish' : lang === 'hi' ? 'Hindi' : lang === 'en' ? 'English' : getContentLanguage(lang).code
  return write(GOAL_KEY, {
    topic: goal,
    language: serializedLang,
    time: String(minutes),
    experience,
  })
}

const planKey = (ownerId: string | null) => ownerId ? `${PLAN_KEY}.u.${ownerId}` : PLAN_KEY

/** Reads this learner's plan. A plan made as a guest moves to the first learner who signs in. */
export function readPlan(ownerId: string | null = null): Plan | null {
  const parse = (key: string) => PlanSchema.safeParse(read(key)).data ?? null
  if (!ownerId) return parse(PLAN_KEY)
  const guest = parse(PLAN_KEY)
  const own = parse(planKey(ownerId))
  if (guest && (own || write(planKey(ownerId), guest))) {
    try { localStorage.removeItem(PLAN_KEY) } catch { /* Storage is unavailable. */ }
  }
  return own ?? guest
}
export const writePlan = (plan: Plan, ownerId: string | null = null) => write(planKey(ownerId), plan)

const GuestCourseProgressMapSchema = z.record(z.string(), ProgressSchema)

/** Reads a guest's per-course progress for an opened curated/community course without touching their own plan slot. */
export function readGuestCourseProgress(courseId: string): Record<string, Progress> {
  const safeId = courseId.trim().slice(0, 80)
  if (!safeId) return {}
  const parsed = GuestCourseProgressMapSchema.safeParse(read(`${GUEST_COURSE_PROGRESS_PREFIX}${safeId}`))
  return parsed.success ? parsed.data : {}
}

/** Saves a guest's per-course progress for an opened curated/community course so refresh keeps their answers. */
export function writeGuestCourseProgress(
  courseId: string,
  progress: Record<string, Progress>,
): boolean {
  const safeId = courseId.trim().slice(0, 80)
  if (!safeId) return false
  return write(`${GUEST_COURSE_PROGRESS_PREFIX}${safeId}`, progress)
}

/** Unique per learner action. Works on plain HTTP, where crypto.randomUUID is missing. */
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
