import type { ActivityDefinition, ActivityRegistry } from '../../learning/contracts/index.ts'
import { networkFailoverActivity } from '../../learning/grading.ts'
import { networkFailoverVisualSkill } from './network/NetworkSkill.tsx'
import { balanceVisualSkill } from './skills/BalanceSkill.tsx'
import { cellVisualSkill } from './skills/CellSkill.tsx'
import { fractionVisualSkill } from './skills/FractionSkill.tsx'
import { growthVisualSkill } from './skills/GrowthSkill.tsx'
import { moleculeVisualSkill } from './skills/MoleculeSkill.tsx'
import { motionVisualSkill } from './skills/MotionSkill.tsx'
import { taxSlabVisualSkill } from './skills/TaxSlabSkill.tsx'
import { triangleVisualSkill } from './skills/TriangleSkill.tsx'
import type { VisualSkillDefinition } from './types.ts'

/**
 * Pure simulation ActivityRegistry (C0 contract).
 * Resolves registered domain engines by ID without switches on lesson names.
 */
export function createActivityRegistry(): ActivityRegistry {
  const entries = new Map<string, ActivityDefinition>()
  return {
    register(activity) {
      entries.set(activity.id, activity as unknown as ActivityDefinition)
    },
    get(id) {
      return entries.get(id)
    },
    listIds() {
      return [...entries.keys()]
    },
  }
}

export const activityRegistry = createActivityRegistry()
activityRegistry.register(networkFailoverActivity)

/**
 * Plug-and-play VisualSkillRegistry for all interactive visual components (#5A + #5B).
 * Adding a new subject requires only creating a skill module and calling `registerVisualSkill`.
 */
export function createVisualSkillRegistry() {
  const skills = new Map<string, VisualSkillDefinition<unknown>>()
  return {
    register<TInput>(skill: VisualSkillDefinition<TInput>) {
      skills.set(skill.id, skill as VisualSkillDefinition<unknown>)
    },
    get(id: string): VisualSkillDefinition<unknown> | undefined {
      return skills.get(id)
    },
    list(): VisualSkillDefinition<unknown>[] {
      return [...skills.values()]
    },
    listIds(): string[] {
      return [...skills.keys()]
    },
  }
}

export const visualSkillRegistry = createVisualSkillRegistry()
visualSkillRegistry.register(networkFailoverVisualSkill)
visualSkillRegistry.register(fractionVisualSkill)
visualSkillRegistry.register(triangleVisualSkill)
visualSkillRegistry.register(motionVisualSkill)
visualSkillRegistry.register(cellVisualSkill)
visualSkillRegistry.register(growthVisualSkill)
visualSkillRegistry.register(taxSlabVisualSkill)
visualSkillRegistry.register(balanceVisualSkill)
visualSkillRegistry.register(moleculeVisualSkill)
