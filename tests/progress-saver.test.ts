import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { claimGuestProgress, guestStore, learnerStore, snapshot } from '../src/learning/checkpoints'
import { createLessonPlayerState } from '../src/learning/player'
import { createProgressSaver, flushAllProgress, type SaveStatus } from '../src/ui/progressSaver'
import { BilingualLessonSchema } from '../src/learning/contracts/lesson'
import data from '../src/content/lessons/lb-health.json'

const lesson = BilingualLessonSchema.parse(data)
const checkpoint = (version: number) => snapshot(createLessonPlayerState(lesson), 1, version)
const memory = () => {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  }
}

describe('progress on a shared device', () => {
  test('guest progress goes to the first learner only', async () => {
    const storage = memory()
    await guestStore(storage).save(checkpoint(3), { views: {}, summary: false })
    claimGuestProgress(storage, 'asha', lesson.id)
    expect(learnerStore(storage, 'asha').read(lesson.id)?.checkpoint.checkpointVersion).toBe(3)
    claimGuestProgress(storage, 'ravi', lesson.id)
    expect(learnerStore(storage, 'ravi').read(lesson.id)).toBeNull()
    expect(learnerStore(storage, null).read(lesson.id)).toBeNull()
  })

  test('newer account progress on this device survives an older guest copy', async () => {
    const storage = memory()
    await guestStore(storage).save({ ...checkpoint(1), updatedAt: '2026-12-28T00:00:00.000Z' }, { views: {}, summary: false })
    await learnerStore(storage, 'asha').save({ ...checkpoint(9), updatedAt: '2026-12-29T00:00:00.000Z' })
    claimGuestProgress(storage, 'asha', lesson.id)
    expect(learnerStore(storage, 'asha').read(lesson.id)?.checkpoint.checkpointVersion).toBe(9)
    expect(guestStore(storage).read(lesson.id)).toBeNull()
  })
})

describe('saving to the account', () => {
  const page = new EventTarget()
  const statuses: SaveStatus[] = []
  let replies: number[] = []
  const sent = vi.fn(async (_url: string, _init: RequestInit) => {
    const status = replies.shift() ?? 200
    if (status === 0) throw new TypeError('offline')
    return new Response('{}', { status })
  })
  const body = (call: number) => JSON.parse(String(sent.mock.calls[call][1].body))
  const make = () => createProgressSaver({ url: '/save', method: 'PUT', delayMs: 400, onStatus: s => statuses.push(s) })

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('window', page)
    vi.stubGlobal('fetch', sent)
    statuses.length = 0
    replies = []
    sent.mockClear()
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  test('closing the page sends the last answer at once', () => {
    const saver = make()
    saver.save({ progress: 1 })
    expect(sent).not.toHaveBeenCalled()
    page.dispatchEvent(new Event('pagehide'))
    expect(sent).toHaveBeenCalledTimes(1)
    expect(sent.mock.calls[0][1].keepalive).toBe(true)
    saver.close()
  })

  test('leaving the screen sends the last answer', async () => {
    const saver = make()
    saver.save({ progress: 1 })
    saver.close()
    expect(sent).toHaveBeenCalledTimes(1)
  })

  test('sign-out waits for unsaved work', async () => {
    const saver = make()
    saver.save({ progress: 1 })
    await flushAllProgress()
    expect(statuses).toEqual(['saved'])
    saver.close()
  })

  test('a failure is reported and retried with the newest values', async () => {
    replies = [503, 0, 200]
    const saver = make()
    saver.save({ outline: 'a', progress: 1 })
    await vi.advanceTimersByTimeAsync(400)
    expect(statuses).toEqual(['failed'])
    await vi.advanceTimersByTimeAsync(2_000)
    saver.save({ progress: 2 })
    await vi.advanceTimersByTimeAsync(400)
    expect(body(2)).toEqual({ outline: 'a', progress: 2 })
    expect(statuses.at(-1)).toBe('saved')
    saver.close()
  })

  test('refused saves are not retried, and conflicts are named', async () => {
    replies = [401, 409]
    const saver = make()
    saver.save({ progress: 1 })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(sent).toHaveBeenCalledTimes(1)
    await saver.flush()
    expect(statuses).toEqual(['failed', 'conflict'])
    saver.close()
  })
})
