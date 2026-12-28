// Serves the course JSON through the real planner routes during development. No provider calls, including for unknown subjects.
import data from '../../content/sample-plan.json' with { type: 'json' }
import { ExpandedSectionSchema, PlannedObjectiveSchema } from '../../learning/contracts/course.ts'
import { topicOutline, topicSection } from '../../learning/plannerSamples.ts'
import { hasPhrase, sectionBudget, totalMinutes } from '../../learning/planner.ts'
import { FALLBACK_COURSE_ID, type PlannerService } from './service.ts'

const finance = (goal: string) => ['personal finance', 'compound interest', 'savings', 'पर्सनल फाइनेंस', 'बचत', 'चक्रवृद्धि ब्याज'].some(term => hasPhrase(goal, term))
export function createFixturePlanner(): PlannerService {
  return {
    async plan({ goal, experience, minutes, locale }) {
      const sample = topicOutline(goal, experience, minutes, locale)
      if (sample) return { ok: true, source: 'fixture', matchedCourseId: null, outline: sample, totalMinutes: totalMinutes(sample), paidCalls: 0 }
      if (!finance(goal)) return { ok: false, code: 'UNAVAILABLE', fallbackCourseId: FALLBACK_COURSE_ID }
      const { maxSections, minutesEach } = sectionBudget(minutes)
      const outline = data[locale].sections.slice(0, maxSections)
        .map(({ objective }) => PlannedObjectiveSchema.parse({ ...objective, estimatedMinutes: minutesEach }))
      return { ok: true, source: 'fixture', matchedCourseId: null, outline, totalMinutes: totalMinutes(outline), paidCalls: 0 }
    },
    async expand({ goal, objectiveId, objectiveTitle, locale }) {
      const section = topicSection(goal, objectiveId, locale, objectiveTitle)
      if (section) return { ok: true, source: 'fixture', section: ExpandedSectionSchema.parse(section), paidCalls: 0 }
      if (!finance(goal)) return { ok: false, code: 'UNAVAILABLE', fallbackCourseId: FALLBACK_COURSE_ID }
      const found = data[locale].sections.find(({ objective }) => objective.id === objectiveId)
      if (!found) return { ok: false, code: 'UNAVAILABLE', fallbackCourseId: FALLBACK_COURSE_ID }
      return { ok: true, source: 'fixture', section: ExpandedSectionSchema.parse({ ...found.content, title: objectiveTitle }), paidCalls: 0 }
    },
  }
}
