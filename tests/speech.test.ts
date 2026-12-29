import { afterEach, describe, expect, test, vi } from 'vitest'
import { POST as synthesizeRoute } from '../src/app/api/speech/synthesize/route'
import { POST as transcribeRoute } from '../src/app/api/speech/transcribe/route'
import {
  MAX_WAV_AUDIO_BYTES,
  SpeechSynthesizeResponseSchema,
  SpeechTranscribeResponseSchema,
  type AudioCacheKey,
} from '../src/learning/contracts/speech'
import { createDevEvalPolicy, type PaidGatePolicy } from '../src/server/policy/gateway'
import { createSarvamTransport } from '../src/server/sarvam/transport'
import { synthesizeSpeech, transcribeAudio, TTS_MODEL, TTS_VOICE } from '../src/server/sarvam/speech'
import { createMemoryAudioCache } from '../src/server/speech/cache'
import { measureDurationSec } from '../src/server/speech/duration'
import { runSpeechEval } from '../src/server/speech/eval'
import { findTerms, glossaryForLesson, selectKeyterms } from '../src/server/speech/glossary'
import { createSynthesizer } from '../src/server/speech/synthesize'
import { isUncertain, transcribe } from '../src/server/speech/transcribe'

const bytes = (...parts: (string | number[] | Uint8Array)[]) =>
  new Uint8Array(parts.flatMap(part => typeof part === 'string' ? [...part].map(c => c.charCodeAt(0)) : [...part]))
const u32 = (n: number) => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255]
const u16 = (n: number) => [n >>> 8 & 255, n & 255]

function wav(seconds: number) {
  const size = Math.round(seconds * 8000) * 2
  const le = (n: number) => u32(n).reverse()
  return bytes('RIFF', le(36 + size), 'WAVEfmt ', le(16), [1, 0, 1, 0], le(8000), le(16000), [2, 0, 16, 0], 'data', le(size), new Uint8Array(size))
}

/** Like a live MediaRecorder file: unknown segment and cluster sizes, no declared duration. */
function webm(seconds: number, frameMs = 60) {
  const clusters: number[] = []
  for (let start = 0; start < seconds * 1000; start += 6000) {
    clusters.push(0x1f, 0x43, 0xb6, 0x75, 0xff, 0xe7, 0x84, ...u32(start))
    for (let t = start; t < Math.min(start + 6000, seconds * 1000); t += frameMs) clusters.push(0xa3, 0x85, 0x81, ...u16(t - start), 0x80, 1)
  }
  return bytes([0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 1], [0x18, 0x53, 0x80, 0x67, 1, 255, 255, 255, 255, 255, 255, 255], clusters)
}

const box = (type: string, ...parts: (string | number[] | Uint8Array)[]) => {
  const body = bytes(...parts)
  return bytes(u32(body.length + 8), type, body)
}
/** Fragmented recording: zero movie duration, timing only in moof boxes. */
function mp4(seconds: number) {
  const header = [...u32(0), ...u32(0), ...u32(0), ...u32(1000), ...u32(0)]
  const moov = box('moov', box('mvhd', header), box('trak', box('mdia', box('mdhd', header))),
    box('mvex', box('trex', [...u32(0), ...u32(1), ...u32(1), ...u32(20), ...u32(0), ...u32(0)])))
  const fragments = Array.from({ length: seconds }, (_, i) => bytes(
    box('moof', box('traf', box('tfhd', u32(0), u32(1)), box('tfdt', u32(0), u32(i * 1000)), box('trun', u32(0), u32(50)))),
    box('mdat', [1, 2, 3])))
  return bytes(box('ftyp', 'isom', u32(0)), moov, ...fragments)
}

const base64 = (clip: Uint8Array) => Buffer.from(clip).toString('base64')

