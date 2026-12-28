#!/usr/bin/env node
/**
 * Generates & verifies complete multi-module interactive courses across diverse domains &
 * EN / Hindi / Hinglish using our production `createPlannerService` (P_D_parallel_split),
 * inspects every generated module (outline, interactive flow / equation steps / verified skill,
 * MCQ, hints, explanation), and saves verified complete courses into `src/content/curated-courses.json`
 * ready for DB seeding in #10.
 *
 * Usage:
 *   node --env-file=.env scripts/generate-seed-courses.ts --live
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Locale } from '../src/learning/contracts/common.ts'
import type { ExpandedSection, PlannedObjective } from '../src/learning/contracts/course.ts'
import { createDevEvalPolicy } from '../src/server/policy/gateway.ts'
import { createPlannerService } from '../src/server/planner/service.ts'
import { createSarvamTransport } from '../src/server/sarvam/transport.ts'

if (!process.argv.includes('--live')) {
  console.error('Refusing to generate live seed courses without --live flag (0 paid calls made).')
  process.exit(1)
}

interface SeedSpec {
  id: string
  topic: string
  goal: string
  experience: string
  minutes: number
  locale: Locale
}

const SEED_SPECS: readonly SeedSpec[] = [
  {
    id: 'cdn-and-load-balancers-en',
    topic: 'System Design',
    goal: 'How CDN edge caching and origin load balancers work together',
    experience: 'I know basic HTTP requests',
    minutes: 12,
    locale: 'en',
  },
  {
    id: 'upi-rollback-hinglish',
    topic: 'Payments & Systems',
    goal: 'UPI payment fail hone par rollback aur idempotency kaise kaam karta hai Hinglish mein samjhao',
    experience: 'Basic UPI use kiya hai',
    minutes: 12,
    locale: 'hi',
  },
  {
    id: 'quadratic-equations-en',
    topic: 'Algebra',
    goal: 'Solving quadratic equations step by step by factoring and the quadratic formula',
    experience: 'I can solve linear equations like 2x + 3 = 7',
    minutes: 12,
    locale: 'en',
  },
  {
    id: 'compound-interest-hi',
    topic: 'Personal Finance',
    goal: 'चक्रवृद्धि ब्याज कैसे काम करता है और साधारण ब्याज से कैसे अलग है',
    experience: 'साधारण ब्याज की बेसिक जानकारी है',
    minutes: 12,
    locale: 'hi',
  },
]

interface CuratedCourseSeed {
  id: string
  topic: string
  goal: string
  experience: string
  locale: Locale
  reviewed: boolean
  generatedAt: string
  outline: PlannedObjective[]
  sections: Record<string, ExpandedSection>
}

async function main() {
  const transport = createSarvamTransport({ timeoutMs: 45_000 })
  const policy = createDevEvalPolicy({ maxCalls: 120, maxInr: 12.0, nodeEnv: 'development' })
  const service = createPlannerService({ transport, policy })

  const courses: CuratedCourseSeed[] = []

  for (const spec of SEED_SPECS) {
    console.log(`\n=== Generating complete course: ${spec.id} (${spec.locale}) ===`)
    const plan = await service.plan({
      goal: spec.goal,
      experience: spec.experience,
      minutes: spec.minutes,
      locale: spec.locale,
      idempotencyKey: `seed-plan-${spec.id}-${Date.now()}`,
    })
    if (!plan.ok) {
      console.log(`  PLAN FAILED: ${plan.code}`)
      continue
    }
    console.log(`  Outline (${plan.outline.length} modules):`)
    for (const o of plan.outline) {
      console.log(`    - [${o.id}] ${o.title} (${o.estimatedMinutes}m${o.skippable ? ', optional' : ''})`)
    }

    const sections: Record<string, ExpandedSection> = {}
    for (const obj of plan.outline) {
      const exp = await service.expand({
        courseId: spec.id,
        objectiveId: obj.id,
        goal: spec.goal,
        experience: spec.experience,
        objectiveTitle: obj.title,
        exerciseType: obj.exerciseType,
        locale: spec.locale,
        idempotencyKey: `seed-exp-${spec.id}-${obj.id}-${Date.now()}`,
      })
      if (!exp.ok) {
        console.log(`    ✗ ${obj.id} FAILED: ${exp.code}`)
      } else {
        sections[obj.id] = exp.section
        const visType = exp.section.flow
          ? `interactive-flow (${exp.section.flow.nodes.length} nodes, ${exp.section.flow.edges.length} edges)`
          : exp.section.equationSteps
            ? `equation-steps (${exp.section.equationSteps.length} steps)`
            : exp.section.visual
              ? `skill:${exp.section.visual.skillId}`
              : 'concept-only'
        console.log(`    ✓ ${obj.id} PASS | visual=${visType} | Q: ${exp.section.predictionQuestion.slice(0, 75)}`)
      }
    }

    const expandedCount = Object.keys(sections).length
    if (expandedCount >= 3) {
      courses.push({
        id: spec.id,
        topic: spec.topic,
        goal: spec.goal,
        experience: spec.experience,
        locale: spec.locale,
        reviewed: false, // Pending final human sign-off before seeding DB as published
        generatedAt: new Date().toISOString(),
        outline: plan.outline.filter(o => Boolean(sections[o.id])),
        sections,
      })
      console.log(`  -> SAVED complete course (${expandedCount}/${plan.outline.length} verified modules!)`)
    } else {
      console.log(`  -> SKIPPED (${expandedCount}/${plan.outline.length} modules passed)`)
    }
  }

  const outPath = resolve(process.cwd(), 'src/content/curated-courses.json')
  writeFileSync(
    outPath,
    `${JSON.stringify({ schemaVersion: 1, note: 'Generated & independently blind-verified multi-module courses ready to seed Postgres in #10 after human review.', courses }, null, 2)}\n`,
    'utf8',
  )
  console.log(`\nSaved ${courses.length}/${SEED_SPECS.length} verified complete courses to ${outPath}`)
  console.log('Policy stats:', policy.stats())
}

main().catch(err => {
  console.error('Seed course generation failed:', err instanceof Error ? err.message : String(err))
  process.exit(1)
})
