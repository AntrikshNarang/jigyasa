// Single canonical Sarvam marginal cost estimator (published pay-as-you-go rates, Dec 2026).
// Used by the atomic Postgres budget ledger, local dev meter, and observability logs.

import type { PaidOperation } from '../../learning/contracts/auth.ts'
import type { SarvamUsage } from '../sarvam/transport.ts'

export function computeSarvamOperationInr(
  operation: PaidOperation,
  usage?: SarvamUsage,
): number {
  if (!usage) return 0
  if (operation === 'speech_synthesize' || operation === 'course_translate' || operation === 'section_translate') {
    const chars = Math.max(0, usage.characters ?? 0)
    return Number(((chars * 2) / 1000).toFixed(6))
  }
  if (operation === 'speech_transcribe') {
    const secs = Math.max(0, usage.audioSeconds ?? 0)
    return Number(((Math.ceil(secs) * 0.49) / 60).toFixed(6))
  }
  const cached = Math.max(0, usage.cachedInputTokens ?? 0)
  const uncachedIn = Math.max(0, (usage.inputTokens ?? 0) - cached)
  const out = Math.max(0, usage.outputTokens ?? 0)
  return Number(((uncachedIn * 20 + cached * 5 + out * 60) / 1_000_000).toFixed(6))
}
