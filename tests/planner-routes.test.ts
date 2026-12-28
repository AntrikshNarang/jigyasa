import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ExpandSectionResponseSchema, PlanCourseResponseSchema } from '../src/learning/contracts/course'
import { leaksAnswer, hintGivesAnswer, totalMinutes } from '../src/learning/planner'
import { freshPlanRequestFixture, expandSectionRequestFixture } from '../src/fixtures/planner'

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('PLANNER_DEV_LIVE', '0')
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Provider access forbidden'))
})
afterEach(() => {
  const calls = vi.mocked(fetch).mock.calls.length
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  expect(calls).toBe(0)
})

const post = (body: object) => new Request('http://localhost/api/courses', { method: 'POST', body: JSON.stringify(body) })
async function routes() {
  vi.stubEnv('PLANNER_DEV_LIVE', '')
  const { POST: plan } = await import('../src/app/api/courses/plan/route')
  const { POST: expand } = await import('../src/app/api/courses/expand/route')
  return { plan, expand }
}

test.each([
  ['Physics', 'भौतिकी'], ['Chemistry', 'रसायन विज्ञान'], ['Maths', 'गणित'],
  ['Biology', 'जीव विज्ञान'], ['HTTP caching', 'कैशिंग'], ['Public speaking', 'भाषण'],
])('real offline POST handlers serve %s in both languages', async (en, hi) => {
  const { plan, expand } = await routes()
  const ids: string[][] = []
  for (const locale of ['en', 'hi'] as const) {
    const goal = locale === 'hi' ? hi : en
    const response = await plan(post({ ...freshPlanRequestFixture, goal, locale, minutes: 5 }))
    expect(response.status).toBe(200)
    const body = PlanCourseResponseSchema.parse(await response.json())
    if (!body.ok) throw Error(body.code)
    expect(body.paidCalls).toBe(0)
    expect(totalMinutes(body.outline)).toBeLessThanOrEqual(5)
    ids.push(body.outline.map(item => item.id))
    for (const item of body.outline) {
      const out = await expand(post({ ...expandSectionRequestFixture, goal, locale,
        objectiveId: item.id, objectiveTitle: item.title }))
      const data = ExpandSectionResponseSchema.parse(await out.json())
      if (!data.ok) throw Error(data.code)
      expect(data.paidCalls).toBe(0)
      expect(data.section).toMatchObject({ locale, objectiveId: item.id, title: item.title })
      const answer = data.section.options.find(option => option.id === data.section.correctOptionId)!
      expect(leaksAnswer(data.section), item.title).toBe(false)
      expect(data.section.hints.some(h => hintGivesAnswer(h, answer.label)), item.title).toBe(false)
    }
  }
  expect(ids[0]).toEqual(ids[1])
})

test('an unrelated goal never produces a finance course or a section from a different sample', async () => {
  const { plan, expand } = await routes()
  expect((await plan(post({ ...freshPlanRequestFixture, goal: 'Violin' }))).status).toBe(503)
  expect((await expand(post({ ...expandSectionRequestFixture, objectiveId: 'sample-motion-1' }))).status).toBe(503)
  expect((await plan(post({}))).status).toBe(400)
})

test('closed API denies both operations without reaching a provider', async () => {
  const { POST: plan } = await import('../src/app/api/courses/plan/route')
  const { POST: expand } = await import('../src/app/api/courses/expand/route')
  for (const response of [await plan(post(freshPlanRequestFixture)), await expand(post(expandSectionRequestFixture))]) {
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ ok: false, code: 'AUTH_REQUIRED' })
  }
})
