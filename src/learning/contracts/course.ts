import { z } from 'zod'
import {
  BilingualTextSchema,
  LabelSchema,
  LocaleSchema,
  LongTextSchema,
  ShortIdSchema,
} from './common.ts'
import { ContentLanguageSchema } from './languages.ts'
import {
  EquationStepSchema,
  InteractiveFlowSchema,
} from '../skills/runtime-schema.ts'

export const CourseLessonRefSchema = z.strictObject({
  lessonId: ShortIdSchema,
  revision: z.number().int().positive(),
  title: BilingualTextSchema,
  estimatedMinutes: z.number().int().positive().max(60),
  prerequisites: z.array(ShortIdSchema),
})
export type CourseLessonRef = z.infer<typeof CourseLessonRefSchema>

export const CourseSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: ShortIdSchema,
  revision: z.number().int().positive(),
  status: z.enum(['draft', 'reviewed', 'published', 'retired']),
  topic: LabelSchema,
  level: z.enum(['beginner', 'intermediate', 'advanced']),
  languages: z.array(LocaleSchema).min(1),
  estimatedMinutes: z.number().int().positive().max(120),
  title: BilingualTextSchema,
  summary: BilingualTextSchema,
  objectives: z.array(BilingualTextSchema).min(1).max(6),
  lessons: z.array(CourseLessonRefSchema).min(1),
})
export type Course = z.infer<typeof CourseSchema>

export const CatalogueSchema = z.strictObject({
  schemaVersion: z.literal(1),
  courses: z.array(CourseSchema).min(1),
})
export type Catalogue = z.infer<typeof CatalogueSchema>

export const AffordabilitySummarySchema = z.strictObject({
  verified: z.boolean(),
  rateCardDate: z.string().trim().min(1).max(32),
  sampleSize: z.number().int().nonnegative(),
  costKind: z.literal('provider_marginal_estimate'),
  courseGenerationInr: z.number().nonnegative().nullable(),
  translationPerLanguageInr: z.number().nonnegative().nullable(),
  studyDayExampleInr: z.number().nonnegative().nullable(),
  freeFallbackCopy: BilingualTextSchema,
})
export type AffordabilitySummary = z.infer<typeof AffordabilitySummarySchema>

export const PlannedObjectiveSchema = z.strictObject({
  id: ShortIdSchema,
  title: LabelSchema,
  estimatedMinutes: z.number().int().positive().max(30),
  exerciseType: z.enum(['interactive_lab', 'prediction_mcq', 'draw_repair', 'concept_check']),
  skippable: z.boolean(),
  skipped: z.boolean(),
  expanded: z.boolean(),
})
export type PlannedObjective = z.infer<typeof PlannedObjectiveSchema>

export const CourseLanguageSchema = ContentLanguageSchema
export type CourseLanguage = z.infer<typeof CourseLanguageSchema>

export const OutlineContextSchema = z.strictObject({
  titles: z.array(LabelSchema).min(1).max(6),
  currentIndex: z.number().int().min(0).max(5),
  coveredSummaries: z.array(z.string().trim().min(1).max(260)).max(5).optional(),
})
export type OutlineContext = z.infer<typeof OutlineContextSchema>

export const PlanCourseRequestSchema = z.strictObject({
  goal: LongTextSchema,
  experience: LabelSchema,
  minutes: z.number().int().min(5).max(60),
  locale: LocaleSchema,
  courseLanguage: CourseLanguageSchema.optional(),
  idempotencyKey: ShortIdSchema,
})
export type PlanCourseRequest = z.infer<typeof PlanCourseRequestSchema>

export const PlanCourseResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    source: z.enum(['reviewed_match', 'fixture', 'generated']),
    matchedCourseId: ShortIdSchema.nullable(),
    outline: z.array(PlannedObjectiveSchema).min(3).max(5),
    totalMinutes: z.number().int().positive(),
    courseLanguage: CourseLanguageSchema.optional(),
    paidCalls: z.number().int().nonnegative(),
  }),
  z.strictObject({
    ok: z.literal(false),
    code: z.enum(['AUTH_REQUIRED', 'PAID_DISABLED', 'QUOTA_EXCEEDED', 'INVALID_PLAN', 'UNAVAILABLE']),
    fallbackCourseId: ShortIdSchema,
  }),
])
export type PlanCourseResponse = z.infer<typeof PlanCourseResponseSchema>

/**
 * Outlines live on the learner's device until accounts store them (#10), so the
 * request carries what the server needs to write a section, including renamed titles.
 */
