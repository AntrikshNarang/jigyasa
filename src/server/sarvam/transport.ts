// Single server-only Sarvam HTTP transport.
// Never import from browser/client components and never expose a raw proxy route.

import { logSarvamCall } from '../observability/dev-log.ts'

export type SarvamEndpoint = 'v2/chat/completions' | 'speech-to-text' | 'text-to-speech' | 'translate'

export interface SarvamUsage {
  inputTokens?: number
  cachedInputTokens?: number
  outputTokens?: number
  characters?: number
  audioSeconds?: number
}

export interface SarvamResponse<T = Record<string, unknown>> {
  data: T
  status: number
  ms: number
  requestId: string | null
  usage: SarvamUsage
}

export class SarvamTransportError extends Error {
  readonly code: 'MISSING_KEY' | 'HTTP_ERROR' | 'INVALID_JSON' | 'TIMEOUT' | 'NETWORK'
  readonly status?: number

  constructor(
    code: SarvamTransportError['code'],
    message: string,
    status?: number,
  ) {
    super(message)
    this.name = 'SarvamTransportError'
    this.code = code
    this.status = status
  }
}

export interface SarvamTransport {
  postJson<T = Record<string, unknown>>(endpoint: SarvamEndpoint, payload: Record<string, unknown>): Promise<SarvamResponse<T>>
  postMultipart<T = Record<string, unknown>>(endpoint: SarvamEndpoint, form: FormData): Promise<SarvamResponse<T>>
}

export function resolveSarvamKeys(env: Record<string, string | undefined> = process.env): string[] {
  const candidates: string[] = []
  const push = (raw: string | undefined) => {
    if (!raw) return
    for (const part of raw.split(',')) {
      const trimmed = part.trim()
      if (trimmed && !candidates.includes(trimmed)) {
        candidates.push(trimmed)
      }
    }
  }
  push(env.SARVAM_KEY)
  push(env.SARVAM_API_KEY)
  push(env.SARVAM_KEY_2)
  push(env.SARVAM_API_KEY_2)
  push(env.SARVAM_KEY_3)
  push(env.SARVAM_KEYS)
  if (candidates.length === 0) {
    throw new SarvamTransportError('MISSING_KEY', 'Server Sarvam API key is not configured')
  }
  return candidates
}

export function resolveSarvamKey(env: Record<string, string | undefined> = process.env): string {
  return resolveSarvamKeys(env)[0]
}

// Module-level round-robin cursor & short cooldown map shared across route handlers in the same server instance.
// Never logs key material — tracks only in-memory references to avoid hammering an exhausted/invalid key.
let sharedRoundRobinCursor = 0
const sharedCooldownUntil = new Map<string, number>()

const AUTH_FAILOVER_COOLDOWN_MS = 5 * 60_000
const RATE_FAILOVER_COOLDOWN_MS = 60_000

function isFailoverStatus(status: number): boolean {
  return status === 401 || status === 402 || status === 403 || status === 429
}

export function resetSarvamKeyPoolStateForTests(): void {
  sharedRoundRobinCursor = 0
  sharedCooldownUntil.clear()
}

export function extractSarvamUsage(payload: unknown): SarvamUsage {
  if (!payload || typeof payload !== 'object') return {}
  const usage = (payload as { usage?: Record<string, unknown> }).usage
  if (!usage || typeof usage !== 'object') return {}
  const promptDetails = usage.prompt_tokens_details as Record<string, unknown> | undefined
  const cached =
    typeof promptDetails?.cached_tokens === 'number'
      ? promptDetails.cached_tokens
      : typeof usage.cached_tokens === 'number'
        ? usage.cached_tokens
        : undefined
  return {
    inputTokens: Number.isSafeInteger(usage.prompt_tokens) ? (usage.prompt_tokens as number) : undefined,
    cachedInputTokens: Number.isSafeInteger(cached) ? (cached as number) : undefined,
    outputTokens: Number.isSafeInteger(usage.completion_tokens) ? (usage.completion_tokens as number) : undefined,
  }
}

