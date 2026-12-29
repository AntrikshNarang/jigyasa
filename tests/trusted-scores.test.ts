import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import catalogue from '../src/content/catalogue.json'
import curated from '../src/content/curated-courses.json'
import { ExpandedSectionSchema } from '../src/learning/contracts/course'
import { createOrSaveUserCourse } from '../src/server/db/courses'
import { withPaidGate, type PaidGatePolicy } from '../src/server/policy/gateway'
import { createTrackedDevPolicy } from '../src/server/policy/supabase-budget'
import { COPY } from '../src/ui/planner/copy'
import {
  PlanSchema,
  readGuestCourseProgress,
  readPlan,
  writeGuestCourseProgress,
  writePlan,
} from '../src/ui/planner/storage'

const migration = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, 'utf8')
const learner = (userId: string) => ({ status: 'authenticated' as const, userId, displayName: 'Learner', provider: 'google' as const })

describe('curated courses', () => {
  const corrections = migration('202612290010_correct_curated_courses')
  for (const course of curated.courses) {
    test(`${course.id} has valid sections and connected diagrams`, () => {
      expect(course.outline.map(o => o.title)).toEqual(Object.values(course.sections).map(s => s.title))
      for (const raw of Object.values(course.sections)) {
        const section = ExpandedSectionSchema.parse(raw)
        if (!section.flow) continue
        const nodes = section.flow.nodes.map(n => n.id)
        const edges = section.flow.edges.map(e => `${e.from}>${e.to}`)
        expect(new Set(edges).size).toBe(edges.length)
        for (const id of section.flow.edges.flatMap(e => [e.from, e.to])) expect(nodes).toContain(id)
        const steps = section.flow.steps.map(s => s.activeNodeId)
        expect(new Set(steps).size).toBe(steps.length)
        for (const id of steps) expect(nodes).toContain(id)
      }
    })

    test(`${course.id} matches the database correction`, () => {
      const update = corrections.split('update public.courses set').find(part => part.includes(`slug = '${course.id}'`))!
      const sections = JSON.parse(update.split('$sections$')[1])
      expect(course.sections).toMatchObject(sections)
      const outline = update.split('$outline$')[1]
      if (outline) expect(course.outline).toEqual(JSON.parse(outline))
    })
  }
})

describe('leaderboard totals', () => {
  test('every published guided lesson can earn points', () => {
    const allMigrationsSql = readdirSync('supabase/migrations')
      .filter(f => f.endsWith('.sql'))
      .sort()
      .map(f => readFileSync(`supabase/migrations/${f}`, 'utf8'))
      .join('\n')
    for (const { lessonId } of catalogue.courses.flatMap(c => c.lessons)) {
      expect(allMigrationsSql).toContain(`'${lessonId}', array[`)
    }
  })

  test('an incomplete course cannot be published when it is created', async () => {
    const outline = [{ id: 'section-1', title: 'One', estimatedMinutes: 3, exerciseType: 'concept_check' as const, skippable: false, skipped: false, expanded: false }]
    expect(await createOrSaveUserCourse(learner('publisher'), { goal: 'x', locale: 'en', visibility: 'public', outline, sections: {}, progress: {} }))
      .toEqual({ ok: false, code: 'COURSE_INCOMPLETE' })
  })
})

describe('usage limits', () => {
  const ask = (policy: PaidGatePolicy, idempotencyKey: string, internalStep?: boolean) => withPaidGate({
    operation: 'course_plan', idempotencyKey, internalStep, estimatedMaxInr: 0.01, execute: async () => ({ result: 'ok' }),
  }, policy)

  test.each(['-check', '-rewrite', '-repair-2', '-repair-check-2'])('a request ID ending in %s is still limited', async ending => {
    const policy = createTrackedDevPolicy(learner(`limit${ending}`))
    const results = []
    for (let i = 0; i < 9; i++) results.push(await ask(policy, `mine-${i}${ending}`))
    expect(results.slice(0, 8).every(r => r.ok)).toBe(true)
    expect(results[8]).toMatchObject({ ok: false, code: 'RATE_LIMITED' })
  })

  test('internal steps do not use up the learner’s requests', async () => {
    const policy = createTrackedDevPolicy(learner('internal'))
    for (let i = 0; i < 7; i++) await ask(policy, `mine-${i}`)
    for (let i = 0; i < 5; i++) expect((await ask(policy, `step-${i}`, true)).ok).toBe(true)
    expect((await ask(policy, 'last')).ok).toBe(true)
  })
})

describe('curated course copy & guest per-course progress (#6, #7, #9)', () => {
  test('curated courses declare Sarvam AI authorship instead of prewritten copy', () => {
    expect(COPY.en.curatedNote.toLowerCase()).toContain('ai')
    expect(COPY.en.curatedNote.toLowerCase()).not.toContain('prewritten')
    expect(COPY.hi.curatedNote).toContain('AI')
    expect(
      PlanSchema.safeParse({
        version: 1,
        id: 'curated-1',
        source: 'curated',
        goal: 'Understand DNS and TLS',
        experience: 'Not specified',
        minutes: 12,
        locale: 'en',
        outline: [
          { id: 's1', title: 'DNS', estimatedMinutes: 3, exerciseType: 'concept_check', skippable: false, skipped: false, expanded: false },
          { id: 's2', title: 'TLS', estimatedMinutes: 3, exerciseType: 'concept_check', skippable: false, skipped: false, expanded: false },
          { id: 's3', title: 'CDN', estimatedMinutes: 3, exerciseType: 'concept_check', skippable: false, skipped: false, expanded: false },
        ],
        sections: {},
        progress: {},
      }).success,
    ).toBe(true)
  })

  test('guest per-course progress persists separately without overwriting the learner’s own plan', () => {
    const store = new Map<string, string>()
    const original = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v) },
        removeItem: (k: string) => { store.delete(k) },
      },
    })
    try {
      const ownPlan = {
        version: 1 as const,
        id: 'own-plan-1',
        source: 'generated' as const,
        goal: 'My own personal goal',
        experience: 'Beginner',
        minutes: 20,
        locale: 'en' as const,
        outline: [
          { id: 's1', title: 'Step 1', estimatedMinutes: 3, exerciseType: 'concept_check' as const, skippable: false, skipped: false, expanded: false },
          { id: 's2', title: 'Step 2', estimatedMinutes: 3, exerciseType: 'concept_check' as const, skippable: false, skipped: false, expanded: false },
          { id: 's3', title: 'Step 3', estimatedMinutes: 3, exerciseType: 'concept_check' as const, skippable: false, skipped: false, expanded: false },
        ],
        sections: {},
        progress: {},
      }
      expect(writePlan(ownPlan, null)).toBe(true)
      expect(
        writeGuestCourseProgress('dns-tls-cdn-en', {
          'section-1': { choice: 'option-2', firstAttempt: 'option-2', lastAttempt: 'option-2', hintsShown: 0 },
        }),
      ).toBe(true)

      expect(readGuestCourseProgress('dns-tls-cdn-en')).toEqual({
        'section-1': { choice: 'option-2', firstAttempt: 'option-2', lastAttempt: 'option-2', hintsShown: 0 },
      })
      // Opening & progressing on a curated course must never overwrite the learner's personal plan
      expect(readPlan(null)?.id).toBe('own-plan-1')
      expect(readPlan(null)?.goal).toBe('My own personal goal')
    } finally {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original })
    }
  })
})
