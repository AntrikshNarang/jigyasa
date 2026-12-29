import { repeatsInputs } from '../src/learning/plannerQuality'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { POST as askRoute } from '../src/app/api/courses/ask/route'
import { POST as expandRoute } from '../src/app/api/courses/expand/route'
import { POST as planRoute } from '../src/app/api/courses/plan/route'
import catalogue from '../src/content/catalogue.json'
import sample from '../src/content/sample-plan.json'
import { expandSectionRequestFixture, expandSectionResponseFixture, freshPlanRequestFixture } from '../src/fixtures/planner'
import {
  CatalogueSchema, ExpandedSectionSchema, ExpandSectionResponseSchema, PlanCourseResponseSchema, PlannedObjectiveSchema,
} from '../src/learning/contracts/course'
import {
  activeObjectives, buildOutline, hasBrokenUnit, hintGivesAnswer, isInLanguage, leaksAnswer, matchReviewedCourse, moveObjective,
  renameObjective, repeatsExample, sectionBudget, setSkipped, speechParts, totalMinutes,
} from '../src/learning/planner'
import { computeCompoundGrowth, computeEquivalentFraction, computeIndiaTaxSlabs, computeMotion, computeRightTriangle, evaluateBalanceAttempt } from '../src/learning/skills/calculators'
import { findVisualLesson, lessonSection, visualLessons } from '../src/learning/visualLessons'
import { COURSE_VISUALS, topicSupport } from '../src/learning/visuals'
import { visualSkillRegistry } from '../src/ui/canvas/registry'
import { createDevEvalPolicy, failClosedPolicy, type PaidGatePolicy } from '../src/server/policy/gateway'
import { plannerMode, plannerPolicy, plannerSession } from '../src/server/planner/access'
import { createFixturePlanner } from '../src/server/planner/fixture'
import { createPlannerService } from '../src/server/planner/service'
import { reviewSection } from '../src/server/sarvam/planner'
import { createSectionMentorHandler } from '../src/server/sarvam/section-mentor'
import { createSarvamTransport } from '../src/server/sarvam/transport'

const { courses } = CatalogueSchema.parse(catalogue)
const titles = ['Quick HTTP refresher', 'Cache hits and misses', 'Choosing max-age']
const planDraft = {
  canPlan: true,
  objectives: titles.map((title, index) => ({ title, optional: index === 0, exerciseType: 'concept_check' as const })),
}
const sectionDraft = {
  lesson: 'A browser can keep a copy of a file. The max-age value says how many seconds that copy stays fresh.',
  question: 'A logo has max-age=300. You ask for it again after 120 seconds. Where does it come from?',
  explanation: '120 seconds is less than 300 seconds, so the saved copy is still fresh.',
  correctAnswer: 'The saved copy in the browser',
  wrongAnswers: ['The origin server', 'It fails to load'],
  hints: ['Compare the two times.', 'Has the copy expired yet?'],
}
const hindiDraft = {
  lesson: 'चाल बताती है कि कोई चीज़ हर सेकंड कितनी दूरी तय करती है। जैसे 4 m/s का मतलब हर सेकंड में 4 मीटर।',
  question: 'एक साइकिल 5 m/s की चाल से 3 सेकंड चलती है। वह कितनी दूर जाएगी?',
  explanation: 'हर सेकंड में 5 मीटर, इसलिए तीन सेकंड में 15 मीटर।',
  correctAnswer: '15 मीटर',
  wrongAnswers: ['8 मीटर', '5 मीटर'],
  hints: ['हर सेकंड की दूरी जोड़िए।', 'चाल को समय से गुणा करें।'],
}

/** A provider that never leaves the test and counts every request it receives. */
let verdict: object = {}
/** How many checks get the verdict above. Later ones pass. */
let badChecks = Infinity
afterEach(() => { verdict = {}; badChecks = Infinity })
function provider(...replies: unknown[]) {
  const checks: { lesson: string, question: string, options: { id: string, label: string }[] }[] = []
  const bodies: { max_tokens: number, messages: { content: string }[], response_format: { json_schema: { strict: boolean, schema: object } } }[] = []
  const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body))
    let reply: unknown
    if (body.response_format.json_schema.name === 'jigyasa_check') {
      const asked = JSON.parse(body.messages[1].content)
      checks.push(asked)
      const right = asked.options.find((option: { label: string }) => option.label === sectionDraft.correctAnswer)
      reply = { working: 'The saved copy is 120 seconds old, which is under 300.', answer: right.id, isAboutTitle: true, lessonIsCorrect: true, defensibleOptions: [right.id], answerDisclosed: false, ...checks.length <= badChecks && verdict }
    } else {
      bodies.push(body)
      reply = replies[Math.min(bodies.length, replies.length) - 1]
    }
    if (reply instanceof Object && 'timeout' in reply) throw new DOMException('slow', 'TimeoutError')
    await new Promise(resolve => setTimeout(resolve, 5))
    if (reply instanceof Error) throw reply
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: typeof reply === 'string' ? reply : JSON.stringify(reply) } }],
      usage: { prompt_tokens: 400, completion_tokens: 200 },
    })
  })
  return { bodies, checks, fetchImpl, transport: createSarvamTransport({ apiKey: 'test-only', fetchImpl }) }
}
const policy = () => createDevEvalPolicy({ maxCalls: 10, maxInr: 5, nodeEnv: 'test' })
const expandRequest = expandSectionRequestFixture

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.restoreAllMocks() })

describe('reviewed course matching', () => {
  test.each([
    ['Understand how load balancers handle failed servers', 'en'],
    ['LOAD-BALANCING basics', 'en'],
    ['लोड बैलेंसर कैसे काम करता है?', 'hi'],
    ['फ़ेलओवर समझाइए', 'hi'],
    ['mujhe load balancer samjhao', 'hi'],
  ] as const)('finds the reviewed course for %s', (goal, locale) => {
    expect(matchReviewedCourse(goal, courses, locale)?.id).toBe('system-design-lb')
  })

  test.each(['How cameras work', 'How to balance a heavy load on a truck', 'Annual health check', '', 'कैमरा कैसे काम करता है'])(
    'does not guess for %s', goal => {
      expect(matchReviewedCourse(goal, courses, 'en')).toBeNull()
    })

  test('ignores courses that are not published or not in the chosen language', () => {
    expect(matchReviewedCourse('load balancing', courses.map(course => ({ ...course, status: 'draft' as const })), 'en')).toBeNull()
    expect(matchReviewedCourse('load balancing', courses.map(course => ({ ...course, languages: ['en' as const] })), 'hi')).toBeNull()
  })
})

