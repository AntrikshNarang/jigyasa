/**
 * Opt-in live check of the course planner with synthetic goals.
 * Prints the writing for a person to check, because code cannot tell whether a fact is right.
 *
 *   node --env-file=.env scripts/planner-eval.ts --live
 */
import { createDevEvalPolicy } from '../src/server/policy/gateway.ts'
import { createPlannerService } from '../src/server/planner/service.ts'
import { createSarvamTransport, type SarvamTransport, type SarvamUsage } from '../src/server/sarvam/transport.ts'

const CASES = [
  { goal: 'I want to understand how cameras work', experience: 'I know basic optics and how a lens focuses light', minutes: 10, locale: 'en' },
  { goal: 'मुझे समझना है कि चक्रवृद्धि ब्याज कैसे काम करता है', experience: 'मुझे साधारण ब्याज आता है', minutes: 20, locale: 'hi' },
] as const

if (!process.argv.includes('--live')) throw new Error('Live opt-in required. Add --live.')

const live = createSarvamTransport({ timeoutMs: 45_000 })
const spent: SarvamUsage[] = []
const transport: SarvamTransport = {
  ...live,
  async postJson<T>(...args: Parameters<SarvamTransport['postJson']>) {
    const response = await live.postJson<T>(...args)
    spent.push(response.usage)
    console.log(`${response.ms} ms`, response.usage)
    return response
  },
}
// Each section uses two calls, or up to four when it is rewritten once.
const policy = createDevEvalPolicy({ maxCalls: 10, maxInr: 1 })
const service = createPlannerService({ transport, policy })

await Promise.all(CASES.map(async (request, index) => {
  const plan = await service.plan({ ...request, idempotencyKey: `plan-${index}` })
  if (!plan.ok) return console.log('PLAN REJECTED', request.goal, plan.code)
  const picked = plan.outline.filter(item => !item.skippable).slice(0, 1)
  const sections = await Promise.all(picked.map(item => service.expand({
    courseId: `eval-${index}`, objectiveId: item.id, goal: request.goal, experience: request.experience,
    objectiveTitle: item.title, exerciseType: item.exerciseType, locale: request.locale, idempotencyKey: `${index}-${item.id}`,
  })))
  console.log(JSON.stringify({
    goal: request.goal,
    outline: plan.outline.map(item => item.title + (item.skippable ? ' (optional)' : '')),
    sections: sections.map(result => result.ok ? result.section : result.code),
  }, null, 2))
}))

const total = (key: 'inputTokens' | 'cachedInputTokens' | 'outputTokens') => spent.reduce((sum, usage) => sum + (usage[key] ?? 0), 0)
const cached = total('cachedInputTokens')
console.log(policy.stats(), 'estimated ₹' + (((total('inputTokens') - cached) * 20 + cached * 5 + total('outputTokens') * 60) / 1e6).toFixed(4))