function provider(reply: () => Response | Promise<Response>) {
  const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => reply())
  return { fetchImpl, transport: createSarvamTransport({ apiKey: 'synthetic', fetchImpl }) }
}
const heard = (transcript: string, extra: object = { language_code: 'hi-IN' }) => provider(() => Response.json({ transcript, ...extra }))
const spoken = () => provider(() => Response.json({ audios: [base64(wav(1))] }))
const signedIn = (userId = 'learner-1') => createDevEvalPolicy({ maxCalls: 20, maxInr: 20, userId })
const question = (patch: object = {}) =>
  ({ bytes: webm(3), language: 'hi-IN' as const, lessonId: 'lb-health', idempotencyKey: 'q1', ...patch })
const script = (patch: object = {}) => ({
  text: 'Server A बंद है।', locale: 'hi-IN' as const, lessonId: 'lb-health', scriptRevision: 'v1', idempotencyKey: 's1', ...patch,
})

afterEach(() => vi.restoreAllMocks())
const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {})

describe('audio checks before any provider call', () => {
  test('measures WAV, live WebM and fragmented MP4', () => {
    expect(measureDurationSec(wav(1.5), 'wav')).toBe(1.5)
    expect(measureDurationSec(webm(14.4), 'webm')).toBeCloseTo(14.4, 1)
    expect(measureDurationSec(mp4(7), 'mp4')).toBe(7)
  })

  test.each([
    ['empty', new Uint8Array(), 'UNSUPPORTED_MEDIA'],
    ['unknown format', bytes('not an audio file'), 'UNSUPPORTED_MEDIA'],
    ['invalid PCM byte rate', wav(1).fill(0, 28, 32), 'UNSUPPORTED_MEDIA'],
    ['short WAV format', wav(1).fill(0, 16, 20), 'UNSUPPORTED_MEDIA'],
    ['inconsistent RIFF size', wav(1).fill(0, 4, 8), 'UNSUPPORTED_MEDIA'],
    ['invalid WebM track', webm(1).fill(0, -5, -4), 'UNSUPPORTED_MEDIA'],
    ['oversized MP4', bytes(mp4(1), new Uint8Array(512 * 1024)), 'AUDIO_TOO_LARGE'],
    ['truncated WAV', wav(2).slice(0, 900), 'UNSUPPORTED_MEDIA'],
    ['truncated WebM', webm(2).slice(0, -1), 'UNSUPPORTED_MEDIA'],
    ['truncated MP4', mp4(2).slice(0, -1), 'UNSUPPORTED_MEDIA'],
    ['WebM header only', webm(0), 'UNSUPPORTED_MEDIA'],
    ['oversized WebM', bytes(webm(1), new Uint8Array(512 * 1024)), 'AUDIO_TOO_LARGE'],
    ['oversized WAV', wav(MAX_WAV_AUDIO_BYTES / 16000 + 1), 'AUDIO_TOO_LARGE'],
    ['16 s WAV', wav(16), 'AUDIO_TOO_LONG'],
    ['16 s WebM', webm(16), 'AUDIO_TOO_LONG'],
    ['16 s MP4', mp4(16), 'AUDIO_TOO_LONG'],
  ])('%s is rejected with 0 calls', async (_name, clip, code) => {
    const { fetchImpl, transport } = heard('unused')
    const policy = signedIn()
    expect(await transcribe(question({ bytes: clip }), { transport, policy })).toEqual({ ok: false, code, fallback: 'typed_input' })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(policy.stats().calls).toBe(0)
  })
})

