import { z } from 'zod'
import {
  CheckpointV1Schema,
  type BilingualLesson,
  type CheckpointV1,
  type ProgressStore,
} from './contracts/lesson'
import { TraceEventSchema, GraphSceneSchema } from './contracts/graph'
import { AnswerChoiceSchema } from './contracts/common'
import { gradeDraw } from './grading'
import { createLessonPlayerState, type LessonPlayerState } from './player'

// Keep the public checkpoint portable. Local view state distinguishes a new
// draft from a submitted choice, even when the same answer is selected twice.
const view = z.strictObject({
  scene: GraphSceneSchema,
  draftChoice: AnswerChoiceSchema.nullable(),
  submitted: z.boolean(),
  lastTrace: TraceEventSchema.nullable(),
  hint: z.boolean(),
  replay: z.boolean(),
})
export type StepView = z.infer<typeof view>
const details = z.strictObject({
  views: z.record(z.string(), view),
  summary: z.boolean(),
})
type Details = z.infer<typeof details>
const record = z.strictObject({ checkpoint: CheckpointV1Schema, details })
const key = (id: string) => 'jigyasa.progress.v1.' + id
type LocalStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function read(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, id: string) {
  const raw = storage.getItem(key(id))
  if (raw === null) return null
  const parsed = JSON.parse(raw)
  if (parsed?.checkpoint) return record.parse(parsed)
  return { checkpoint: CheckpointV1Schema.parse(parsed), details: undefined }
}

/** Keeps each account's progress apart on a shared device. Without an owner, it holds guest progress. */
export function learnerStore(storage: LocalStorage, ownerId: string | null) {
  if (!ownerId) return guestStore(storage)
  const own = (name: string) => `${name}.u.${ownerId}`
  return guestStore({
    getItem: name => storage.getItem(own(name)),
    setItem: (name, value) => storage.setItem(own(name), value),
    removeItem: name => storage.removeItem(own(name)),
  })
}

/**
 * Moves guest progress to the learner who signs in, so the next account never receives it.
 * The account's own copy stays when it is newer.
 */
export function claimGuestProgress(storage: LocalStorage, ownerId: string, id: string) {
  const guest = storage.getItem(key(id))
  if (guest === null) return
  const own = learnerStore(storage, ownerId)
  let keepOwn = false
  try {
    const mine = own.read(id)
    const theirs = guestStore(storage).read(id)
    keepOwn = !!mine && !!theirs && mine.checkpoint.updatedAt >= theirs.checkpoint.updatedAt
  } catch {
    // An unreadable copy is moved as it is, so the lesson can explain the problem.
    keepOwn = storage.getItem(`${key(id)}.u.${ownerId}`) !== null
  }
  if (!keepOwn) storage.setItem(`${key(id)}.u.${ownerId}`, guest)
  storage.removeItem(key(id))
}

export function guestStore(storage: LocalStorage): ProgressStore & {
  read(id: string): ReturnType<typeof read>
  save(checkpoint: CheckpointV1, extra: Details): ReturnType<ProgressStore['save']>
} {
  return {
    read: (id) => read(storage, id),
    async load(id) {
      return read(storage, id)?.checkpoint ?? null
    },
    async save(value, extra?: Details) {
      try {
        const checkpoint = CheckpointV1Schema.parse(value)
        const current = read(storage, checkpoint.lessonId)?.checkpoint
        if (current && current.checkpointVersion >= checkpoint.checkpointVersion) {
          return { ok: false, code: 'STALE_VERSION' } as const
        }
        const data = extra ? record.parse({ checkpoint, details: extra }) : checkpoint
        storage.setItem(key(checkpoint.lessonId), JSON.stringify(data))
        return { ok: true } as const
      } catch {
        return { ok: false, code: 'STORAGE_ERROR' } as const
      }
    },
    async clear(id) {
      storage.removeItem(key(id))
    },
  }
}

export function snapshot(
  state: LessonPlayerState,
  courseRevision: number,
  checkpointVersion: number,
): CheckpointV1 {
  const {
    lesson,
    locale,
    activeStepId,
    scene,
    draftChoice,
    attempts,
    firstResult,
    hintsUsed,
    completedStepIds,
  } = state
  return {
    schemaVersion: 1,
    courseId: lesson.courseId,
    courseRevision,
    lessonId: lesson.id,
    lessonRevision: lesson.revision,
    locale,
    activeStepId,
    scene,
    draftChoice,
    attempts,
    firstResult,
    hintsUsed,
    completedStepIds,
    checkpointVersion,
    updatedAt: new Date().toISOString(),
  }
}

export function restore(
  lesson: BilingualLesson,
  revision: number,
  saved: NonNullable<ReturnType<typeof read>>,
) {
  const { checkpoint: cp, details } = saved
  const step = lesson.steps.find((s) => s.id === cp.activeStepId)
  if (
    !step ||
    cp.courseRevision !== revision ||
    cp.lessonRevision !== lesson.revision ||
    cp.courseId !== lesson.courseId ||
    cp.lessonId !== lesson.id ||
    cp.scene.mode !== step.mode ||
    cp.completedStepIds.some((id) => !lesson.steps.some((s) => s.id === id))
  )
    return null
  const completed = new Set(cp.completedStepIds)
  if (
    completed.size !== cp.completedStepIds.length ||
    lesson.steps.slice(0, lesson.steps.indexOf(step)).some((t) => !completed.has(t.id)) ||
    (details?.summary && completed.size !== lesson.steps.length)
  )
    return null
  for (const [id, savedView] of Object.entries(details?.views ?? {})) {
    const owner = lesson.steps.find((t) => t.id === id)
    if (!owner || owner.mode !== savedView.scene.mode || savedView.scene.revision > cp.scene.revision)
      return null
    if (
      savedView.submitted &&
      (!owner.prediction ||
        !savedView.draftChoice ||
        cp.attempts.findLast((a) => a.stepId === id)?.choice !== savedView.draftChoice)
    )
      return null
  }
  const last = cp.attempts.findLast((a) => a.stepId === step.id)
  const current = details?.views[step.id]
  const submitted = current?.submitted ?? (!!last && last.choice === cp.draftChoice)
  if (submitted && (!last || last.choice !== cp.draftChoice)) return null
  const state: LessonPlayerState = {
    ...createLessonPlayerState(lesson, step.id, cp.locale),
    scene: cp.scene,
    draftChoice: cp.draftChoice,
    submitted,
    attempts: cp.attempts,
    firstResult: cp.firstResult,
    hintsUsed: cp.hintsUsed,
    completedStepIds: cp.completedStepIds,
    lastTrace: current?.lastTrace ?? null,
    lastRepairScore: step.mode === 'draw' ? gradeDraw(cp.scene) : null,
  }
  return {
    state,
    views: details?.views ?? {},
    summary: details?.summary ?? false,
    version: cp.checkpointVersion,
  }
}
