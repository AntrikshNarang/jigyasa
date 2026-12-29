// Shared types, Zod schemas, IST day helpers, and graceful pre-migration error checks for Supabase DB repos.

import { z } from 'zod'
import { LocaleSchema, ShortIdSchema } from '../../learning/contracts/common.ts'
import {
  CourseLanguageSchema,
  ExpandedSectionSchema,
  PlannedObjectiveSchema,
} from '../../learning/contracts/course.ts'
import { AnyCheckpointSchema } from '../../learning/contracts/lesson.ts'
import { VoicePresetIdSchema } from '../../learning/contracts/speech.ts'

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const CourseVisibilitySchema = z.enum(['private', 'public', 'curated'])
export type CourseVisibility = z.infer<typeof CourseVisibilitySchema>

/** Users may only toggle between 'private' and 'public' — never self-promote to 'curated'. */
export const UserCourseVisibilitySchema = z.enum(['private', 'public'])
export type UserCourseVisibility = z.infer<typeof UserCourseVisibilitySchema>

export const EnrollmentProgressEntrySchema = z.strictObject({
  choice: ShortIdSchema.nullable(),
  firstAttempt: ShortIdSchema.nullable(),
  lastAttempt: ShortIdSchema.nullable(),
  hintsShown: z.number().int().min(0).max(2),
})

export const SaveCourseInputSchema = z.strictObject({
  courseId: z.string().regex(UUID_RE).optional(),
  topic: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1).max(200).optional(),
  goal: z.string().trim().min(1).max(600),
  locale: LocaleSchema,
  courseLanguage: CourseLanguageSchema.optional(),
  estimatedMinutes: z.number().int().min(1).max(180).optional(),
  visibility: UserCourseVisibilitySchema.optional(),
  outline: z.array(PlannedObjectiveSchema).min(1).max(6),
  sections: z.record(z.string(), ExpandedSectionSchema).default({}),
  progress: z.record(z.string(), EnrollmentProgressEntrySchema).default({}),
})
export type SaveCourseInput = z.infer<typeof SaveCourseInputSchema>

export const PatchCourseInputSchema = z.strictObject({
  visibility: UserCourseVisibilitySchema.optional(),
  title: z.string().trim().min(1).max(200).optional(),
  outline: z.array(PlannedObjectiveSchema).min(1).max(6).optional(),
  sections: z.record(z.string(), ExpandedSectionSchema).optional(),
  progress: z.record(z.string(), EnrollmentProgressEntrySchema).optional(),
  sectionsTotal: z.number().int().min(0).max(20).optional(),
})
export type PatchCourseInput = z.infer<typeof PatchCourseInputSchema>

export const SaveCheckpointInputSchema = z.strictObject({
  checkpoint: AnyCheckpointSchema,
  details: z
    .strictObject({
      views: z.record(z.string(), z.unknown()),
      summary: z.boolean(),
    })
    .optional(),
  totalSteps: z.number().int().min(1).max(20).default(3),
  forceOverwrite: z.boolean().default(false),
})
export type SaveCheckpointInput = z.infer<typeof SaveCheckpointInputSchema>

export const MentorSurfaceSchema = z.enum(['lesson', 'sandbox', 'section'])
export type MentorSurface = z.infer<typeof MentorSurfaceSchema>

export const StoredMentorMessageSchema = z.strictObject({
  id: z.string().trim().min(1).max(80),
  userQuestion: z.string().trim().max(500).optional(),
  caption: z.string().trim().min(1).max(600),
  explanation: z.string().trim().max(900).nullable().optional(),
  equationLatex: z.string().trim().max(300).nullable().optional(),
  source: z.enum(['guided', 'fixture', 'live']).default('live'),
  isHint: z.boolean().optional(),
  applied: z.boolean().optional(),
  createdAt: z.string().max(64).optional(),
})
export type StoredMentorMessage = z.infer<typeof StoredMentorMessageSchema>

export const SaveMentorThreadInputSchema = z.strictObject({
  surface: MentorSurfaceSchema,
  refId: z.string().trim().min(1).max(128),
  title: z.string().trim().max(200).default(''),
  messages: z.array(StoredMentorMessageSchema).max(30),
})
export type SaveMentorThreadInput = z.infer<typeof SaveMentorThreadInputSchema>

export const UpdateProfileInputSchema = z.strictObject({
  showOnLeaderboard: z.boolean().optional(),
  preferredLocale: LocaleSchema.optional(),
  preferredVoice: VoicePresetIdSchema.optional(),
})
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>

export type ActivityEventType =
  | 'course_created'
  | 'course_published'
  | 'course_started'
  | 'section_completed'
  | 'course_completed'
  | 'lesson_checkpoint_saved'
  | 'lesson_completed'
  | 'mentor_turn'
  | 'sandbox_flow_turn'
  | 'section_tutor_turn'

export interface DbErrorLike {
  code?: string | null
  message?: string | null
  details?: string | null
}

/** True when Supabase is reachable but migrations 202612290001+ have not been applied yet. */
export function isMissingSchemaError(error: DbErrorLike | null | undefined): boolean {
  if (!error) return false
  const code = error.code ?? ''
  const msg = (error.message ?? '').toLowerCase()
  return (
    code === '42P01' ||
    code === '42883' ||
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the function') ||
    msg.includes('does not exist')
  )
}

/** Today's YYYY-MM-DD date in Asia/Kolkata (IST, UTC+05:30). */
export function currentIstDateString(now: Date = new Date()): string {
  const istMs = now.getTime() + 330 * 60_000
  return new Date(istMs).toISOString().slice(0, 10)
}

/** Next midnight IST expressed as an ISO UTC timestamp (matches AllowanceSummary.resetsAt). */
export function nextMidnightIstIso(now: Date = new Date()): string {
  const istOffsetMs = 330 * 60_000
  const istNow = new Date(now.getTime() + istOffsetMs)
  const nextMidnightIstAsUtc = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + 1,
    0,
    0,
    0,
    0,
  )
  return new Date(nextMidnightIstAsUtc - istOffsetMs).toISOString()
}
