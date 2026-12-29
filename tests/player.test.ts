import { describe, expect, test } from 'vitest'
import { createLessonPlayerState } from '../src/learning/player'
import { guestStore, snapshot, restore } from '../src/learning/checkpoints'
import { update, stage, type Journey, type Action } from '../src/ui/player/journey'
import { BilingualLessonSchema } from '../src/learning/contracts/lesson'
import {
  GUIDED_SKILL_LESSONS,
  gradeFractionBuild,
  gradeMotionTarget,
} from '../src/learning/guided-skills'
import { validateLessonSemantic } from '../src/learning/validator'
import data from '../src/content/lessons/lb-health.json'

const lesson = BilingualLessonSchema.parse(data)
function runner() {
  let j: Journey = { state: createLessonPlayerState(lesson), version: 0, views: {}, summary: false }
  const act = (a: Action) => (j = update(j, a))
  function send() {
    act({ type: 'intent', intent: { type: 'sendRequest', sceneRevision: j.state.scene.revision } })
  }
  function predict() {
    send()
    send()
    act({
      type: 'intent',
      intent: { type: 'setAvailability', target: 'A', online: false, sceneRevision: j.state.scene.revision },
    })
  }
  const submit = () =>
    act({ type: 'submitPrediction', attemptId: 'a' + j.version, submittedAt: new Date().toISOString() })
  return {
    act,
    send,
    predict,
    submit,
    get current() {
      return j
    },
  }
}

function store() {
  const memory = new Map<string, string>()
  return guestStore({
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => memory.set(k, v),
    removeItem: (k: string) => memory.delete(k),
  })
}

describe('reviewed guest journey', () => {
  test('both languages have a solvable lesson and safe instructions', () => {
    expect(validateLessonSemantic(lesson)).toEqual({ valid: true, errors: [] })
    const bad = structuredClone(lesson)
    bad.steps[0].instruction.en = 'The correct answer is Server B'
    expect(validateLessonSemantic(bad).valid).toBe(false)
  })
  test('prevents skipping, stale actions and extra requests before prediction', () => {
    const r = runner()
    r.act({ type: 'goToStep', stepId: lesson.steps[2].id })
    expect(stage(r.current.state)).toBe('first')
    r.send()
    r.act({ type: 'intent', intent: { type: 'sendRequest', sceneRevision: 0 } })
    expect(r.current.state.scene.counts).toEqual({ A: 1, B: 0 })
    r.send()
    r.send()
    expect(r.current.state.scene.counts).toEqual({ A: 1, B: 1 })
  })
  test('wrong submissions do not disclose the route and retries preserve first result', () => {
    const r = runner()
    r.predict()
    for (let i = 0; i < 2; i++) {
      r.act({ type: 'selectChoice', choice: 'A' })
      r.submit()
      r.submit()
      expect(r.current.state.attempts).toHaveLength(i + 1)
      expect(r.current.state.scene.lastRoutedTo).toBeNull()
      r.act({ type: 'replay' })
      expect(r.current.state.scene.lastRoutedTo).toBe(i === 1 ? 'B' : null)
      r.act({ type: 'retryStep' })
    }
    r.predict()
    r.act({ type: 'selectChoice', choice: 'B' })
    r.submit()
    expect(r.current.state.firstResult).toBe('incorrect')
    expect(r.current.state.completedStepIds).toEqual([lesson.steps[0].id])
    expect(r.current.state.attempts[2].priorAttemptId).toBe(r.current.state.attempts[1].attemptId)
  })
  test('checkpoint separates draft from graded choice and rejects stale or retired data', async () => {
    const r = runner(),
      db = store()
    r.predict()
    r.act({ type: 'setLocale', locale: 'hi' })
    r.act({ type: 'selectChoice', choice: 'B' })
    for (const submitted of [false, true]) {
      if (submitted) r.submit()
      const { state, version, views, summary } = r.current
      const cp = snapshot(state, 1, version)
      expect(await db.save(cp, { views, summary })).toEqual({ ok: true })
      expect(await db.save(cp)).toEqual({ ok: false, code: 'STALE_VERSION' })
      const loaded = db.read(lesson.id)!
      expect(restore(lesson, 1, loaded)?.state).toMatchObject({
        submitted,
        locale: 'hi',
        draftChoice: 'B',
        scene: state.scene,
      })
      expect(restore(lesson, 1, { ...loaded, checkpoint: { ...cp, lessonRevision: 999 } })).toBeNull()
    }
    await db.clear(lesson.id)
    expect(await db.load(lesson.id)).toBeNull()
  })
  test('revisiting Learn preserves unfinished Draw work', () => {
    const r = runner()
    r.predict()
    r.act({ type: 'selectChoice', choice: 'B' })
    r.submit()
    const go = (i: number) => r.act({ type: 'goToStep', stepId: lesson.steps[i].id })
    go(1)
    r.act({
      type: 'intent',
      intent: { type: 'addNode', nodeId: 'B', sceneRevision: r.current.state.scene.revision },
    })
    go(0)
    expect(r.current.state.submitted).toBe(true)
    go(1)
    expect(stage(r.current.state)).toBe('connect')
  })
})

