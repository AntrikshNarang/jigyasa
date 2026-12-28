import { z } from 'zod'
import data from '../../content/sample-plan.json'
import type { Locale } from '../../learning/contracts/common'
import { ExpandedSectionSchema, PlannedObjectiveSchema } from '../../learning/contracts/course'
import { topicOutline, topicSection } from '../../learning/plannerSamples'
import type { Plan } from './storage'

const SampleSchema = z.strictObject({
  goal: z.string(),
  sections: z.array(z.strictObject({ objective: PlannedObjectiveSchema, content: ExpandedSectionSchema })).min(3).max(5),
})
const samples = z.strictObject({ en: SampleSchema, hi: SampleSchema }).parse(data)

/** Authored content that guests can try. It is never presented as a plan for their own goal. */
export function samplePlan(locale: Locale, topic?: string): Plan {
  if (topic) {
    const outline = topicOutline(topic, '', 10, locale)
    if (!outline) throw Error('Unknown sample topic')
    return {
      version: 1, id: 'example-' + outline[0].id, source: 'sample', goal: topic,
      experience: '-', minutes: 10, locale, outline, progress: {},
      sections: Object.fromEntries(outline.map(item => [item.id, topicSection(topic, item.id, locale, item.title)!])),
    }
  }
  const { goal, sections } = samples[locale]
  return {
    version: 1, id: `sample-${locale}`, source: 'sample', goal, experience: '-', minutes: 20, locale,
    outline: sections.map(section => section.objective),
    sections: Object.fromEntries(sections.map(section => [section.objective.id, section.content])),
    progress: {},
  }
}
