import { reduceLessonPlayer, type LessonPlayerEvent, type LessonPlayerState } from '../../learning/player'
import { gradeDraw } from '../../learning/grading'
import { hasEdge } from '../../learning/simulation'
import type { StepView } from '../../learning/checkpoints'
import type { CanvasIntent } from '../../learning/contracts/graph'
import type { ProposedAction } from '../../learning/contracts/mentor'

export type Journey = {
  state: LessonPlayerState
  views: Record<string, StepView>
  summary: boolean
  version: number
}

export type Action =
  | LessonPlayerEvent
  | { type: 'summary' }
  | { type: 'replay' }
  | { type: 'failure'; server: 'A' | 'B' }
  | { type: 'mentorApply'; proposal: ProposedAction }

export function stage({ scene, submitted }: LessonPlayerState) {
  if (submitted) return 'feedback'
  if (scene.mode === 'learn') {
    if (!scene.online.A) return 'predict'
    if (!scene.counts.A) return 'first'
    return scene.counts.B ? 'offline' : 'second'
  }
  if (scene.mode === 'draw') {
    if (!scene.nodes.some((n) => n.id === 'B' && n.present)) return 'add'
    return gradeDraw(scene).passed ? 'verify' : 'connect'
  }
  if (!hasEdge(scene, 'lb', 'A')) return 'repair'
  return scene.eligible.A && !scene.eligible.B ? 'predict' : 'check'
}

export function allowed(state: LessonPlayerState): CanvasIntent['type'][] {
  switch (stage(state)) {
    case 'first':
    case 'second':
      return ['sendRequest']
    case 'offline':
      return ['setAvailability']
    case 'add':
      return ['addNode']
    case 'connect':
    case 'verify':
      return ['connectEdge', 'removeEdge', 'reverseEdge']
    case 'repair':
      return ['connectEdge']
    case 'check':
      return ['checkHealth']
    default:
      return []
  }
}

export function update(j: Journey, action: Action): Journey {
  let { state: s, summary } = j
  const before = s
  const steps = s.lesson.steps
  const step = steps.find((t) => t.id === s.activeStepId)!
  let { hint = false, replay = false } = j.views[step.id] ?? {}
  const send = (event: LessonPlayerEvent) => {
    s = reduceLessonPlayer(s, event)
  }
  const intent = (type: 'checkHealth' | 'sendRequest' | 'reset') =>
    send({ type: 'intent', intent: { type, sceneRevision: s.scene.revision } })

  switch (action.type) {
    case 'summary':
      if (!steps.every((t) => s.completedStepIds.includes(t.id))) return j
      summary = true
      break
    case 'goToStep': {
      const i = steps.findIndex((t) => t.id === action.stepId)
      if (i < 0 || !steps.slice(0, i).every((t) => s.completedStepIds.includes(t.id))) return j
      summary = false
      send(action)
      const saved = j.views[action.stepId]
      hint = saved?.hint ?? false
      replay = saved?.replay ?? false
      if (saved && s !== before) {
        const scene = { ...saved.scene, revision: s.scene.revision }
        s = {
          ...s,
          scene,
          submitted: saved.submitted,
          draftChoice: saved.draftChoice,
          lastTrace: saved.lastTrace,
          lastRepairScore: scene.mode === 'draw' ? gradeDraw(scene) : null,
        }
      }
      break
    }
    case 'intent':
      if (action.intent.type !== 'reset' && !allowed(s).includes(action.intent.type)) return j
      if (action.intent.type === 'setAvailability' && (action.intent.target !== 'A' || action.intent.online))
        return j
      send(action)
      if (!s.lastRejection) hint = replay = false
      break
    case 'failure':
      if (stage(s) !== 'verify') return j
      for (const target of ['A', 'B'] as const) {
        send({
          type: 'intent',
          intent: {
            type: 'setAvailability',
            target,
            online: target !== action.server,
            sceneRevision: s.scene.revision,
          },
        })
      }
      intent('checkHealth')
      intent('sendRequest')
      break
    case 'submitPrediction':
      if (stage(s) !== 'predict' || !s.draftChoice) return j
      send(action)
      hint = false
      if (!s.attempts.at(-1)?.correct) {
        // Keep the pre-check diagram until the learner asks for the guided replay.
        s = { ...s, scene: before.scene, lastTrace: before.lastTrace }
        send({ type: 'requestHint' })
        hint = true
      }
      break
    case 'replay':
      if (
        !s.submitted ||
        s.attempts.findLast((a) => a.stepId === step.id)?.correct ||
        replay ||
        s.attempts.filter((a) => a.stepId === step.id && !a.correct).length < 2
      )
        return j
      intent('checkHealth')
      intent('sendRequest')
      replay = true
      break
    case 'retryStep':
      if (!s.submitted) return j
      if (replay || s.attempts.findLast((a) => a.stepId === step.id)?.correct) send(action)
      else s = { ...s, submitted: false, draftChoice: null }
      hint = replay = false
      break
    case 'selectChoice':
      if (stage(s) !== 'predict') return j
      send(action)
      break
    case 'requestHint':
      if (hint) return j
      hint = true
      send(action)
      break
    case 'mentorApply': {
      const p = action.proposal
      if (p.sceneRevision !== s.scene.revision) return j
      if (p.type === 'setAvailability') {
        if (s.scene.mode !== 'learn') return j
        send({
          type: 'intent',
          intent: {
            type: 'setAvailability',
            target: p.target,
            online: p.online,
            sceneRevision: s.scene.revision,
          },
        })
      } else if (p.type === 'checkHealth') {
        intent('checkHealth')
      }
      if (!s.lastRejection) hint = replay = false
      break
    }
    case 'setLocale':
      send(action)
  }
  if (s === before && summary === j.summary) return j
  const { scene, draftChoice, submitted, lastTrace } = s
  return {
    state: s,
    version: j.version + 1,
    summary,
    views: { ...j.views, [s.activeStepId]: { scene, draftChoice, submitted, lastTrace, hint, replay } },
  }
}
