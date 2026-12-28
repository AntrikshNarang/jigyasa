'use client'

import type { Locale } from '../../learning/contracts/common'
import type { ExpandedSection } from '../../learning/contracts/course'
import { visualSkillRegistry } from '../canvas/registry'
import { VisualSkillRenderer } from '../canvas/SkillRenderer'

/** Shows a registered visual. An unknown visual or bad starting value is left out, and the lesson still works. */
export default function SectionVisual({ visual, locale }: { visual: NonNullable<ExpandedSection['visual']>, locale: Locale }) {
  const skill = visualSkillRegistry.get(visual.skillId)
  const input = skill?.inputSchema.safeParse({ ...skill.defaultInput as object, ...visual.input })
  if (!skill || !input?.success) return null
  return <VisualSkillRenderer skillId={skill.id} locale={locale} initialInput={input.data as Record<string, unknown>} />
}
