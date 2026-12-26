import type { ComponentType } from 'react'
import type { z } from 'zod'
import type {
  BilingualText,
  Locale,
  VisualNodeRegistration,
} from '../../learning/contracts/index.ts'

export type SkillSubject =
  | 'system-design'
  | 'maths'
  | 'geometry'
  | 'physics'
  | 'biology'
  | 'finance'
  | 'taxation'
  | 'chemistry'

export interface VisualSkillProps<TInput = unknown> {
  initialInput?: Partial<TInput>
  locale: Locale
  onComplete?: (result: { passed: boolean; summary: string }) => void
}

/**
 * Plug-and-play visual skill contract. Every subject/visual module implements this once
 * and registers itself in `src/ui/canvas/registry.ts` with zero switch statements in players.
 */
export interface VisualSkillDefinition<TInput = unknown> {
  id: string
  version: number
  subject: SkillSubject
  title: BilingualText
  summary: BilingualText
  inputSchema: z.ZodType<TInput>
  defaultInput: TInput
  Component: ComponentType<VisualSkillProps<TInput>>
  accessibleSummary: (input: TInput, locale: Locale) => string
}

export const VISUAL_NODE_REGISTRATIONS: readonly VisualNodeRegistration[] = [
  {
    kind: 'client',
    version: 1,
    ports: { inputs: [], outputs: ['out'] },
    accessibleRoleDescription: {
      en: 'Client node emitting HTTP requests into the load balancer',
      hi: 'क्लाइंट नोड जो लोड बैलेंसर को HTTP रिक्वेस्ट भेजता है',
    },
  },
  {
    kind: 'balancer',
    version: 1,
    ports: { inputs: ['in'], outputs: ['out'] },
    accessibleRoleDescription: {
      en: 'Load balancer node routing traffic round-robin across eligible servers',
      hi: 'लोड बैलेंसर नोड जो योग्य सर्वरों पर राउंड-रॉबिन ट्रैफ़िक भेजता है',
    },
  },
  {
    kind: 'server',
    version: 1,
    ports: { inputs: ['in'], outputs: [] },
    accessibleRoleDescription: {
      en: 'Backend server node with independent availability and health status',
      hi: 'बैकएंड सर्वर नोड जिसकी उपलब्धता और हेल्थ स्थिति अलग-अलग ट्रैक होती है',
    },
  },
] as const
