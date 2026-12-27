'use client'

import type { Locale } from '../../learning/contracts/index.ts'
import { visualSkillRegistry } from './registry.ts'

export interface VisualSkillRendererProps {
  skillId: string
  initialInput?: Record<string, unknown>
  locale: Locale
  onComplete?: (result: { passed: boolean; summary: string }) => void
}

/**
 * Plug-and-play visual skill dispatcher. Looks up `skillId` in `visualSkillRegistry`
 * without any subject-specific switch statements.
 */
export function VisualSkillRenderer({
  skillId,
  initialInput,
  locale,
  onComplete,
}: VisualSkillRendererProps) {
  const skill = visualSkillRegistry.get(skillId)
  if (!skill) {
    return (
      <div
        role="status"
        className="rounded-card border border-border bg-surface p-5 text-sm text-ink-muted"
      >
        {locale === 'hi'
          ? `इंटरैक्टिव विज़ुअल "${skillId}" अभी उपलब्ध नहीं है।`
          : `Interactive visual "${skillId}" is not registered yet.`}
      </div>
    )
  }

  const SkillComponent = skill.Component
  return <SkillComponent initialInput={initialInput} locale={locale} onComplete={onComplete} />
}
