import type { AudioCacheKey, SpeechAudioPayload } from '../../learning/contracts/speech.ts'

/** Reviewed, non-personal clips anyone may replay. Add one only after a listening review. */
export interface PublishedClip {
  key: AudioCacheKey & { scope: 'public' }
  audio: SpeechAudioPayload
}
export const publishedClips: readonly PublishedClip[] = []

export function cacheId({ text, model, voice, locale, dictRevision, scope }: AudioCacheKey): string {
  return JSON.stringify([scope, model, voice, locale, dictRevision, text])
}

/** Owner-scoped replay store. A shared store can replace the in-memory one without changing callers. */
export interface PrivateAudioCache {
  get(userId: string, key: AudioCacheKey): Promise<SpeechAudioPayload | null>
  set(userId: string, key: AudioCacheKey, audio: SpeechAudioPayload): Promise<void>
}

/** Lasts for one server instance and drops the least recently used clip when full. */
export function createMemoryAudioCache(maxClips = 50): PrivateAudioCache {
  const clips = new Map<string, SpeechAudioPayload>()
  const idFor = (userId: string, key: AudioCacheKey) => JSON.stringify([userId, cacheId(key)])
  return {
    async get(userId, key) {
      const id = idFor(userId, key)
      const audio = clips.get(id)
      if (!audio) return null
      clips.delete(id)
      clips.set(id, audio)
      return audio
    },
    async set(userId, key, audio) {
      clips.set(idFor(userId, key), audio)
      if (clips.size > maxClips) clips.delete(clips.keys().next().value!)
    },
  }
}