export function createSarvamTransport(options?: {
  apiKey?: string
  apiKeys?: readonly string[]
  timeoutMs?: number
  fetchImpl?: typeof fetch
  now?: () => number
  cooldownMs?: number
}): SarvamTransport {
  const timeoutMs = options?.timeoutMs ?? 30_000
  const fetchImpl = options?.fetchImpl ?? fetch
  const nowFn = options?.now ?? Date.now
  const useIsolatedPool = options?.apiKey !== undefined || options?.apiKeys !== undefined
  let localCursor = 0
  const localCooldown = new Map<string, number>()

  function getKeys(): string[] {
    if (options?.apiKeys !== undefined) {
      const cleaned = Array.from(new Set(options.apiKeys.map(k => k.trim()).filter(Boolean)))
      if (cleaned.length === 0) {
        throw new SarvamTransportError('MISSING_KEY', 'Server Sarvam API key is not configured')
      }
      return cleaned
    }
    if (options?.apiKey !== undefined) {
      const trimmed = options.apiKey.trim()
      if (!trimmed) {
        throw new SarvamTransportError('MISSING_KEY', 'Server Sarvam API key is not configured')
      }
      return [trimmed]
    }
    return resolveSarvamKeys()
  }

  function pickCandidateOrder(keys: readonly string[]): string[] {
    const now = nowFn()
    const cooldownMap = useIsolatedPool ? localCooldown : sharedCooldownUntil
    const healthy = keys.filter(k => (cooldownMap.get(k) ?? 0) <= now)
    const pool = healthy.length > 0 ? healthy : keys
    const startIdx = useIsolatedPool
      ? localCursor++ % pool.length
      : sharedRoundRobinCursor++ % pool.length
    const ordered: string[] = []
    for (let i = 0; i < pool.length; i++) {
      ordered.push(pool[(startIdx + i) % pool.length])
    }
    return ordered
  }

  function markKeyCooldown(key: string, status: number): void {
    const cooldownMap = useIsolatedPool ? localCooldown : sharedCooldownUntil
    const duration =
      options?.cooldownMs ??
      (status === 429 ? RATE_FAILOVER_COOLDOWN_MS : AUTH_FAILOVER_COOLDOWN_MS)
    cooldownMap.set(key, nowFn() + duration)
  }

  function clearKeyCooldown(key: string): void {
    const cooldownMap = useIsolatedPool ? localCooldown : sharedCooldownUntil
    cooldownMap.delete(key)
  }

  async function dispatch<T>(
    endpoint: SarvamEndpoint,
    bodyFactory: () => BodyInit,
    isMultipart: boolean,
    meta?: { model?: string | null; characters?: number },
  ): Promise<SarvamResponse<T>> {
    const keys = getKeys()
    const candidates = pickCandidateOrder(keys)

    for (let idx = 0; idx < candidates.length; idx++) {
      const key = candidates[idx]
      const hasBackupKey = idx < candidates.length - 1
      const start = Date.now()
      let response: Response
      try {
        response = await fetchImpl(`https://api.sarvam.ai/${endpoint}`, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            'api-subscription-key': key,
            ...(isMultipart ? {} : { 'content-type': 'application/json' }),
          },
          body: bodyFactory(),
        })
      } catch (err) {
        const ms = Date.now() - start
        const name = err instanceof Error ? err.name : ''
        const code = name === 'TimeoutError' || name === 'AbortError' ? 'TIMEOUT' : 'NETWORK'
        logSarvamCall({ endpoint, model: meta?.model, status: 'error', errorCode: code, ms })
        if (code === 'TIMEOUT') {
          throw new SarvamTransportError('TIMEOUT', 'Provider request timed out')
        }
        throw new SarvamTransportError('NETWORK', 'Provider network request failed')
      }

      const ms = Date.now() - start
      const requestId = response.headers.get('x-request-id') ?? response.headers.get('request-id')
      if (!response.ok) {
        logSarvamCall({
          endpoint,
          model: meta?.model,
          status: response.status,
          errorCode: 'HTTP_ERROR',
          ms,
          sarvamRequestId: requestId,
        })
        if (isFailoverStatus(response.status)) {
          markKeyCooldown(key, response.status)
          // Fail over strictly to a distinct healthy backup key — never retry the same key.
          if (hasBackupKey) continue
        }
        throw new SarvamTransportError('HTTP_ERROR', `Provider HTTP ${response.status}`, response.status)
      }

      clearKeyCooldown(key)
      let data: unknown
      try {
        data = await response.json()
      } catch {
        logSarvamCall({
          endpoint,
          model: meta?.model,
          status: response.status,
          errorCode: 'INVALID_JSON',
          ms,
          sarvamRequestId: requestId,
        })
        throw new SarvamTransportError('INVALID_JSON', 'Provider returned invalid JSON', response.status)
      }
      const usage: SarvamUsage = {
        ...extractSarvamUsage(data),
        ...(meta?.characters != null ? { characters: meta.characters } : {}),
      }
      logSarvamCall({
        endpoint,
        model: meta?.model,
        status: response.status,
        ms,
        sarvamRequestId: requestId,
        usage,
      })
      return {
        data: data as T,
        status: response.status,
        ms,
        requestId,
        usage,
      }
    }

    throw new SarvamTransportError('MISSING_KEY', 'Server Sarvam API key is not configured')
  }

  return {
    postJson: (endpoint, payload) => {
      const model = typeof payload.model === 'string' ? payload.model : null
      const characters =
        typeof payload.text === 'string'
          ? payload.text.length
          : Array.isArray(payload.inputs)
            ? payload.inputs.reduce((sum, x) => sum + (typeof x === 'string' ? x.length : 0), 0)
            : undefined
      const serialized = JSON.stringify(payload)
      return dispatch(endpoint, () => serialized, false, { model, characters })
    },
    postMultipart: (endpoint, form) => {
      const rawModel = form.get('model')
      const model = typeof rawModel === 'string' ? rawModel : null
      const entries = Array.from(form.entries())
      const buildForm = () => {
        const clone = new FormData()
        for (const [k, v] of entries) clone.append(k, v)
        return clone
      }
      return dispatch(endpoint, buildForm, true, { model })
    },
  }
}