describe('outline rules', () => {
  const outline = buildOutline(planDraft.objectives, 10, 'en')!

  test('always fits the time budget', () => {
    for (let minutes = 5; minutes <= 60; minutes++) {
      const { maxSections, minutesEach } = sectionBudget(minutes)
      expect(maxSections).toBeGreaterThanOrEqual(3)
      expect(maxSections).toBeLessThanOrEqual(5)
      expect(maxSections * minutesEach).toBeLessThanOrEqual(minutes)
    }
    outline.forEach(item => PlannedObjectiveSchema.parse(item))
  })

  test('rejects the wrong number of sections, repeats and the wrong language', () => {
    const [first, second] = planDraft.objectives
    expect(buildOutline([first, second], 20, 'en')).toBeNull()
    expect(buildOutline([...planDraft.objectives, { ...first, title: 'One too many' }], 10, 'en')).toBeNull()
    expect(buildOutline([first, second, { ...second, title: ' cache hits AND misses ' }], 20, 'en')).toBeNull()
    expect(buildOutline(planDraft.objectives, 20, 'hi')).toBeNull()
  })

  test('drops a title made of symbols, as seen from the live model, and keeps short technical ones', () => {
    const junk = { ...planDraft.objectives[1], title: ':) '.repeat(40) }
    expect(buildOutline([...planDraft.objectives, junk], 20, 'en')?.map(item => item.title)).toEqual(titles)
    expect(buildOutline([...planDraft.objectives.slice(1), junk], 20, 'en')).toBeNull()
    expect(buildOutline([...planDraft.objectives.slice(1), { ...junk, title: 'f/4 or f/8?' }], 20, 'en')).toHaveLength(3)
  })

  test('edits without mutating, and skips only optional sections', () => {
    const before = structuredClone(outline)
    expect(moveObjective(outline, 'section-1', 1).map(item => item.id)).toEqual(['section-2', 'section-1', 'section-3'])
    expect(moveObjective(outline, 'section-1', -1)).toEqual(outline)
    expect(renameObjective(outline, 'section-2', '  Fresh copies ')[1].title).toBe('Fresh copies')
    expect(renameObjective(outline, 'section-2', '   ')).toEqual(outline)
    const skipped = setSkipped(outline, 'section-1', true)
    expect(activeObjectives(skipped)).toHaveLength(2)
    expect(totalMinutes(skipped)).toBe(6)
    expect(setSkipped(outline, 'section-2', true)).toEqual(outline)
    expect(outline).toEqual(before)
  })
})

