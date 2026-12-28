// Secret-safe local observability logger for Auth, API authorization, and Sarvam token usage (#10/#12 prep).
// - Writes structured JSONL to `.local/dev-requests.jsonl` (gitignored) + crisp 1-line console log ONLY in `development`.
// - Silent in `test` (keeps Vitest output clean). Never writes to disk in `production` serverless runtimes.
// - NEVER logs API keys, cookies, JWTs, Authorization headers, emails, or raw learner prompts/answers.

import { appendFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import type { AuthSession } from '../../learning/contracts/auth.ts'
import type { SarvamEndpoint, SarvamUsage } from '../sarvam/transport.ts'

const LOG_DIR = resolve(process.cwd(), '.local')
const LOG_FILE = resolve(LOG_DIR, 'dev-requests.jsonl')

let dirReady = false

function shouldWriteDevLog(): boolean {
  return (
    process.env.NODE_ENV === 'development' &&
    !process.env.VITEST &&
    process.env.JIGYASA_DEV_LOG !== '0'
  )
}

function writeRecord(record: Record<string, unknown>, summaryLine: string) {
  if (!shouldWriteDevLog()) return
  console.info(summaryLine)
  try {
    if (!dirReady) {
      mkdirSync(LOG_DIR, { recursive: true })
      dirReady = true
    }
    appendFileSync(LOG_FILE, `${JSON.stringify(record)}\n`, 'utf8')
  } catch {
    // Best-effort dev logging; never break a request if disk write fails.
  }
}

export function shortUserId(session: AuthSession): string | null {
  return session.status === 'authenticated' ? session.userId.slice(0, 8) : null
}

/** Rough marginal provider cost estimate (published 26 Dec 2026 Sarvam rates). */
export function estimateSarvamCallInr(endpoint: SarvamEndpoint, usage: SarvamUsage): number {
  if (endpoint === 'v2/chat/completions') {
    const cached = usage.cachedInputTokens ?? 0
    const uncachedIn = Math.max(0, (usage.inputTokens ?? 0) - cached)
    const out = usage.outputTokens ?? 0
    return Number(((uncachedIn * 20 + cached * 5 + out * 60) / 1_000_000).toFixed(6))
  }
  if (endpoint === 'text-to-speech') {
    return Number((((usage.characters ?? 0) * 2) / 1000).toFixed(6))
  }
  if (endpoint === 'speech-to-text') {
    return Number((((usage.audioSeconds ?? 0) * 0.49) / 60).toFixed(6))
  }
  return 0
}

export function logAuthEvent(args: {
  route: string
  outcome: string
  session?: AuthSession
  hasAuthCookie?: boolean
  returnTo?: string
  ms?: number
}) {
  const authStatus = args.session?.status ?? 'guest'
  const userPrefix = args.session ? shortUserId(args.session) : null
  const record = {
    ts: new Date().toISOString(),
    kind: 'auth',
    route: args.route,
    authStatus,
    hasAuthCookie: args.hasAuthCookie ?? false,
    userIdPrefix: userPrefix,
    outcome: args.outcome,
    returnTo: args.returnTo ?? null,
    ms: args.ms ?? 0,
  }
  const line = `[jigyasa:auth] ${args.route} status=${authStatus} cookie=${record.hasAuthCookie} user=${userPrefix ?? 'guest'} outcome=${args.outcome}${args.ms != null ? ` ${args.ms}ms` : ''}`
  writeRecord(record, line)
}

export function logApiRequest(args: {
  route: string
  method?: string
  session: AuthSession
  hasAuthCookie: boolean
  statusCode: number
  outcomeCode: string
  ms: number
  cacheHit?: boolean
  paidCalls?: number
}) {
  const userPrefix = shortUserId(args.session)
  const record = {
    ts: new Date().toISOString(),
    kind: 'api',
    method: args.method ?? 'POST',
    route: args.route,
    authStatus: args.session.status,
    authorized: args.statusCode !== 401 && args.statusCode !== 403,
    hasAuthCookie: args.hasAuthCookie,
    userIdPrefix: userPrefix,
    statusCode: args.statusCode,
    outcomeCode: args.outcomeCode,
    cacheHit: args.cacheHit ?? false,
    paidCalls: args.paidCalls ?? null,
    ms: args.ms,
  }
  const line = `[jigyasa:api] ${record.method} ${args.route} -> ${args.statusCode} (${args.outcomeCode}) auth=${args.session.status} user=${userPrefix ?? 'guest'} cookie=${args.hasAuthCookie} ${args.ms}ms`
  writeRecord(record, line)
}

export function logSarvamCall(args: {
  endpoint: SarvamEndpoint
  model?: string | null
  status: number | 'error'
  errorCode?: string
  ms: number
  sarvamRequestId?: string | null
  usage?: SarvamUsage
}) {
  const usage = args.usage ?? {}
  const estimatedInr = args.status === 'error' ? 0 : estimateSarvamCallInr(args.endpoint, usage)
  const record = {
    ts: new Date().toISOString(),
    kind: 'sarvam',
    endpoint: args.endpoint,
    model: args.model ?? null,
    status: args.status,
    errorCode: args.errorCode ?? null,
    ms: args.ms,
    sarvamRequestId: args.sarvamRequestId ?? null,
    inputTokens: usage.inputTokens ?? null,
    cachedInputTokens: usage.cachedInputTokens ?? null,
    outputTokens: usage.outputTokens ?? null,
    characters: usage.characters ?? null,
    estimatedInr,
  }
  const tokStr =
    usage.inputTokens != null || usage.outputTokens != null
      ? ` in=${usage.inputTokens ?? 0}(cached=${usage.cachedInputTokens ?? 0}) out=${usage.outputTokens ?? 0}`
      : usage.characters != null
        ? ` chars=${usage.characters}`
        : ''
  const line = `[jigyasa:sarvam] ${args.endpoint}${args.model ? ` [${args.model}]` : ''} -> ${args.status}${args.errorCode ? `:${args.errorCode}` : ''}${tokStr} ₹${estimatedInr.toFixed(4)} ${args.ms}ms`
  writeRecord(record, line)
}
