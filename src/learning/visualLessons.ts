// Handwritten lessons for topics with an interactive visual. They cost nothing and never call the model.
import { z } from 'zod'
import data from '../content/visual-lessons.json' with { type: 'json' }
import { LabelSchema, LongTextSchema, ShortIdSchema, type Locale } from './contracts/common.ts'
import { ExpandedSectionSchema, type ExpandedSection } from './contracts/course.ts'
import { unrelatedVisual } from './visuals.ts'
import { hasPhrase } from './planner.ts'

const TextSchema = z.strictObject({
  title: LabelSchema,
  instruction: LongTextSchema,
  question: LongTextSchema,
  options: z.array(LabelSchema).length(3),
  hints: z.array(LabelSchema).min(1).max(2),
  explanation: LongTextSchema,
})
const VisualLessonSchema = z.strictObject({
  visualId: ShortIdSchema,
  revision: z.number().int().positive(),
  /** Set to true only after a person has approved both languages. Production ignores the rest. */
  reviewed: z.boolean(),
  /** A section uses the lesson when its title has one of these phrases and none of the exceptions. */
  titles: z.array(z.string().min(3)).min(1),
  exceptTitles: z.array(z.string().min(3)),
  visualInput: ExpandedSectionSchema.shape.visual.unwrap().shape.input,
  correctOption: z.number().int().min(1).max(3),
  en: TextSchema,
  hi: TextSchema,
})
export type VisualLesson = z.infer<typeof VisualLessonSchema>

export const visualLessons: readonly VisualLesson[] =
  z.strictObject({ schemaVersion: z.literal(1), lessons: z.array(VisualLessonSchema) }).parse(data).lessons

export function lessonSection(lesson: VisualLesson, objectiveId: string, locale: Locale, title?: string): ExpandedSection {
  const text = lesson[locale]
  return {
    objectiveId, locale, title: title ?? text.title, instruction: text.instruction, activityId: 'concept-check',
    visual: { skillId: lesson.visualId, input: lesson.visualInput },
    formatLabel: locale === 'hi' ? 'पाठ, इंटरैक्टिव और एक सवाल' : 'Lesson, interactive and one question',
    predictionQuestion: text.question,
    options: text.options.map((label, index) => ({ id: `option-${index + 1}`, label })),
    correctOptionId: `option-${lesson.correctOption}`,
    hints: text.hints, explanation: text.explanation,
  }
}

/** Finds a lesson for a section title. A lesson already in the plan is not repeated. */
export function findVisualLesson(title: string, used: readonly ExpandedSection[], includeUnreviewed: boolean): VisualLesson | null {
  const has = (phrases: readonly string[]) => phrases.some(phrase => hasPhrase(title, phrase))
  const matches = visualLessons.filter(lesson => !unrelatedVisual(lesson.visualId, title) && (lesson.reviewed || includeUnreviewed) && has([...lesson.titles, lesson.en.title, lesson.hi.title]) && !has(lesson.exceptTitles) &&
    !used.some(section => section.instruction === lesson[section.locale].instruction))
  return matches.length === 1 ? matches[0] : null
}