describe('section quality checks', () => {
  const section = (instruction: string, question: string, correct: string, wrong: string[]) => ({
    instruction, predictionQuestion: question, correctOptionId: '0',
    options: [correct, ...wrong].map((label, index) => ({ id: String(index), label })),
  })

  test('rejects answers given away before the learner commits', () => {
    expect(leaksAnswer(section('Shade 2 of 4 parts.', 'How many are shaded?', '2', ['4', '1']))).toBe(true)
    expect(leaksAnswer(section('After the check, traffic goes to Server B.', 'Where does it go?', 'Server B', ['Server A', 'Nowhere']))).toBe(true)
    expect(leaksAnswer(section('Because the opening is wider, the photo becomes brighter and grainy.', 'What happens?',
      'Photo becomes brighter, opening wider', ['Nothing changes', 'It gets darker']))).toBe(true)
  })

  test('keeps lessons that compare the choices, and still catches a stated answer', () => {
    const compare = 'TCP resends lost packets. UDP does not resend, so it is faster but can lose data.'
    expect(leaksAnswer(section(compare, 'A transfer must arrive complete. Which fits?', 'TCP', ['UDP', 'Neither']))).toBe(false)
    expect(leaksAnswer(section('TCP resends lost packets.', 'A transfer must arrive complete. Which fits?', 'TCP', ['UDP', 'Neither']))).toBe(true)
    expect(leaksAnswer(section('Going 4 m for 3 seconds gives 12 m, not 7 m.', 'How far?', '12 m', ['7 m', '1 m']))).toBe(true)
  })

  test('allows a question to name its own choices, and every authored section', () => {
    expect(leaksAnswer(section('A smaller f-number is a wider opening.', 'Which is wider, f/4 or f/8?', 'f/4', ['f/8', 'They match']))).toBe(false)
    expect(leaksAnswer(section('There were 12 parts.', 'How many are left?', '2', ['4', '1']))).toBe(false)
    if (expandSectionResponseFixture.ok) expect(leaksAnswer(expandSectionResponseFixture.section)).toBe(false)
    for (const locale of ['en', 'hi'] as const) for (const { content, objective } of sample[locale].sections) {
      const parsed = ExpandedSectionSchema.parse(content)
      expect(parsed.objectiveId).toBe(objective.id)
      expect(leaksAnswer(parsed)).toBe(false)
      expect(isInLanguage(parsed.instruction, locale)).toBe(true)
    }
    expect(sample.en.sections.map(item => item.content.correctOptionId)).toEqual(sample.hi.sections.map(item => item.content.correctOptionId))
  })

  test('offers exactly the registered visuals, and every sample section opens a valid one', () => {
    expect(Object.keys(COURSE_VISUALS).sort()).toEqual(visualSkillRegistry.listIds().sort())
    for (const locale of ['en', 'hi'] as const) for (const { content } of sample[locale].sections) {
      const skill = visualSkillRegistry.get(content.visual.skillId)!
      expect(skill.inputSchema.safeParse(content.visual.input).success).toBe(true)
    }
  })

  test('the sample answers match the calculators', () => {
    const interest = (annualRatePercent: number, years: number) =>
      Math.round(computeCompoundGrowth({ principalInr: 10_000, annualRatePercent, years }).totalCompoundInterestInr)
    expect([interest(8, 5), interest(8, 10), interest(12, 3), interest(7, 8)]).toEqual([4693, 11589, 4049, 7182])
    expect(interest(10, 3) - interest(10, 2)).toBe(1210)
    expect(computeIndiaTaxSlabs({ taxableIncomeInr: 1_700_000 }).bands.find(band => band.rate === 20)?.portionInr).toBe(100_000)
  })

  test('picks a visual from the section title only, and leaves other topics without one', () => {
    for (const [title, id] of [
      ['How compound interest grows savings', 'growth'], ['Comparing simple and compound interest', 'growth'], ['टैक्स स्लैब कैसे काम करते हैं', 'slab'],
      ['चाल से दूरी कैसे निकालें', 'motion'], ['Balancing chemical equations', 'balance'], ['Equivalent fractions', 'fraction'], ['Why health checks matter', 'network-failover'],
      ['Building an emergency fund', null], ['Opening a talk with a hook', null], ['Filling a cell in Excel', null], ['Income tax in the UK', null],
    ] as const) expect(topicSupport(title, '').visualId, title).toBe(id)
    // Facts can come from the goal, but the visual cannot.
    expect(topicSupport('कटौती और छूट', 'भारत में इनकम टैक्स')).toEqual({ visualId: null, facts: COURSE_VISUALS.slab.facts })
  })

  test('sends the model only the facts for its own topic', async () => {
    const sectionBodies: { messages: { content: string }[] }[] = []
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      const name = body.response_format.json_schema.name
      if (name === 'jigyasa_visual_router') {
        const asked = JSON.parse(body.messages[1].content)
        const vis = topicSupport(asked.sectionTitle, asked.goal).visualId ?? 'concept-only'
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ rationale: 'topic fit', replyLanguage: asked.locale, visualKind: vis, teachingAngle: asked.sectionTitle }) } }],
          usage: { prompt_tokens: 120, completion_tokens: 40 },
        })
      }
      if (name === 'jigyasa_check') {
        const asked = JSON.parse(body.messages[1].content)
        const right = asked.options.find((option: { label: string }) => option.label === sectionDraft.correctAnswer)
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ working: 'Verified clearly against the lesson rule.', answer: right.id, isAboutTitle: true, lessonIsCorrect: true, defensibleOptions: [right.id], answerDisclosed: false }) } }],
          usage: { prompt_tokens: 200, completion_tokens: 60 },
        })
      }
      sectionBodies.push(body)
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(sectionDraft) } }],
        usage: { prompt_tokens: 300, completion_tokens: 150 },
      })
    })
    const service = createPlannerService({ transport: createSarvamTransport({ apiKey: 'test-only', fetchImpl }), policy: policy() })
    await service.expand({ ...expandRequest, goal: 'personal finance', objectiveTitle: 'How compound interest works' })
    await service.expand({ ...expandRequest, objectiveTitle: 'Opening a talk', goal: 'public speaking', idempotencyKey: 'other' })
    expect(sectionBodies[0].messages[0].content).toContain('₹13,310')
    expect(sectionBodies[0].messages[0].content).not.toContain('km/h to m/s, divide')
    expect(sectionBodies[1].messages[0].content).not.toContain('Reviewed ground-truth facts')
  })

  test('splits narration at sentences within the limit and loses nothing', () => {
    for (const locale of ['en', 'hi'] as const) for (const { content } of sample[locale].sections) {
      const parts = speechParts(content.instruction, 300)
      expect(parts.every(part => part.length <= 300)).toBe(true)
      expect(parts.join(' ')).toBe(content.instruction)
    }
    expect(speechParts('word '.repeat(100), 300).every(part => part.length <= 300)).toBe(true)
  })

  test('catches a question that repeats the lesson’s example, as seen from the live model', () => {
    const options = ['₹121', '₹120', '₹110'].map((label, index) => ({ id: `option-${index + 1}`, label }))
    const lesson = 'You start with 100 rupees at 10%. After two years you have 121 rupees.'
    expect(repeatsExample({ instruction: lesson, options, correctOptionId: 'option-1' })).toBe(true)
    expect(repeatsExample({ instruction: lesson.replace('121', '144'), options, correctOptionId: 'option-1' })).toBe(false)
  })

  test('gives the model the same tax slabs that the chart draws', () => {
    for (const fact of ['₹0 to ₹4,00,000 at 0%', '₹16,00,000 to ₹20,00,000 at 20%', 'above ₹24,00,000 at 30%', '₹10,00,000 gives ₹0 + ₹20,000 + ₹20,000 = ₹40,000']) {
      expect(COURSE_VISUALS.slab.facts).toContain(fact)
    }
    expect(COURSE_VISUALS.growth.facts).toContain('₹11,000, then ₹12,100, then ₹13,310')
  })

  test('finds corrupted units and keeps real ones', () => {
    expect(hasBrokenUnit('It moves at 5 m/u.')).toBe(true)
    for (const text of ['5 m/s', '9.8 m/s²', '60 km/h', 'f/4', '1/2 of it']) expect(hasBrokenUnit(text)).toBe(false)
  })

  test('accepts good Hindi and rejects English-only or corrupted Hindi', () => {
    const request = { objectiveId: 'section-1', objectiveTitle: 'चाल से दूरी', locale: 'hi' as const }
    expect(reviewSection(hindiDraft, request)).toMatchObject({ ok: true, value: { visual: { skillId: 'motion', input: {} } } })
    const broken = { ...hindiDraft, question: hindiDraft.question.replace('m/s', 'm/u') }
    expect(reviewSection(broken, request)).toEqual({ ok: false, code: 'TRANSLATION_INTEGRITY_FAILED', reason: 'wrong_language' })
    expect(reviewSection(sectionDraft, request)).toEqual({ ok: false, code: 'TRANSLATION_INTEGRITY_FAILED', reason: 'wrong_language' })
  })

  test('keeps the key on the right option and drops hints that reveal it', () => {
    const request = { objectiveId: 's', objectiveTitle: 'Caching', locale: 'en' as const }
    const positions = new Set<string>()
    for (const end of ['a?', 'b?', 'c?']) {
      const reviewed = reviewSection({
        ...sectionDraft, question: sectionDraft.question.slice(0, -1) + end,
        hints: ['It is the saved copy in the browser.', 'Compare the two times.'],
      }, request)
      if (!reviewed.ok) throw Error(reviewed.code)
      const { options, correctOptionId, hints } = reviewed.value
      expect(options.find(option => option.id === correctOptionId)?.label).toBe(sectionDraft.correctAnswer)
      expect(hints).toEqual(['Compare the two times.'])
      positions.add(correctOptionId)
    }
    expect(positions.size).toBe(3)
    expect(reviewSection({ ...sectionDraft, wrongAnswers: ['Same', 'same'] }, request)).toEqual({ ok: false, code: 'UNAVAILABLE', reason: 'duplicate_options' })
    expect(reviewSection({ ...sectionDraft, script: 'x' }, request)).toEqual({ ok: false, code: 'UNAVAILABLE', reason: 'invalid_draft' })
  })
})