describe('transcription', () => {
  test('sends the Saaras v4 request once and keeps negation untouched', async () => {
    const { fetchImpl, transport } = heard('Server A down मत करो')
    const reply = await transcribe(question({ focus: ['health check', 'my phone number'] }), { transport, policy: signedIn() })
    expect(SpeechTranscribeResponseSchema.parse(reply)).toMatchObject({
      ok: true, transcript: 'Server A down मत करो', detectedLanguage: 'codemix', uncertain: false, matchedTerms: ['Server A'],
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const form = fetchImpl.mock.calls[0][1]!.body as FormData
    expect(form.get('model')).toBe('saaras:v4')
    expect(form.get('mode')).toBe('codemix')
    expect(form.get('language_code')).toBe('hi-IN')
    expect((form.get('file') as File).type).toBe('audio/webm')
    expect(form.getAll('keyterms')).toHaveLength(1)
    const keyterms = JSON.parse(form.get('keyterms') as string)
    expect(keyterms[0]).toBe('health check')
    expect(keyterms).not.toContain('my phone number')
    expect(new Set(keyterms).size).toBe(keyterms.length)
    expect(keyterms.length).toBeGreaterThanOrEqual(5)
    expect(keyterms.length).toBeLessThanOrEqual(10)
  })

  test('passes Auto through and flags unclear speech', async () => {
    const { fetchImpl, transport } = heard('server down', { language_code: 'en-IN', language_probability: 0.4 })
    const reply = await transcribe(question({ language: 'unknown' }), { transport, policy: signedIn() })
    expect(reply).toMatchObject({ ok: true, uncertain: true, detectedLanguage: 'en-IN' })
    expect((fetchImpl.mock.calls[0][1]!.body as FormData).get('language_code')).toBe('unknown')
    const sure = { languageCode: 'hi-IN', languageProbability: null }
    expect(isUncertain({ ...sure, transcript: 'Server A ya B down karo?' })).toBe(true)
    expect(isUncertain({ ...sure, transcript: 'सर्वर बी या सर्वर ए' })).toBe(true)
    expect(isUncertain({ ...sure, transcript: 'Server A down hua toh B chalega?' })).toBe(false)
    expect(isUncertain({ ...sure, transcript: 'hello', languageCode: 'unknown' })).toBe(true)
    expect(isUncertain({ transcript: 'hello', languageCode: null, languageProbability: null })).toBe(true)
    // All 11 Indian languages + open Course Studio / Sandbox surfaces are accepted cleanly.
    const tamil = heard('சர்வர் பி அடுத்த கோரிக்கையை ஏற்கும்', { language_code: 'ta-IN', language_probability: 0.92 })
    const tamilReply = await transcribe(
      question({ language: 'ta-IN', lessonId: 'custom-course' }),
      { transport: tamil.transport, policy: signedIn() },
    )
    expect(tamilReply).toMatchObject({ ok: true, detectedLanguage: 'ta-IN', uncertain: false, matchedTerms: [] })
  })

  test('an empty transcript is billed once and not retried', async () => {
    const { fetchImpl, transport } = heard('  ')
    const policy = signedIn()
    expect(await transcribe(question(), { transport, policy })).toMatchObject({ ok: false, code: 'EMPTY_TRANSCRIPT' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(policy.stats().settled).toBe(1)
  })

  test('429, timeout and malformed replies fail once without logging content', async () => {
    const log = quiet()
    for (const reply of [
      () => new Response('private words', { status: 429 }),
      () => Promise.reject(new DOMException('private words', 'TimeoutError')),
      () => new Response('private words'),
    ]) {
      const { fetchImpl, transport } = provider(reply)
      expect(await transcribe(question(), { transport, policy: signedIn() })).toMatchObject({ ok: false, code: 'UNAVAILABLE' })
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
    expect(log.mock.calls.flat().join()).not.toContain('private words')
  })

  test('guests, a spent budget and a repeated submission add 0 calls', async () => {
    const { fetchImpl, transport } = heard('Server A')
    expect(await transcribe(question(), { transport })).toMatchObject({ code: 'AUTH_REQUIRED' })
    const spent = createDevEvalPolicy({ maxCalls: 1, maxInr: 0.01 })
    expect(await transcribe(question(), { transport, policy: spent })).toMatchObject({ code: 'QUOTA_EXCEEDED' })
    expect(fetchImpl).not.toHaveBeenCalled()
    const policy = signedIn()
    await transcribe(question(), { transport, policy })
    expect(await transcribe(question(), { transport, policy })).toMatchObject({ ok: false, code: 'UNAVAILABLE' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  test('rejects invalid keyterms before dispatch', async () => {
    const { fetchImpl, transport } = heard('unused')
    const clip = { bytes: wav(1), container: 'wav' as const, durationSec: 1, language: 'hi-IN' as const }
    await expect(transcribeAudio(transport, { ...clip, keyterms: ['x'.repeat(65)] })).rejects.toThrow('keyterms')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('glossary', () => {
  const glossary = glossaryForLesson('lb-health')!
  test('covers the agreed terms and finds Hindi variants on word boundaries', () => {
    expect(glossary.terms.map(term => term.canonical).sort())
      .toEqual(['DNS', 'Server A', 'Server B', 'VPS', 'health check', 'load balancer', 'round robin'])
    expect(selectKeyterms(glossary, 'lb-health').slice(0, 2)).toEqual(['Server A', 'Server B'])
    expect(findTerms(glossary, 'VPS पे लोड बैलेंसर कैसे लगाएँ?')).toEqual(['load balancer', 'VPS'])
    expect(findTerms(glossary, 'VPC और server apna')).toEqual([])
    expect(findTerms(glossary, 'सर्वर एक')).toEqual([])
  })
  test('an unknown lesson has no glossary', () => expect(glossaryForLesson('other')).toBeNull())
})

describe('synthesis and replay', () => {
  test('replays the same clip with 0 calls and separates locales', async () => {
    const { fetchImpl, transport } = spoken()
    const synthesize = createSynthesizer({ transport, policy: signedIn() })
    const first = SpeechSynthesizeResponseSchema.parse(await synthesize(script()))
    expect(first).toMatchObject({ ok: true, cacheHit: false, paidCalls: 1, scope: 'private', dictRevision: 'lb-dict-v1' })
    expect(JSON.parse(fetchImpl.mock.calls[0][1]!.body as string)).toEqual({
      model: 'bulbul:v4-flash', text: script().text, speaker: TTS_VOICE, language_code: 'hi-IN', output_audio_codec: 'wav',
    })
    expect(await synthesize(script({ idempotencyKey: 's2' }))).toMatchObject({ ok: true, cacheHit: true, paidCalls: 0 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    await synthesize(script({ idempotencyKey: 's3', locale: 'en-IN' }))
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    // Switching voice preset selects the allowlisted male Bulbul v4 Flash speaker and caches separately.
    await synthesize(script({ idempotencyKey: 's4', voice: 'shubh' }))
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(JSON.parse(fetchImpl.mock.calls[2][1]!.body as string)).toMatchObject({
      model: 'bulbul:v4-flash',
      speaker: 'shubh_enhi_companion',
      language_code: 'hi-IN',
    })
  })

  test('never replays one learner’s clip to another learner or a guest', async () => {
    const { fetchImpl, transport } = spoken()
    const cache = createMemoryAudioCache()
    const as = (policy?: PaidGatePolicy) => createSynthesizer({ transport, cache, policy })
    await as(signedIn('one'))(script())
    expect(await as(signedIn('two'))(script())).toMatchObject({ ok: true, cacheHit: false })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(await as()(script())).toMatchObject({ ok: false, code: 'AUTH_REQUIRED' })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  test('guests can replay a published clip, and a changed dictionary misses it', async () => {
    const { fetchImpl, transport } = spoken()
    const key: AudioCacheKey & { scope: 'public' } = {
      text: script().text, model: TTS_MODEL, voice: TTS_VOICE, locale: 'hi-IN', dictRevision: 'lb-dict-v1', scope: 'public',
    }
    const audio = { delivery: 'url' as const, audioUrl: '/audio/a.wav', mimeType: 'audio/wav' as const }
    expect(await createSynthesizer({ transport, published: [{ key, audio }] })(script()))
      .toEqual({ ok: true, audio, cacheHit: true, paidCalls: 0, scope: 'public', dictRevision: 'lb-dict-v1' })
    const old = { key: { ...key, dictRevision: 'lb-dict-v0' }, audio }
    expect(await createSynthesizer({ transport, published: [old] })(script())).toMatchObject({ code: 'AUTH_REQUIRED' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  test('simultaneous clicks share one call, including a failure', async () => {
    quiet()
    const good = spoken()
    const synthesize = createSynthesizer({ transport: good.transport, policy: signedIn() })
    const replies = await Promise.all(['a', 'b', 'c'].map(idempotencyKey => synthesize(script({ idempotencyKey }))))
    expect(replies.map(reply => reply.ok && reply.paidCalls)).toEqual([1, 0, 0])
    expect(good.fetchImpl).toHaveBeenCalledTimes(1)

    const bad = provider(() => new Response('', { status: 429 }))
    // Learner-made courses have no glossary, but an unknown lesson is still refused.
    expect(await synthesize(script({ lessonId: 'custom-course', text: 'Interest joins your balance.' }))).toMatchObject({ ok: true, dictRevision: 'none' })
    expect(await synthesize(script({ lessonId: 'unknown' }))).toMatchObject({ ok: false, code: 'UNAVAILABLE' })
    const failing = createSynthesizer({ transport: bad.transport, policy: signedIn() })
    const failures = await Promise.all(['a', 'b'].map(idempotencyKey => failing(script({ idempotencyKey }))))
    expect(failures).toEqual(Array(2).fill({ ok: false, code: 'UNAVAILABLE', fallback: 'device_voice' }))
    expect(bad.fetchImpl).toHaveBeenCalledTimes(1)
    await failing(script({ idempotencyKey: 'c' }))
    expect(bad.fetchImpl).toHaveBeenCalledTimes(2)
  })

  test('does not cache an unusable reply', async () => {
    const { fetchImpl, transport } = provider(() => Response.json({ audios: ['bm90IGF1ZGlv'] }))
    const synthesize = createSynthesizer({ transport, policy: signedIn() })
    expect(await synthesize(script())).toMatchObject({ ok: false, code: 'UNAVAILABLE' })
    await synthesize(script({ idempotencyKey: 's2' }))
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  test('sends a dictionary only when its ID is valid, and never sends Auto', async () => {
    const { fetchImpl, transport } = spoken()
    const key: AudioCacheKey = { text: 'A', model: TTS_MODEL, voice: TTS_VOICE, locale: 'hi-IN', dictRevision: 'v1', scope: 'private' }
    await synthesizeSpeech(transport, key, 'p_0123abcd')
    expect(JSON.parse(fetchImpl.mock.calls[0][1]!.body as string).dict_id).toBe('p_0123abcd')
    await expect(synthesizeSpeech(transport, key, 'other')).rejects.toThrow('dictionary')
    await expect(synthesizeSpeech(transport, { ...key, locale: 'unknown' as 'hi-IN' })).rejects.toThrow()
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  test('the memory cache drops the least recently used clip', async () => {
    const cache = createMemoryAudioCache(2)
    const key = (text: string): AudioCacheKey =>
      ({ text, model: TTS_MODEL, voice: TTS_VOICE, locale: 'hi-IN', dictRevision: 'v1', scope: 'private' })
    const audio = { delivery: 'inline' as const, audioBase64: 'AA==', mimeType: 'audio/wav' as const }
    await cache.set('u', key('a'), audio)
    await cache.set('u', key('b'), audio)
    await cache.get('u', key('a'))
    await cache.set('u', key('c'), audio)
    expect(await cache.get('u', key('a'))).toEqual(audio)
    expect(await cache.get('u', key('b'))).toBeNull()
  })
})

describe('HTTP routes stay closed', () => {
  const upload = (fields: Record<string, string | Blob>) => {
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.set(name, value)
    return transcribeRoute(new Request('http://localhost/api/speech/transcribe', { method: 'POST', body: form }))
  }
  const say = (body: unknown) => synthesizeRoute(new Request('http://localhost/api/speech/synthesize', {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
  }))
  const fields = { file: new Blob([wav(1)]), language: 'hi-IN', lessonId: 'lb-health', idempotencyKey: 'q1' }

  test('valid guest requests need sign-in, and bad ones explain the fallback, with 0 calls', async () => {
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'))
    const cases: [Response, number, string][] = [
      [await upload(fields), 401, 'AUTH_REQUIRED'],
      [await upload({ ...fields, file: new Blob(['text']) }), 415, 'UNSUPPORTED_MEDIA'],
      [await upload({ ...fields, file: new Blob([wav(16)]) }), 413, 'AUDIO_TOO_LONG'],
      [await transcribeRoute(new Request('http://localhost/', { method: 'POST', body: new Uint8Array(3 * 1024 * 1024) })), 413, 'AUDIO_TOO_LARGE'],
      [await upload({ ...fields, language: 'fr-FR' }), 400, 'UNAVAILABLE'],
      [await transcribeRoute(new Request('http://localhost/', { method: 'POST', body: 'x' })), 400, 'UNAVAILABLE'],
      [await say(script()), 401, 'AUTH_REQUIRED'],
      [await say(script({ locale: 'unknown' })), 400, 'UNAVAILABLE'],
      [await say(script({ text: 'x'.repeat(301) })), 413, 'SCRIPT_TOO_LONG'],
      [await say('x'.repeat(20_000)), 413, 'SCRIPT_TOO_LONG'],
      [await say('{'), 400, 'UNAVAILABLE'],
    ]
    for (const [response, status, code] of cases) {
      expect(response.status).toBe(status)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      expect(await response.json()).toMatchObject({ ok: false, code })
    }
    expect(network).not.toHaveBeenCalled()
  })
})

describe('evaluation runner', () => {
  test('compares three variants per clip and returns no transcripts', async () => {
    const { fetchImpl, transport } = heard('Server A down मत करो')
    const policy = signedIn()
    const rows = await runSpeechEval([
      { id: 'keep-a', bytes: wav(1), expectedTerms: ['Server A'], negated: true },
      { id: 'control', bytes: wav(1), expectedTerms: [], negated: false },
    ], { transport, policy })
    expect(fetchImpl).toHaveBeenCalledTimes(6)
    expect(rows[0]).toMatchObject({ termsFound: '1/1', falseInsertions: 0, negationKept: true })
    expect(rows[3]).toMatchObject({ termsFound: '0/0', falseInsertions: 1, negationKept: null })
    expect((fetchImpl.mock.calls[1][1]!.body as FormData).has('keyterms')).toBe(false)
    expect(JSON.stringify(rows)).not.toContain('मत')
  })
  test('full comparison reports swapped servers and sends Auto without hints', async () => {
    const { fetchImpl, transport } = heard('Server B')
    const rows = await runSpeechEval([
      { id: 'a', bytes: mp4(1), expectedTerms: ['Server A'], negated: false },
    ], { transport, policy: signedIn(), fullMatrix: true })
    expect(fetchImpl).toHaveBeenCalledTimes(4)
    expect(rows[3]).toMatchObject({ container: 'mp4', entitiesExact: false, falseInsertions: 1 })
    const form = fetchImpl.mock.calls[3][1]!.body as FormData
    expect(form.get('language_code')).toBe('unknown')
    expect(form.has('keyterms')).toBe(false)
  })

  test('silence cannot pass as a clean negative control', async () => {
    quiet()
    const { transport } = heard(' ')
    const rows = await runSpeechEval([
      { id: 'control', bytes: wav(1), expectedTerms: [], negated: false },
    ], { transport, policy: signedIn() })
    expect(rows[0]).toMatchObject({ termsFound: 'failed', entitiesExact: null, falseInsertions: null })
  })

  test('checks every clip before spending', async () => {
    const { fetchImpl, transport } = heard('unused')
    const clip = { expectedTerms: [], negated: false }
    await expect(runSpeechEval([{ id: 'ok', bytes: wav(1), ...clip }, { id: 'long', bytes: wav(16), ...clip }],
      { transport, policy: signedIn() })).rejects.toThrow('long')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
