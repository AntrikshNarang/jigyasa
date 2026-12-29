import { describe, expect, test, vi } from 'vitest'
import {
  createSarvamTransport,
  resolveSarvamKeys,
  SarvamTransportError,
} from '../src/server/sarvam/transport'

describe('Sarvam API key round-robin and automatic failover', () => {
  test('resolves one or multiple keys cleanly (SARVAM_KEY, SARVAM_KEY_2, SARVAM_KEYS) and deduplicates', () => {
    expect(resolveSarvamKeys({ SARVAM_KEY: 'key-a', SARVAM_KEY_2: 'key-b' })).toEqual(['key-a', 'key-b'])
    expect(resolveSarvamKeys({ SARVAM_KEY: '', SARVAM_KEY_2: 'key-only-2' })).toEqual(['key-only-2'])
    expect(resolveSarvamKeys({ SARVAM_KEY: 'key-a', SARVAM_KEY_2: 'key-a' })).toEqual(['key-a'])
    expect(resolveSarvamKeys({ SARVAM_KEYS: 'k1, k2 , k1' })).toEqual(['k1', 'k2'])
    expect(() => resolveSarvamKeys({})).toThrow(SarvamTransportError)
  })

  test('alternates requests strictly round-robin across configured keys', async () => {
    const usedKeys: string[] = []
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>
      usedKeys.push(headers['api-subscription-key'])
      return Response.json({ ok: true })
    })
    const transport = createSarvamTransport({ apiKeys: ['key-1', 'key-2'], fetchImpl })

    for (let i = 0; i < 4; i++) {
      await transport.postJson('v2/chat/completions', { model: 'sarvam-105b' })
    }
    expect(usedKeys).toEqual(['key-1', 'key-2', 'key-1', 'key-2'])
  })

  test('fails over to healthy backup key on 429/402/401, cools down bad key, and recovers later', async () => {
    let clock = 1_000_000
    let key1Healthy = false
    const usedKeys: string[] = []
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>
      const k = headers['api-subscription-key']
      usedKeys.push(k)
      if (k === 'key-1' && !key1Healthy) {
        return new Response('quota exhausted', { status: 429 })
      }
      return Response.json({ ok: true, keyUsed: k })
    })
    const transport = createSarvamTransport({
      apiKeys: ['key-1', 'key-2'],
      fetchImpl,
      now: () => clock,
      cooldownMs: 60_000,
    })

    // First call hits key-1 (429) -> immediately fails over to key-2 and succeeds!
    const r1 = await transport.postJson<{ keyUsed: string }>('v2/chat/completions', { model: 'sarvam-105b' })
    expect(r1.data.keyUsed).toBe('key-2')
    expect(usedKeys).toEqual(['key-1', 'key-2'])

    // Next two calls during cooldown skip key-1 completely and go straight to key-2!
    await transport.postJson('v2/chat/completions', { model: 'sarvam-105b' })
    await transport.postJson('v2/chat/completions', { model: 'sarvam-105b' })
    expect(usedKeys).toEqual(['key-1', 'key-2', 'key-2', 'key-2'])

    // Once cooldown expires and key-1 recovers, round-robin includes key-1 again.
    key1Healthy = true
    clock += 61_000
    await transport.postJson('v2/chat/completions', { model: 'sarvam-105b' })
    await transport.postJson('v2/chat/completions', { model: 'sarvam-105b' })
    expect(usedKeys.slice(-2).sort()).toEqual(['key-1', 'key-2'])
  })

  test('never retries a 429 when only a single key is configured', async () => {
    const fetchImpl = vi.fn(async () => new Response('rate limited', { status: 429 }))
    const transport = createSarvamTransport({ apiKey: 'solo-key', fetchImpl })
    await expect(transport.postJson('v2/chat/completions', { model: 'sarvam-105b' })).rejects.toThrow('Provider HTTP 429')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })
})