describe('planner service', () => {
  test('writes a personalised outline with one strict, bounded request', async () => {
    const { bodies, transport } = provider(planDraft)
    const response = PlanCourseResponseSchema.parse(await createPlannerService({ transport, policy: policy() }).plan(freshPlanRequestFixture))
    expect(response).toMatchObject({ ok: true, source: 'generated', totalMinutes: 9, paidCalls: 1 })
    expect(bodies).toHaveLength(1)
    expect(bodies[0].max_tokens).toBeLessThanOrEqual(1400)
    expect(bodies[0].response_format.json_schema.strict).toBe(true)
    expect(JSON.parse(bodies[0].messages[1].content)).toMatchObject({ goal: freshPlanRequestFixture.goal, alreadyKnows: freshPlanRequestFixture.experience })
    expect(bodies[0].messages[0].content).not.toContain(freshPlanRequestFixture.goal)
  })

  test('writes only the requested section and uses its current title', async () => {
    const { bodies, transport } = provider(sectionDraft)
    const response = ExpandSectionResponseSchema.parse(
      await createPlannerService({ transport, policy: policy() }).expand({ ...expandRequest, objectiveTitle: 'My renamed section' }))
    if (!response.ok) throw Error(response.code)
    expect(response.section).toMatchObject({ objectiveId: expandRequest.objectiveId, title: 'My renamed section' })
    expect(bodies).toHaveLength(1)
    expect(JSON.parse(bodies[0].messages[1].content).sectionTitle).toBe('My renamed section')
  })

  test('shares a double click and reuses the finished result', async () => {
    const { fetchImpl, transport } = provider(sectionDraft)
    const service = createPlannerService({ transport, policy: policy() })
    const [first, second] = await Promise.all([
      service.expand(expandRequest), service.expand({ ...expandRequest, idempotencyKey: 'second-click' })])
    expect([first, second].map(result => result.ok && result.paidCalls).sort()).toEqual([0, 2])
    expect(await service.expand({ ...expandRequest, idempotencyKey: 'later' })).toMatchObject({ ok: true, paidCalls: 0 })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  test('keeps each owner’s results private', async () => {
    const { fetchImpl, transport } = provider(sectionDraft)
    let userId = 'one'
    const base = policy()
    const switching: PaidGatePolicy = {
      ...base, verifySession: async () => ({ status: 'authenticated', userId, displayName: 'Test', provider: 'google' }),
    }
    const service = createPlannerService({ transport, policy: switching })
    await service.expand(expandRequest)
    userId = 'two'
    expect(await service.expand({ ...expandRequest, idempotencyKey: 'other-owner' })).toMatchObject({ ok: true, paidCalls: 2 })
    expect(fetchImpl).toHaveBeenCalledTimes(4)
  })

  test.each([
    ['guest', failClosedPolicy, 'AUTH_REQUIRED'],
    ['expired session', { ...failClosedPolicy, verifySession: async () => ({ status: 'expired', reason: 'session_expired' }) } as PaidGatePolicy, 'AUTH_REQUIRED'],
    ['spent quota', { ...policy(), reserveBudget: async () => ({ ok: false, code: 'QUOTA_EXCEEDED' }) } as PaidGatePolicy, 'QUOTA_EXCEEDED'],
    ['broken budget store', { ...policy(), verifySession: async () => { throw Error('down') } } as PaidGatePolicy, 'UNAVAILABLE'],
  ])('makes no provider call for a %s', async (_, denied, code) => {
    const { fetchImpl, transport } = provider(planDraft)
    const service = createPlannerService({ transport, policy: denied })
    expect(await service.plan(freshPlanRequestFixture)).toMatchObject({ ok: false, code, fallbackCourseId: 'system-design-lb' })
    expect(await service.expand(expandRequest)).toMatchObject({ ok: false, code })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  const leaky = { ...sectionDraft, lesson: 'The logo comes from the saved copy in the browser, every time.' }

  test('counts rejected content as spent, rewrites once and does not save it', async () => {
    const { fetchImpl, transport } = provider(leaky, leaky, sectionDraft)
    const spending = policy()
    const service = createPlannerService({ transport, policy: spending })
    expect(await service.expand(expandRequest)).toMatchObject({ ok: false, code: 'ANSWER_LEAK_DETECTED' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(spending.stats()).toMatchObject({ calls: 2, settled: 2, failed: 0 })
    expect(await service.expand({ ...expandRequest, idempotencyKey: 'retry' })).toMatchObject({ ok: true, paidCalls: 2 })
  })

  test('rewrites a leaked question once, with the reason, and counts all three calls', async () => {
    const { bodies, transport } = provider(leaky, sectionDraft)
    const spending = policy()
    const service = createPlannerService({ transport, policy: spending })
    expect(await service.expand(expandRequest)).toMatchObject({ ok: true, paidCalls: 3, section: { instruction: sectionDraft.lesson } })
    expect(spending.stats()).toMatchObject({ calls: 3, settled: 3 })
    expect(bodies[0].messages[0].content).not.toContain('An earlier attempt was rejected')
    expect(bodies[1].messages[0].content).toContain('already contained the correct answer')
    expect(JSON.parse(bodies[1].messages[1].content)).toMatchObject({ rejectedQuestion: leaky.question })
    expect(await service.expand({ ...expandRequest, idempotencyKey: 'later' })).toMatchObject({ ok: true, paidCalls: 0 })
  })

  test('rewrites a section that fails its check, and checks the new one too', async () => {
    verdict = { answer: 'unclear' }
    badChecks = 1
    const { bodies, checks, transport } = provider(sectionDraft)
    const spending = policy()
    expect(await createPlannerService({ transport, policy: spending }).expand(expandRequest)).toMatchObject({ ok: true, paidCalls: 4 })
    expect(spending.stats()).toMatchObject({ calls: 4, settled: 4 })
    expect(checks).toHaveLength(2)
    expect(JSON.parse(bodies[1].messages[1].content).reviewerNotes).toContain('120 seconds')
  })

  test('starts no rewrite when the first attempt was slow or the budget is spent', async () => {
    const slow = provider(leaky, sectionDraft)
    const clock = vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValue(10_001)
    expect(await createPlannerService({ transport: slow.transport, policy: policy() }).expand(expandRequest)).toMatchObject({ ok: false, code: 'ANSWER_LEAK_DETECTED' })
    clock.mockRestore()
    expect(slow.bodies).toHaveLength(1)
    const capped = provider(leaky, sectionDraft)
    const spending = createDevEvalPolicy({ maxCalls: 1, maxInr: 5, nodeEnv: 'test' })
    expect(await createPlannerService({ transport: capped.transport, policy: spending }).expand(expandRequest)).toMatchObject({ ok: false, code: 'ANSWER_LEAK_DETECTED' })
    expect(capped.fetchImpl).toHaveBeenCalledTimes(1)
  })

  test('checks each section without revealing the answer key, and counts both calls', async () => {
    const { checks, transport } = provider(sectionDraft)
    const spending = policy()
    expect(await createPlannerService({ transport, policy: spending }).expand(expandRequest)).toMatchObject({ ok: true, paidCalls: 2 })
    expect(spending.stats()).toMatchObject({ calls: 2, settled: 2 })
    expect(Object.keys(checks[0]).sort()).toEqual(['goal', 'lesson', 'options', 'question', 'title'])
    expect(JSON.stringify(checks[0])).not.toContain(sectionDraft.explanation)
  })

  test.each([
    ['another answer', { answer: 'unclear' }], ['a mistake in the lesson', { lessonIsCorrect: false }],
    ['two plausible options', { defensibleOptions: ['option-1', 'option-2'] }],
    ['the lesson reveals the answer', { answerDisclosed: true }],
    ['the wrong topic', { isAboutTitle: false }], ['no working', { working: '' }],
    ['a broken reply', { answer: 'option-9' }], ['a timeout', { timeout: true }],
  ])('hides a section when the check finds %s', async (_, found) => {
    verdict = found
    const { transport } = provider(sectionDraft)
    const spending = policy()
    const service = createPlannerService({ transport, policy: spending })
    expect(await service.expand(expandRequest)).toMatchObject({
      ok: false, code: 'answerDisclosed' in found ? 'ANSWER_LEAK_DETECTED' : 'UNAVAILABLE',
    })
    // Rejected content is rewritten once. A timeout is not a content problem.
    expect(spending.stats().calls).toBe('timeout' in found ? 2 : 4)
    verdict = {}
    expect(await service.expand({ ...expandRequest, idempotencyKey: 'again' })).toMatchObject({ ok: true })
  })

  test('never shows an unchecked section when the budget runs out between calls', async () => {
    const { fetchImpl, transport } = provider(sectionDraft)
    const service = createPlannerService({ transport, policy: createDevEvalPolicy({ maxCalls: 1, maxInr: 5, nodeEnv: 'test' }) })
    expect(await service.expand(expandRequest)).toMatchObject({ ok: false, code: 'UNAVAILABLE' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  test('refuses unusable plans and survives a timeout without logging the goal', async () => {
    const run = (reply: unknown, spending = policy()) =>
      createPlannerService({ transport: provider(reply).transport, policy: spending }).plan(freshPlanRequestFixture)
    expect(await run({ ...planDraft, canPlan: false })).toMatchObject({ ok: false, code: 'INVALID_PLAN' })
    expect(await run('not json')).toMatchObject({ ok: false, code: 'UNAVAILABLE' })
    expect(await run({ ...planDraft, objectives: [{ ...planDraft.objectives[0], exerciseType: 'hologram' }, ...planDraft.objectives.slice(1)] }))
      .toMatchObject({ ok: false, code: 'UNAVAILABLE' })
    const spending = policy()
    expect(await run(new DOMException('slow', 'TimeoutError'), spending)).toMatchObject({ ok: false, code: 'UNAVAILABLE' })
    expect(spending.stats().timeouts).toBe(1)
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('caching')
  })
})

describe('development access', () => {
  test('uses the course JSON by default and AI only with the setting, in a development server', () => {
    expect(plannerMode({ NODE_ENV: 'development', PLANNER_DEV_LIVE: '1' })).toBe('live')
    expect(plannerMode({ NODE_ENV: 'development' })).toBe('course-json')
    expect(plannerPolicy({ NODE_ENV: 'development' })).toBe(failClosedPolicy)
    for (const env of [{ NODE_ENV: 'production', PLANNER_DEV_LIVE: '1' }, { NODE_ENV: 'test', PLANNER_DEV_LIVE: '1' }, { NODE_ENV: 'production' }, { NODE_ENV: 'development', PLANNER_DEV_LIVE: '0' }]) {
      expect(plannerMode(env)).toBe('closed')
      expect(plannerPolicy(env)).toBe(failClosedPolicy)
    }
    expect(plannerSession(true, { NODE_ENV: 'production', PLANNER_DEV_LIVE: '1' }).status).toBe('guest')
    // The screen-only cookie never opens the paid policy.
    expect(plannerSession(false, { NODE_ENV: 'development', PLANNER_DEV_LIVE: '0' }).status).toBe('guest')
    expect(plannerSession(true, { NODE_ENV: 'development', PLANNER_DEV_LIVE: '0' }).status).toBe('authenticated')
  })

  test('routes refuse guests and bad input without calling the provider', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No network in tests'))
    const post = (body: unknown) => new Request('http://localhost/api', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })
    const denied = await planRoute(post(freshPlanRequestFixture))
    expect(denied.status).toBe(401)
    expect(denied.headers.get('cache-control')).toBe('private, no-store')
    expect((await expandRoute(post(expandRequest))).status).toBe(401)
    for (const bad of ['{', {}, { ...freshPlanRequestFixture, minutes: 500 }, { ...freshPlanRequestFixture, extra: true }, 'x'.repeat(20_000)]) {
      expect((await planRoute(post(bad))).status).toBe(400)
    }
    expect(network).not.toHaveBeenCalled()
  })
})

describe('course JSON', () => {
  test('answers like the real planner, fits the time and never calls a provider', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No network in tests'))
    const planner = createFixturePlanner()
    for (const locale of ['en', 'hi'] as const) for (const minutes of [5, 10, 60]) {
      const plan = PlanCourseResponseSchema.parse(await planner.plan({ ...freshPlanRequestFixture, minutes, locale }))
      if (!plan.ok) throw Error(plan.code)
      expect(plan).toMatchObject({ source: 'fixture', paidCalls: 0 })
      expect(plan.totalMinutes).toBeLessThanOrEqual(minutes)
      for (const item of plan.outline) {
        expect(ExpandSectionResponseSchema.parse(await planner.expand({ ...expandRequest, objectiveId: item.id, objectiveTitle: 'Renamed', locale })))
          .toMatchObject({ ok: true, source: 'fixture', paidCalls: 0, section: { objectiveId: item.id, title: 'Renamed', locale } })
      }
    }
    expect(await planner.expand({ ...expandRequest, objectiveId: 'missing' })).toMatchObject({ ok: false })
    expect(network).not.toHaveBeenCalled()
  })
})

describe('handwritten visual lessons', () => {
  const find = (title: string) => findVisualLesson(title, [], true)?.visualId ?? null

  test('there is one for every visual, and each passes the same checks as AI writing', () => {
    expect(visualLessons.map(lesson => lesson.visualId).sort()).toEqual(visualSkillRegistry.listIds().sort())
    for (const lesson of visualLessons) {
      const skill = visualSkillRegistry.get(lesson.visualId)!
      expect(skill.inputSchema.safeParse(lesson.visualInput).success, lesson.visualId).toBe(true)
      for (const locale of ['en', 'hi'] as const) {
        const section = ExpandedSectionSchema.parse(lessonSection(lesson, 'section-1', locale))
        const answer = section.options.find(option => option.id === section.correctOptionId)!.label
        const name = `${lesson.visualId} ${locale}`
        expect(leaksAnswer(section), name).toBe(false)
        expect(repeatsExample(section), name).toBe(false)
        expect(section.hints.some(hint => hintGivesAnswer(hint, answer)), name).toBe(false)
        for (const text of [section.title, section.instruction, section.predictionQuestion, section.explanation, ...section.hints]) {
          expect(isInLanguage(text, locale), `${name}: ${text}`).toBe(true)
          expect(hasBrokenUnit(text), name).toBe(false)
        }
        // The lesson's own title always finds it.
        expect(find(section.title) ?? 'none', name).toBe(lesson.visualId)
      }
    }
  })

  test('calculated answers match the calculators behind the visuals', () => {
    const answer = (id: string) => {
      const lesson = visualLessons.find(item => item.visualId === id)!
      return lesson.en.options[lesson.correctOption - 1]
    }
    expect(answer('fraction')).toBe(String(computeEquivalentFraction({ numerator: 2, denominator: 3, splitFactor: 4 }).targetNumerator))
    expect(answer('triangle')).toBe(`${computeRightTriangle({ base: 5, height: 12 }).hypotenuse} m`)
    expect(answer('motion')).toBe(`${computeMotion({ speed: 36, unit: 'km/h', durationSeconds: 8 }).distanceMeters} m`)
    expect(answer('slab')).toBe('₹1 lakh')
    expect(answer('balance')).toBe('N₂ + 3H₂ → 2NH₃')
    expect(evaluateBalanceAttempt('ammonia', [1, 3, 2]).balanced).toBe(true)
  })

  test('matches only titles the lesson really covers', () => {
    expect(find('Comparing simple and compound interest')).toBe('growth')
    for (const title of ['आयकर स्लैब में कटौती और छूट', 'Compound interest on loans', 'Adding fractions', 'Load balancing algorithms', 'Building an emergency fund', 'Income tax deductions']) {
      expect(find(title), title).toBeNull()
    }
  })

  test('is not repeated in one plan, and stays out of production until approved', () => {
    const lesson = findVisualLesson('How compound interest works', [], true)!
    expect(findVisualLesson('Compound interest over time', [lessonSection(lesson, 'section-1', 'hi')], true)).toBeNull()
    for (const item of visualLessons) expect(findVisualLesson(item.en.title, [], false)?.visualId ?? null).toBe(item.reviewed ? item.visualId : null)
  })
})

describe('planner quality regressions', () => {
  test('prior knowledge takes priority over the model’s optional choices', () => {
    const draft = planDraft.objectives.map((item, index) => ({ ...item, optional: index > 0 }))
    const plan = buildOutline(draft, 10, 'en', 'I already know HTTP')!
    expect(plan[0].skippable).toBe(true)
    expect(plan.filter(item => item.skippable)).toHaveLength(2)
    expect(buildOutline(draft, 10, 'en', "I don't know HTTP")![0].skippable).toBe(false)
  })
  test('rejects incorrect arithmetic, duplicate valid options and reused examples', () => {
    const request = { objectiveId: 's', objectiveTitle: 'चाल से दूरी', locale: 'hi' as const }
    for (const change of [
      { correctAnswer: '25 मीटर' }, { wrongAnswers: ['0.015 km', '2 m'] },
      { explanation: 'यहाँ 5 × 3 = 20 मीटर हैं।' },
      { question: 'एक साइकिल 5 m/u की चाल से 3 सेकंड चलती है। वह कितनी दूर जाएगी?' },
      { lesson: hindiDraft.lesson + ' एक और उदाहरण है 5 m/s की चाल से 3 सेकंड चलना।' },
    ]) expect(reviewSection({ ...hindiDraft, ...change }, request)).toMatchObject({ ok: false })
  })
  test('Hindi section must return the exact protected quantities from its title', async () => {
    const req = { ...expandRequest, locale: 'hi' as const, objectiveTitle: '5 m/s की चाल' }
    const { generateSection } = await import('../src/server/sarvam/planner')
    const { transport } = provider({ ...hindiDraft, question: hindiDraft.question.replace('5 m/s', '[[T0]]') })
    expect((await generateSection(transport, req)).result).toMatchObject({ ok: true, value: { predictionQuestion: hindiDraft.question } })
    for (const replacement of ['5 m/u', '[[T1]]', '50', '']) {
      const bad = provider({ ...hindiDraft, question: hindiDraft.question.replace('5 m/s', replacement) })
      expect((await generateSection(bad.transport, req)).result).toMatchObject({ ok: false, code: 'TRANSLATION_INTEGRITY_FAILED' })
    }
  })
  test('unrelated and ambiguous titles do not mount the wrong visual', () => {
    for (const title of ['Annual health check', 'Tax slabs in Canada', 'Cell structure in Excel', 'Equivalent fractions and compound interest']) {
      expect(topicSupport(title, '').visualId).toBeNull()
      expect(findVisualLesson(title, [], true)).toBeNull()
    }
  })
})

test('distinguishes shared identifiers from copied worked examples', () => {
  expect(repeatsInputs('The router uses 192.168.1.1.', 'What if 192.168.1.1 stops responding?')).toBe(false)
  expect(repeatsInputs('Server 1 calls Server 2 and retries after 5 seconds.', 'Server 1 calls Server 2 but the reply is lost. What next?')).toBe(false)
  expect(repeatsInputs('सर्वर 1 सर्वर 2 को संदेश भेजता है।', 'सर्वर 1 को सर्वर 2 से जवाब नहीं मिला। अब क्या होगा?')).toBe(false)
  expect(repeatsInputs('Move at 3.5 m/s for 4 seconds.', 'How far in 4 seconds at 3.5 m/s?')).toBe(true)
})

test('rejected sections have traceable, private diagnostics and never include the answer key', async () => {
  const { plannerRoute } = await import('../src/server/planner/http')
  const { ExpandSectionRequestSchema } = await import('../src/learning/contracts/course')
  verdict = { answerDisclosed: true }
  for (const [draft, reason, code] of [
    [{ ...sectionDraft, lesson: 'A response can come from the saved copy in the browser.' }, 'answer_in_prompt', 'ANSWER_LEAK_DETECTED'],
    [sectionDraft, 'answer_disclosed', 'ANSWER_LEAK_DETECTED'],
    [sectionDraft, 'ambiguous_options', 'UNAVAILABLE'],
  ] as const) {
    if (reason === 'ambiguous_options') verdict = { defensibleOptions: ['option-1', 'option-2'] }
    const service = createPlannerService({ transport: provider(draft).transport, policy: policy() })
    const handler = plannerRoute(ExpandSectionRequestSchema, (_, data) => service.expand(data))
    const reply = await handler(new Request('http://localhost/api/courses/expand', { method: 'POST', body: JSON.stringify(expandRequest) }))
    expect(reply.status).toBe(422)
    const id = reply.headers.get('x-request-id')
    expect(id).toBeTruthy()
    expect(await reply.json()).toEqual({ ok: false, code, fallbackCourseId: 'system-design-lb' })
    expect(console.error).toHaveBeenCalledWith('planner request rejected', { id, status: 422, code, reason })
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(expandRequest.goal)
  }
})

test('checks calculator-backed questions and keeps simple formula tokens intact', async () => {
  const { invalidAnswer, invalidMath, protectTerms } = await import('../src/learning/plannerQuality')
  const example = lessonSection(visualLessons[0], 'q', 'en')
  function invalid(skillId: string, predictionQuestion: string, label: string) {
    return invalidAnswer({ ...example, predictionQuestion, visual: { skillId, input: {} },
      options: [{ id: 'right', label }, { id: 'wrong', label: 'None' }], correctOptionId: 'right' })
  }
  const q = 'What is the slab tax before rebates on ₹15 lakh?'
  expect(invalid('slab', q, '₹90,000')).toBe(true)
  expect(invalid('slab', q, '₹1,05,000')).toBe(false)
  const triangle = 'What is the hypotenuse of a right triangle with legs 3 m and 4 m?'
  expect(invalid('triangle', triangle, '7 m')).toBe(true)
  expect(invalid('triangle', triangle, '5 m')).toBe(false)
  expect(invalidMath('2 × 4 = 9')).toBe(true)
  expect(invalidMath('5² + 12² = 169')).toBe(false)
  expect(invalidMath('2 + 3 + 4 = 9')).toBe(false)
  const source = 'HTTP 5 m/s E=mc²'
  const tokens = protectTerms(source)
  expect(tokens.terms).toEqual(['HTTP', '5 m/s', 'E=mc²'])
  expect(tokens.restore([tokens.masked])).toEqual([source])
  expect(tokens.restore(['[[T0]] [[T2]]'])).toBeNull()
})

test('Hindi outlines reject missing protected terms and English-only objectives', async () => {
  const { generateOutline } = await import('../src/server/sarvam/planner')
  const ask = async (titles: string[]) => {
    const { transport } = provider({ canPlan: true,
      objectives: titles.map(title => ({ title, optional: false, exerciseType: 'concept_check' })) })
    return (await generateOutline(transport, { ...freshPlanRequestFixture, goal: 'HTTP कैशिंग', locale: 'hi' })).result
  }
  const rest = ['कैश में कॉपी कैसे मिलती है', 'कॉपी कब पुरानी होती है']
  expect(await ask(['[[T0]] का परिचय', ...rest])).toMatchObject({ ok: true, value: [{ title: 'HTTP का परिचय' }, {}, {}] })
  expect(await ask(['कैश का परिचय', ...rest])).toMatchObject({ ok: false })
  expect(await ask(['[[T0]] का परिचय', rest[0], 'Cache headers'])).toMatchObject({ ok: false })
})

test.each(['AUTH_REQUIRED', 'QUOTA_EXCEEDED', 'UNAVAILABLE', 'timeout'] as const)(
  'failed expansion preserves the edited outline, prior lessons and answers on %s', async code => {
    const { applyExpansion, requestSection } = await import('../src/ui/planner/api')
    const { samplePlan } = await import('../src/ui/planner/sample')
    const plan = samplePlan('en')
    plan.source = 'generated'
    const [first, target] = plan.outline
    target.title = 'Edited objective'
    target.expanded = true
    delete plan.sections[target.id]
    const choice = plan.sections[first.id].correctOptionId
    plan.progress[first.id] = { choice, lastAttempt: choice, firstAttempt: choice, hintsShown: 1 }
    const before = structuredClone(plan)
    const mock = vi.spyOn(globalThis, 'fetch')
    try {
      if (code === 'timeout') mock.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'))
      else mock.mockResolvedValueOnce(Response.json({ ok: false, code, fallbackCourseId: 'system-design-lb' }, { status: 503 }))
      const response = await requestSection({ ...expandRequest, objectiveId: target.id, objectiveTitle: target.title })
      expect(response).toMatchObject({ ok: false, code: code === 'timeout' ? 'UNAVAILABLE' : code })
      expect(applyExpansion(plan, target, response)).toEqual(before)
      expect(mock).toHaveBeenCalledTimes(1)
    } finally {
      mock.mockRestore()
    }
  },
)

describe('P_D_parallel_split planner upgrades & Inline Section Mentor', () => {
  test('generates parallel interactive-flow visual and recovers via 1 critique-driven repair retry', async () => {
    let sectionCalls = 0
    const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      const name = body.response_format.json_schema.name
      if (name === 'jigyasa_visual_router') {
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ rationale: 'system architecture', replyLanguage: 'en', visualKind: 'interactive-flow', teachingAngle: 'CDN cache lookup' }) } }],
          usage: { prompt_tokens: 120, completion_tokens: 45 },
        })
      }
      if (name === 'jigyasa_section_flow') {
        return Response.json({
          choices: [{
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                nodes: [
                  { id: 'c', kind: 'client', label: 'Browser', detail: 'Requests asset' },
                  { id: 'cdn', kind: 'cdn', label: 'CDN Edge', detail: 'Serves cached file' },
                  { id: 'orig', kind: 'server', label: 'Origin', detail: 'Fallback on miss' },
                ],
                edges: [
                  { from: 'c', to: 'cdn', label: 'GET', animated: true },
                  { from: 'cdn', to: 'orig', label: 'miss', animated: true },
                ],
                steps: [
                  { activeNodeId: 'c', caption: 'Browser asks CDN' },
                  { activeNodeId: 'cdn', caption: 'Edge checks cache' },
                ],
              }),
            },
          }],
          usage: { prompt_tokens: 150, completion_tokens: 120 },
        })
      }
      if (name === 'jigyasa_section' || name === 'jigyasa_mcq_repair') {
        sectionCalls += 1
        const payload =
          name === 'jigyasa_mcq_repair'
            ? {
                question: sectionDraft.question,
                explanation: sectionDraft.explanation,
                correctAnswer: sectionDraft.correctAnswer,
                wrongAnswers: sectionDraft.wrongAnswers,
                hints: sectionDraft.hints,
              }
            : sectionDraft
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(payload) } }],
          usage: { prompt_tokens: 300, completion_tokens: 140 },
        })
      }
      if (name === 'jigyasa_check') {
        const asked = JSON.parse(body.messages[1].content)
        const right = asked.options.find((o: { label: string }) => o.label === sectionDraft.correctAnswer)
        const rejectFirst = sectionCalls === 1
        return Response.json({
          choices: [{
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                working: rejectFirst ? 'Question could be sharper on TTL comparison.' : 'Verified cleanly: 120s < 300s.',
                isAboutTitle: true,
                lessonIsCorrect: true,
                defensibleOptions: rejectFirst ? ['option-1', 'option-2'] : [right.id],
                answerDisclosed: false,
                answer: rejectFirst ? 'unclear' : right.id,
              }),
            },
          }],
          usage: { prompt_tokens: 200, completion_tokens: 60 },
        })
      }
      throw new Error(`Unexpected schema: ${name}`)
    })

    const service = createPlannerService({ transport: createSarvamTransport({ apiKey: 'test-only', fetchImpl }), policy: policy() })
    const res = await service.expand({ ...expandRequest, goal: 'CDN edge caching', objectiveTitle: 'Cache hits and misses' })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.section.flow?.nodes).toHaveLength(3)
      expect(res.section.flow?.edges).toHaveLength(2)
      expect(sectionCalls).toBe(2) // attempt 0 rejected by check -> critique repair attempt 1 passed!
    }
  })

  test('supports Roman Hinglish outlines cleanly without failing Devanagari ratio checks', async () => {
    const { generateOutline } = await import('../src/server/sarvam/planner')
    const { transport } = provider({
      canPlan: true,
      replyLanguage: 'hinglish',
      objectives: [
        { title: 'UPI transaction flow kaise chalta hai', optional: false, exerciseType: 'concept_check' },
        { title: 'Payment fail hone par rollback mechanism', optional: false, exerciseType: 'prediction_mcq' },
        { title: 'Idempotency key se duplicate debit rokna', optional: false, exerciseType: 'concept_check' },
      ],
    })
    const out = await generateOutline(transport, {
      ...freshPlanRequestFixture,
      goal: 'UPI rollback Hinglish mein samjhao',
      locale: 'hi',
    })
    expect(out.result.ok).toBe(true)
    if (out.result.ok) expect(out.result.value).toHaveLength(3)
  })

  test('POST /api/courses/ask fails closed for guests (401) and blocks answer leaks before solved', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const guestRes = await askRoute(
      new Request('http://localhost/api/courses/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          courseGoal: 'Camera exposure',
          sectionTitle: 'Shutter speed',
          instruction: 'Longer shutter speed doubles light.',
          predictionQuestion: 'Changing 1/60s to 1/30s does what?',
          correctOptionLabel: 'Exposure doubles',
          solved: false,
          locale: 'en',
          question: 'Just tell me the answer',
          idempotencyKey: 'ask-guest-1',
        }),
      }),
    )
    expect(guestRes.status).toBe(401)
    expect(fetchSpy).not.toHaveBeenCalled()

    const { transport } = provider({
      caption: 'The exact answer is Exposure doubles because 1/30s is twice 1/60s.',
      explanation: 'Pick Exposure doubles.',
      equationLatex: null,
      isHint: false,
    })
    const handler = createSectionMentorHandler({ transport, policy: policy() })
    const guarded = await handler({
      courseGoal: 'Camera exposure',
      sectionTitle: 'Shutter speed',
      instruction: 'Longer shutter speed doubles light.',
      predictionQuestion: 'Changing 1/60s to 1/30s does what?',
      correctOptionLabel: 'Exposure doubles',
      solved: false,
      locale: 'en',
      question: 'Tell me the answer',
      idempotencyKey: 'ask-leak-1',
    })
    expect(guarded.response.ok).toBe(true)
    if (guarded.response.ok) {
      expect(guarded.response.isHint).toBe(true)
      expect(guarded.response.caption.toLowerCase()).not.toContain('exposure doubles')
    }
  })

  test('normalizeKatex converts ASCII fractions, +- and sqrt into clean KaTeX without touching valid LaTeX', async () => {
    const { normalizeKatex } = await import('../src/learning/latex')
    expect(normalizeKatex('x = {-b +- sqrt(b^2 - 4ac)}/{2a}')).toBe(
      'x = \\frac{-b \\pm  \\sqrt{b^2 - 4ac}}{2a}'.replace('\\pm  ', '\\pm '),
    )
    expect(normalizeKatex('x = (-b ± sqrt(b^2 - 4ac)) / (2a)')).toBe(
      'x = \\frac{-b \\pm  \\sqrt{b^2 - 4ac}}{2a}'.replace('\\pm  ', '\\pm '),
    )
    expect(normalizeKatex('A = P(1 + r)^n')).toBe('A = P(1 + r)^n')
  })

  test('FIX-5 courseLanguage locks Roman Hinglish cleanly and rejects Devanagari on en/hinglish courses', async () => {
    const { isInLanguage } = await import('../src/learning/planner')
    expect(isInLanguage('OS में virtual memory एक logical address है', 'en', false)).toBe(false)
    expect(isInLanguage('OS में virtual memory एक logical address है', 'en', true)).toBe(false)
    expect(isInLanguage('OS mein virtual memory logical address ko map karta hai', 'en', true)).toBe(true)

    const { generateVisualAttachment } = await import('../src/server/sarvam/planner')
    const { bodies, transport } = provider({
      nodes: [
        { id: 'n1', kind: 'input', label: 'DNS query', detail: 'Browser asks resolver' },
        { id: 'n2', kind: 'decision', label: 'TTL check', detail: 'Check remaining seconds' },
        { id: 'n3', kind: 'output', label: 'Cached IP', detail: 'Return stored IP' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'lookup', animated: true },
        { from: 'n2', to: 'n3', label: 'valid', animated: true },
      ],
      steps: [
        { activeNodeId: 'n1', caption: 'Start lookup' },
        { activeNodeId: 'n3', caption: 'Serve cached IP' },
      ],
    })
    const vis = await generateVisualAttachment(
      transport,
      {
        ...expandRequest,
        goal: 'DNS, TLS, and CDN end-to-end',
        objectiveTitle: 'DNS caching and TTL basics',
        courseLanguage: 'en',
        outlineContext: {
          titles: ['DNS caching and TTL basics', 'TLS handshake', 'CDN edge', 'End-to-end flow'],
          currentIndex: 0,
        },
      },
      { visualKind: 'interactive-flow', replyLanguage: 'en', teachingAngle: 'TTL cache lookup' },
    )
    expect(vis.flow?.nodes).toHaveLength(3)
    const sent = JSON.parse(bodies[0].messages[1].content)
    expect(sent.otherSectionsDoNotRedraw).toEqual(['TLS handshake', 'CDN edge', 'End-to-end flow'])
    expect(sent.goal).toBeUndefined()
  })

  test('Phase 3 reviewSection guards reject prompt leaks, inline A/B/C lists, and overlong truncated questions', async () => {
    const { reviewSection } = await import('../src/server/sarvam/planner')
    const base = {
      lesson: 'A wider aperture (smaller f-number like f/2) lets in more light than a narrower aperture like f/8. Doubling the area doubles light.',
      question: 'Question: You switch a lens from f/8 to f/4 in dim light. What happens to exposure?',
      explanation: 'Moving from f/8 to f/4 widens the opening, letting more light hit the sensor.',
      correctAnswer: 'More light enters the lens',
      wrongAnswers: ['Less light enters the lens', 'Light stays unchanged'],
      hints: ['Compare the opening sizes of f/8 and f/4.', 'Smaller f-numbers mean wider openings.'],
    }
    const clean = reviewSection(base, { objectiveId: 's1', objectiveTitle: 'Aperture', locale: 'en' })
    expect(clean.ok).toBe(true)
    if (clean.ok) expect(clean.value.predictionQuestion).not.toMatch(/^Question:/i)

    const leaked = reviewSection(
      { ...base, wrongAnswers: ['Less light interactive calculator widget renders beside this section', 'Unchanged'] },
      { objectiveId: 's1', objectiveTitle: 'Aperture', locale: 'en' },
    )
    expect(leaked.ok).toBe(false)

    const inlineChoices = reviewSection(
      { ...base, question: 'Which happens? (A) Brighter (B) Darker (C) Same' },
      { objectiveId: 's1', objectiveTitle: 'Aperture', locale: 'en' },
    )
    expect(inlineChoices.ok).toBe(false)

    const overlong = reviewSection(
      { ...base, question: `${'A very long scenario with extra filler words '.repeat(9)}what happens?` },
      { objectiveId: 's1', objectiveTitle: 'Aperture', locale: 'en' },
    )
    expect(overlong.ok).toBe(false)

    const midSentenceCutoff = reviewSection(
      {
        ...base,
        question:
          'A browser requests https://testsite.org/assets/logo.png. The DNS resolver returns the IP address of the nearest CDN edge server, for example 203.0.113.5. The browser then initiates a TLS handshake with that edge server. What happens next if the logo.png file is already cached at',
      },
      { objectiveId: 's1', objectiveTitle: 'CDN', locale: 'en' },
    )
    expect(midSentenceCutoff.ok).toBe(false)
  })
})
