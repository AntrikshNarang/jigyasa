import { AsyncLocalStorage } from 'node:async_hooks'

export type Rejection = 'answer_in_prompt' | 'repeated_example' | 'repeated_inputs' | 'invalid_checker_reply' |
  'off_topic' | 'incorrect_lesson' | 'answer_disclosed' | 'ambiguous_options' | 'answer_mismatch' |
  'invalid_draft' | 'invalid_arithmetic' | 'duplicate_options' | 'no_safe_hints' | 'wrong_language' | 'missing_terms'

// Per-request metadata only. Never log learner text, model output, answers or credentials.
export const plannerTrace = new AsyncLocalStorage<{ rejection?: Rejection }>()
export function rejectDraft<C extends string>(code: C, reason: Rejection) {
  const trace = plannerTrace.getStore()
  if (trace) trace.rejection = reason
  return { ok: false as const, code, reason }
}