export const ExpandSectionRequestSchema = z.strictObject({
  courseId: ShortIdSchema,
  objectiveId: ShortIdSchema,
  goal: LongTextSchema,
  experience: LabelSchema,
  objectiveTitle: LabelSchema,
  exerciseType: PlannedObjectiveSchema.shape.exerciseType,
  locale: LocaleSchema,
  courseLanguage: CourseLanguageSchema.optional(),
  outlineContext: OutlineContextSchema.optional(),
  idempotencyKey: ShortIdSchema,
})
export type ExpandSectionRequest = z.infer<typeof ExpandSectionRequestSchema>

/**
 * Expanded custom section rendered inline inside #9 Planner.
 * Reviewed load-balancing matches link directly to /lessons/lb-health;
 * custom topics render as concept-check cards with local MCQ grading and hints.
 */
export const ExpandedSectionSchema = z.strictObject({
  objectiveId: ShortIdSchema,
  locale: LocaleSchema,
  title: LabelSchema,
  instruction: LongTextSchema,
  activityId: z.enum(['network-failover', 'concept-check']),
  /** A registered interactive visual to explore before answering. The visual's own schema checks the input. */
  visual: z.strictObject({
    skillId: ShortIdSchema,
    input: z.record(ShortIdSchema, z.union([z.string().max(64), z.number()])),
  }).optional(),
  /** Optional dynamically generated connected flow diagram (rendered via RuntimeFlowDiagram + Open Sandbox bridge). */
  flow: InteractiveFlowSchema.optional(),
  /** Optional dynamically generated KaTeX equation derivation steps (rendered via EquationStepper). */
  equationSteps: z.array(EquationStepSchema).min(2).max(6).optional(),
  formatLabel: LabelSchema,
  predictionQuestion: LongTextSchema,
  options: z.array(z.strictObject({ id: ShortIdSchema, label: LabelSchema })).min(2).max(4),
  correctOptionId: ShortIdSchema,
  hints: z.array(LabelSchema).min(1).max(2),
  explanation: LongTextSchema,
}).refine(
  section =>
    new Set(section.options.map(o => o.id)).size === section.options.length &&
    section.options.some(o => o.id === section.correctOptionId),
  'ExpandedSection options must have unique IDs and include correctOptionId',
)
export type ExpandedSection = z.infer<typeof ExpandedSectionSchema>

export const ExpandSectionResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    source: z.enum(['reviewed', 'fixture', 'generated']),
    section: ExpandedSectionSchema,
    paidCalls: z.number().int().nonnegative(),
  }),
  z.strictObject({
    ok: z.literal(false),
    code: z.enum([
      'AUTH_REQUIRED',
      'PAID_DISABLED',
      'QUOTA_EXCEEDED',
      'ANSWER_LEAK_DETECTED',
      'TRANSLATION_INTEGRITY_FAILED',
      'UNAVAILABLE',
    ]),
    fallbackCourseId: ShortIdSchema,
  }),
])
export type ExpandSectionResponse = z.infer<typeof ExpandSectionResponseSchema>

export const SectionChatTurnSchema = z.strictObject({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(400),
})
export type SectionChatTurn = z.infer<typeof SectionChatTurnSchema>

export const SectionAskRequestSchema = z.strictObject({
  courseGoal: LongTextSchema,
  sectionTitle: LabelSchema,
  instruction: LongTextSchema,
  predictionQuestion: LongTextSchema,
  correctOptionLabel: LabelSchema.optional(),
  solved: z.boolean(),
  locale: LocaleSchema,
  courseLanguage: CourseLanguageSchema.optional(),
  question: z.string().trim().min(1).max(400),
  history: z.array(SectionChatTurnSchema).max(6).optional(),
  idempotencyKey: ShortIdSchema,
})
export type SectionAskRequest = z.infer<typeof SectionAskRequestSchema>

export const SectionAskResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    source: z.enum(['guided', 'live']),
    caption: z.string().trim().min(1).max(400),
    explanation: z.string().trim().min(1).max(650).nullable(),
    equationLatex: z.string().trim().max(240).nullable(),
    isHint: z.boolean(),
  }),
  z.strictObject({
    ok: z.literal(false),
    code: z.enum(['AUTH_REQUIRED', 'PAID_DISABLED', 'QUOTA_EXCEEDED', 'INVALID_MODEL_OUTPUT', 'UNAVAILABLE']),
  }),
])
export type SectionAskResponse = z.infer<typeof SectionAskResponseSchema>
