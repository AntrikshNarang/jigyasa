'use client'

import { useState } from 'react'
import { z } from 'zod'
import {
  LessonModeSchema,
  type ActionResult,
  type CanvasIntent,
  type LessonMode,
  type TraceEvent,
} from '../../../learning/contracts/index.ts'
import { applyCanvasIntentWithScoring } from '../../../learning/grading.ts'
import { createGraphScene } from '../../../learning/simulation.ts'
import { bilingualFailoverLessonFixture } from '../../../fixtures/lesson.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'
import { NetworkCanvas } from './NetworkCanvas.tsx'

export const NetworkSkillInputSchema = z.strictObject({
  mode: LessonModeSchema,
})
export type NetworkSkillInput = z.infer<typeof NetworkSkillInputSchema>

const MODE_INTENTS: Record<LessonMode, readonly CanvasIntent['type'][]> = {
  learn: ['sendRequest', 'setAvailability', 'checkHealth', 'reset'],
  draw: ['addNode', 'connectEdge', 'removeEdge', 'reverseEdge', 'sendRequest', 'checkHealth', 'reset'],
  test: ['connectEdge', 'removeEdge', 'reverseEdge', 'checkHealth', 'sendRequest', 'reset'],
}

function NetworkSkillWrapper({ initialInput, locale, onComplete }: VisualSkillProps<NetworkSkillInput>) {
  const mode: LessonMode = initialInput?.mode ?? 'draw'
  const [scene, setScene] = useState(() => createGraphScene(mode))
  const [lastTrace, setLastTrace] = useState<TraceEvent | null>(null)
  const [lastRejection, setLastRejection] = useState<Extract<ActionResult, { ok: false }> | null>(null)

  function handleIntent(intent: CanvasIntent) {
    const res = applyCanvasIntentWithScoring(scene, intent, { allowedIntents: MODE_INTENTS[mode] })
    if (!res.ok) {
      setLastRejection(res)
      return
    }
    setScene(res.scene)
    setLastTrace(res.trace)
    setLastRejection(null)
    if (res.repairScore?.passed) {
      onComplete?.({ passed: true, summary: 'Draw rubric passed (3/3).' })
    }
  }

  return (
    <NetworkCanvas
      scene={scene}
      mode={mode}
      locale={locale}
      nodeLabels={bilingualFailoverLessonFixture.nodeLabels}
      allowedIntents={MODE_INTENTS[mode]}
      lastTrace={lastTrace}
      lastRejection={lastRejection}
      onIntent={handleIntent}
    />
  )
}

export const networkFailoverVisualSkill: VisualSkillDefinition<NetworkSkillInput> = {
  id: 'network-failover',
  version: 1,
  subject: 'system-design',
  title: {
    en: 'Load balancing & failover',
    hi: 'लोड बैलेंसिंग और फेलओवर',
  },
  summary: {
    en: 'Route requests round-robin, add a backup server, and test single-server failure recovery.',
    hi: 'राउंड-रॉबिन ट्रैफ़िक चलाएँ, बैकअप सर्वर जोड़ें और फेलओवर रिकवरी जाँचें।',
  },
  inputSchema: NetworkSkillInputSchema,
  defaultInput: { mode: 'draw' },
  Component: NetworkSkillWrapper,
  accessibleSummary: (input, locale) =>
    locale === 'hi'
      ? `लोड बैलेंसिंग सिम्युलेटर (${input.mode} मोड)`
      : `Load balancing simulator (${input.mode} mode)`,
}