test('Hindi lesson keeps the technical labels used in the diagram', () => {
  for (const key of ['lb', 'A', 'B'] as const) {
    expect(data.nodeLabels[key].hi).toBe(data.nodeLabels[key].en)
  }
  expect(data.assumptions.hi).toContain('health check')
  expect(JSON.stringify(data)).not.toMatch(/हेल्थ चेक|लोड बैलेंसर/)
})

describe('multi-domain interactive guided lessons (Fractions & Motion)', () => {
  test('all guided skill lessons include valid bilingual EN/HI Devanagari steps and valid options', () => {
    const devanagari = /\p{Script=Devanagari}/u
    expect(GUIDED_SKILL_LESSONS.map(l => l.id)).toEqual(['fractions-visual', 'motion-speed'])
    for (const item of GUIDED_SKILL_LESSONS) {
      expect(devanagari.test(item.title.hi)).toBe(true)
      expect(devanagari.test(item.goal.hi)).toBe(true)
      expect(item.steps).toHaveLength(3)
      for (const step of item.steps) {
        expect(devanagari.test(step.title.hi)).toBe(true)
        expect(devanagari.test(step.instruction.hi)).toBe(true)
        expect(devanagari.test(step.hint.hi)).toBe(true)
        if (step.prediction) {
          expect(step.prediction.options.some(o => o.id === step.prediction!.correct)).toBe(true)
          expect(devanagari.test(step.prediction.question.hi)).toBe(true)
          expect(devanagari.test(step.prediction.explanation.hi)).toBe(true)
        }
      }
    }
  })

  test('deterministic fraction & motion build graders score exact, short, and overshoot states', () => {
    expect(gradeFractionBuild(2, 3, 2, 4)).toMatchObject({ passed: true, delta: 0, targetNumerator: 4, targetDenominator: 6 })
    expect(gradeFractionBuild(2, 3, 2, 3)).toMatchObject({ passed: false, delta: -1 })
    expect(gradeFractionBuild(2, 3, 2, 5)).toMatchObject({ passed: false, delta: 1 })

    expect(gradeMotionTarget(36, 'km/h', 6, 60)).toMatchObject({ passed: true, speedMs: 10, distanceMeters: 60, deltaMeters: 0 })
    expect(gradeMotionTarget(54, 'km/h', 4, 60)).toMatchObject({ passed: true, speedMs: 15, distanceMeters: 60, deltaMeters: 0 })
    expect(gradeMotionTarget(36, 'km/h', 3, 60)).toMatchObject({ passed: false, distanceMeters: 30, deltaMeters: -30 })
    expect(gradeMotionTarget(72, 'km/h', 4, 60)).toMatchObject({ passed: false, distanceMeters: 80, deltaMeters: 20 })
  })
})
