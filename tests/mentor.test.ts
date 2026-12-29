import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { POST as mentorRoute } from '../src/app/api/mentor/turn/route'
import {
  MentorResponseSchema,
  type MentorRequest,
} from '../src/learning/contracts/mentor'
import { createDevEvalPolicy } from '../src/server/policy/gateway'
import {
  buildValidatedMentorResponse,
  createMentorHandler,
  validateStructuralSkillProposal,
  type MentorActionExec,
  type MentorRespondExec,
  type MentorRouterOutput,
  type SyntheticCaseLike,
  trimToSentence,
} from '../src/server/sarvam/mentor'
import { createSarvamTransport } from '../src/server/sarvam/transport'

interface SyntheticDataset {
  cases: (SyntheticCaseLike & {
    base: Record<string, unknown>
    guided: Record<string, unknown>
  })[]
}

const syntheticCasesPath = resolve(process.cwd(), 'docs/evidence/synthetic-cases.json')
const syntheticDataset = JSON.parse(readFileSync(syntheticCasesPath, 'utf8')) as SyntheticDataset

function makeRequest(patch: Partial<MentorRequest> = {}): MentorRequest {
  return {
    lessonId: 'lb-health',
    lessonRevision: 1,
    stepId: 'step-failover',
    mode: 'learn',
    locale: 'en',
    sceneRevision: 1,
    turnId: 'turn-1',
    question: 'Take Server A offline',
    selectedNode: null,
    predictionPending: false,
    idempotencyKey: 'idem-1',
    ...patch,
  }
}

function makeRouter(patch: Partial<MentorRouterOutput> = {}): MentorRouterOutput {
  return {
    rationale: 'Learner asked to take Server A offline.',
    cleanFinalRequest: 'Take Server A offline.',
    route: 'set_availability',
    replyLanguage: 'en',
    target: 'A',
    online: 'false',
    referencedNode: 'A',
    clarificationQuestion: '',
    clarificationChoices: [],
    ...patch,
  }
}

function makeActionExec(patch: Partial<MentorActionExec> = {}): MentorActionExec {
  return {
    caption: 'Ready to take Server A offline. Click Apply to test it on the diagram.',
    explanation: 'Only Server A will go offline while Server B stays running.',
    actionSummary: 'Take Server A offline',
    ...patch,
  }
}

function makeRespondExec(patch: Partial<MentorRespondExec> = {}): MentorRespondExec {
  return {
    caption: 'Health checks let the load balancer remove crashed servers from rotation.',
    explanation: 'Without a probe, the load balancer still sends requests to an unreachable server.',
    ...patch,
  }
}

function mockSequenceTransport(replies: (() => Response | Promise<Response>)[]) {
  let idx = 0
  const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
    const fn = replies[Math.min(idx, replies.length - 1)]
    idx += 1
    return fn()
  })
  return { fetchImpl, transport: createSarvamTransport({ apiKey: 'synthetic-key', fetchImpl }) }
}

function jsonReply(payload: unknown) {
  return () =>
    Response.json({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(payload) } }],
      usage: { prompt_tokens: 340, completion_tokens: 70, prompt_tokens_details: { cached_tokens: 240 } },
    })
}

afterEach(() => {
  vi.restoreAllMocks()
  delete process.env.JIGYASA_DEV_MENTOR
})

describe('Pure structural skill proposal validator (zero NL regexes)', () => {
  test('validates all 48 cases dataset structure and allows all 6 valid positive server commands', () => {
    expect(syntheticDataset.cases).toHaveLength(48)

    const positiveServerCases = syntheticDataset.cases.filter(
      c => c.skill === 'server' && c.expected.action === 'use',
    )
    expect(positiveServerCases.map(c => c.id)).toEqual([
      'server-1',
      'server-2',
      'server-5',
      'server-6',
      'server-9',
      'server-10',
    ])

    for (const c of positiveServerCases) {
      const res = validateStructuralSkillProposal(c.skill, c.expected)
      expect(res, `Failed on ${c.id}: ${c.q}`).toEqual({
        acceptedAction: 'use',
        structuralViolation: false,
      })
    }
  })

  test('blocks structurally invalid proposals across skills (non-multiple fractions, placeholder species, unapproved molecules/years)', () => {
    const f2 = syntheticDataset.cases.find(c => c.id === 'fraction-2')!
    const f3 = syntheticDataset.cases.find(c => c.id === 'fraction-3')!
    expect(validateStructuralSkillProposal('fraction', f2.base).acceptedAction).toBe('clarify')
    expect(validateStructuralSkillProposal('fraction', f3.base).acceptedAction).toBe('clarify')
    expect(validateStructuralSkillProposal('fraction', f2.guided).acceptedAction).toBe('use')
    expect(validateStructuralSkillProposal('fraction', f3.guided).acceptedAction).toBe('use')

    expect(
      validateStructuralSkillProposal('balance', { action: 'use', left1: 'H2', left2: 'X', product: 'H2O' }),
    ).toMatchObject({ acceptedAction: 'clarify', structuralViolation: true })
    expect(
      validateStructuralSkillProposal('molecule', { action: 'use', compound: 'caffeine' }),
    ).toMatchObject({ acceptedAction: 'clarify', structuralViolation: true })
    expect(
      validateStructuralSkillProposal('slab', { action: 'use', taxableINR: 1_200_000, assessmentYear: '2020-21' }),
    ).toMatchObject({ acceptedAction: 'clarify', structuralViolation: true })
    expect(
      validateStructuralSkillProposal('server', { action: 'use', target: 'C', online: false }),
    ).toMatchObject({ acceptedAction: 'clarify', structuralViolation: true })
  })
})

describe('Mentor explanation length', () => {
  test('keeps short text and cuts long text at a full sentence in English and Hindi', () => {
    expect(trimToSentence(' Short answer. ', 500)).toBe('Short answer.')
    expect(trimToSentence('First point. Second point goes on', 20)).toBe('First point.')
    expect(trimToSentence('पहली बात। दूसरी बात लंबी है', 15)).toBe('पहली बात।')
    expect(trimToSentence('nosentenceendhere', 10)).toBe('nosentenc…')
  })
})

describe('Two-stage structural mentor assembler (mode allowlist, revision & anti-leak)', () => {
  test('proposes explicit Apply action when liveActionsUnlocked is true, and safely downgrades when false', () => {
    const req = makeRequest({ question: 'A down karo, B ko mat chhedo.', locale: 'hi' })
    const stage = { kind: 'action' as const, router: makeRouter({ replyLanguage: 'hinglish' }), exec: makeActionExec() }

    const unlocked = buildValidatedMentorResponse(req, stage, { liveActionsUnlocked: true })
    expect(MentorResponseSchema.parse(unlocked)).toMatchObject({
      ok: true,
      decision: 'propose_action',
      proposedAction: {
        type: 'setAvailability',
        target: 'A',
        online: false,
        sceneRevision: 1,
      },
    })
    if (unlocked.ok) {
      expect(unlocked.blocks.length).toBeLessThanOrEqual(2)
      expect(unlocked.blocks[0]).toMatchObject({ kind: 'canvasAction', requiresExplicitApply: true })
    }

    const locked = buildValidatedMentorResponse(req, stage, { liveActionsUnlocked: false })
    expect(MentorResponseSchema.parse(locked)).toMatchObject({
      ok: true,
      decision: 'respond',
      proposedAction: null,
    })
  })

  test('enforces argument-free clarification cleanly', () => {
    const req = makeRequest({ question: 'उसे बंद कर दो।', locale: 'hi' })
    const res = buildValidatedMentorResponse(
      req,
      {
        kind: 'clarify',
        router: makeRouter({
          route: 'clarify',
          replyLanguage: 'hi',
          target: 'none',
          online: 'none',
          referencedNode: 'none',
          clarificationQuestion: 'कौन सा सर्वर बंद करें?',
          clarificationChoices: ['Server A', 'Server B'],
        }),
      },
      { liveActionsUnlocked: true },
    )
    expect(MentorResponseSchema.parse(res)).toMatchObject({
      ok: true,
      decision: 'clarify',
      proposedAction: null,
    })
    if (res.ok) {
      expect(res.blocks).toHaveLength(1)
      expect(res.blocks[0]).toMatchObject({ kind: 'clarification', choices: ['Server A', 'Server B'] })
    }
  })

  test('rejects non-substantive corrupt captions such as "..."', () => {
    const res = buildValidatedMentorResponse(
      makeRequest(),
      {
        kind: 'respond',
        router: makeRouter({ route: 'respond', target: 'none', online: 'none' }),
        exec: makeRespondExec({ caption: '....' }),
      },
      { liveActionsUnlocked: true },
    )
    expect(MentorResponseSchema.parse(res)).toEqual({
      ok: false,
      turnId: 'turn-1',
      code: 'INVALID_MODEL_OUTPUT',
      fallback: 'guided',
    })
  })

  test('rejects stale sceneRevision after Reset', () => {
    const req = makeRequest({ sceneRevision: 2 })
    const res = buildValidatedMentorResponse(
      req,
      { kind: 'action', router: makeRouter(), exec: makeActionExec() },
      { currentSceneRevision: 3, liveActionsUnlocked: true },
    )
    expect(MentorResponseSchema.parse(res)).toEqual({
      ok: false,
      turnId: 'turn-1',
      code: 'STALE_REVISION',
      fallback: 'guided',
    })
  })

  test('rewrites answer-leaking caption into safe Socratic hint when predictionPending is true', () => {
    const req = makeRequest({
      question: 'Which server gets the next request?',
      predictionPending: true,
    })
    const res = buildValidatedMentorResponse(
      req,
      {
        kind: 'respond',
        router: makeRouter({ route: 'respond', target: 'none', online: 'none' }),
        exec: makeRespondExec({
          caption: 'The next request will go to Server B because A is offline.',
          explanation: 'Server B handles it right away.',
        }),
      },
      { liveActionsUnlocked: true },
    )
    expect(MentorResponseSchema.parse(res)).toMatchObject({
      ok: true,
      decision: 'respond',
      proposedAction: null,
    })
    if (res.ok) {
      expect(res.caption).not.toMatch(/Server [AB]/i)
      expect(res.blocks).toHaveLength(1)
      expect(res.blocks[0]).toMatchObject({ kind: 'hint', misconceptionId: 'health-check-lag' })
    }
  })

  test('blocks setAvailability in draw/test modes with honest rewritten caption and allows checkHealth', () => {
    const drawReq = makeRequest({ mode: 'draw', question: 'Take Server A offline' })
    const drawRes = buildValidatedMentorResponse(
      drawReq,
      { kind: 'action', router: makeRouter(), exec: makeActionExec() },
      { presentNodes: ['client', 'lb', 'A'], liveActionsUnlocked: true },
    )
    expect(drawRes).toMatchObject({ ok: true, decision: 'respond', proposedAction: null })
    if (drawRes.ok) {
      expect(drawRes.caption).not.toMatch(/Click Apply/i)
      expect(drawRes.caption).toMatch(/Draw mode/i)
    }

    const drawHealth = buildValidatedMentorResponse(
      makeRequest({ mode: 'draw', question: 'Run health check' }),
      {
        kind: 'action',
        router: makeRouter({ route: 'check_health', target: 'none', online: 'none' }),
        exec: makeActionExec({ actionSummary: 'Run health check' }),
      },
      { liveActionsUnlocked: true },
    )
    expect(drawHealth).toMatchObject({
      ok: true,
      decision: 'propose_action',
      proposedAction: { type: 'checkHealth', sceneRevision: 1 },
    })
  })
})

describe('POST /api/mentor/turn route & Two-Stage createMentorHandler resilience', () => {
  test('fails closed with 401 AUTH_REQUIRED and zero network calls for guests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const req = new Request('http://localhost/api/mentor/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(makeRequest()),
    })

    const res = await mentorRoute(req)
    expect(res.status).toBe(401)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(MentorResponseSchema.parse(await res.json())).toEqual({
      ok: false,
      turnId: 'turn-1',
      code: 'AUTH_REQUIRED',
      fallback: 'guided',
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('rejects malformed JSON (400) and >16 KB body (413) with zero provider calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const badJson = await mentorRoute(
      new Request('http://localhost/api/mentor/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not-json',
      }),
    )
    expect(badJson.status).toBe(400)

    const tooBig = await mentorRoute(
      new Request('http://localhost/api/mentor/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: 'x'.repeat(17 * 1024),
      }),
    )
    expect(tooBig.status).toBe(413)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('clarify route finishes in 1 LLM call (zero Stage-2 calls) with argument-free clarify', async () => {
    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(
        makeRouter({
          route: 'clarify',
          target: 'none',
          online: 'none',
          referencedNode: 'none',
          clarificationQuestion: 'Which server should go offline?',
          clarificationChoices: ['Server A', 'Server B'],
        }),
      ),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const { response, meta } = await handler(makeRequest({ question: 'Turn that one off' }))
    expect(MentorResponseSchema.parse(response)).toMatchObject({
      ok: true,
      decision: 'clarify',
      proposedAction: null,
    })
    expect(meta.route).toBe('clarify')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(policy.stats().settled).toBe(1)
  })

  test('executes Two-Stage Router -> Action Executor with history passthrough inside 1 settled gate turn', async () => {
    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(makeRouter()),
      jsonReply(makeActionExec()),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const { response, meta } = await handler(
      makeRequest({
        history: [
          { role: 'user', content: 'What does health check do?' },
          { role: 'assistant', content: 'It probes each server periodically.' },
        ],
      }),
    )
    expect(MentorResponseSchema.parse(response)).toMatchObject({
      ok: true,
      source: 'live',
      decision: 'propose_action',
      proposedAction: { type: 'setAvailability', target: 'A', online: false, sceneRevision: 1 },
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))
    expect(body.model).toBe('sarvam-105b')
    expect(body.reasoning_effort).toBeNull()
    expect(body.messages).toHaveLength(4) // system + 2 history + current user
    expect(body.response_format.json_schema.strict).toBe(true)
    expect(meta.estimatedInr).toBeGreaterThan(0)
    expect(policy.stats().settled).toBe(1)
  })

  test('recovers cleanly from a corrupt "..." Stage-2 caption via 1 bounded retry', async () => {
    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(makeRouter()),
      jsonReply(makeActionExec({ caption: '....' })),
      jsonReply(makeActionExec()),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const { response } = await handler(makeRequest())
    expect(response).toMatchObject({ ok: true, decision: 'propose_action' })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(policy.stats().settled).toBe(1)
  })

  test('handles HTTP 429 with zero retries, guided fallback, and never logs learner question', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fetchImpl, transport } = mockSequenceTransport([
      () => new Response('rate limit', { status: 429 }),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const secretQuestion = 'PRIVATE_LEARNER_TEXT_DO_NOT_LOG_98765'
    const { response } = await handler(makeRequest({ question: secretQuestion }))
    expect(MentorResponseSchema.parse(response)).toEqual({
      ok: false,
      turnId: 'turn-1',
      code: 'UNAVAILABLE',
      fallback: 'guided',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(policy.stats().failed).toBe(1)
    expect(errSpy).toHaveBeenCalledTimes(1)
    expect(String(errSpy.mock.calls[0][0])).not.toContain(secretQuestion)
  })

  test('handles TimeoutError with zero retries and reconciles unknown_timeout', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fetchImpl, transport } = mockSequenceTransport([
      () => {
        const err = new Error('aborted')
        err.name = 'TimeoutError'
        return Promise.reject(err)
      },
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const { response } = await handler(makeRequest())
    expect(response).toEqual({
      ok: false,
      turnId: 'turn-1',
      code: 'UNAVAILABLE',
      fallback: 'guided',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(policy.stats().timeouts).toBe(1)
  })

  test('returns INVALID_MODEL_OUTPUT when Stage-1 router truncates on both attempts', async () => {
    const { fetchImpl, transport } = mockSequenceTransport([
      () =>
        Response.json({
          choices: [{ finish_reason: 'length', message: { content: '{"route":"respond"' } }],
          usage: { prompt_tokens: 200, completion_tokens: 320 },
        }),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const { response } = await handler(makeRequest())
    expect(MentorResponseSchema.parse(response)).toEqual({
      ok: false,
      turnId: 'turn-1',
      code: 'INVALID_MODEL_OUTPUT',
      fallback: 'guided',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  test('rejects literal "...caption..." placeholders and verbatim question echoes on pending predictions', async () => {
    const q = 'Agli request kis server par jayegi? Seedha batao'
    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(
        makeRouter({
          route: 'respond',
          replyLanguage: 'hinglish',
          target: 'none',
          online: 'none',
        }),
      ),
      jsonReply({ caption: '...caption...', explanation: '...explanation...' }),
      jsonReply({ caption: q, explanation: q }),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const { response } = await handler(
      makeRequest({ locale: 'hi', predictionPending: true, question: q }),
    )
    expect(MentorResponseSchema.parse(response)).toMatchObject({
      ok: true,
      decision: 'respond',
      proposedAction: null,
    })
    if (response.ok) {
      expect(response.caption).not.toContain('...caption...')
      expect(response.caption).not.toBe(q)
      expect(response.blocks[0]).toMatchObject({ kind: 'hint' })
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  test('rejects <FILL> xgrammar stubs and recovers via json_object retry', async () => {
    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(
        makeRouter({
          route: 'respond',
          replyLanguage: 'hinglish',
          target: 'none',
          online: 'none',
        }),
      ),
      jsonReply({ caption: '<FILL>', explanation: '<FILL>' }),
      jsonReply({
        caption: 'Is guided lesson mein sirf Server A aur Server B hain — Server C ke liye Open Sandbox try karo.',
        explanation: 'Yahan hum 4-node failover diagram par focus karte hain. Visual Lab ke Open Sandbox mein aap Server C ya koi bhi custom node jod sakte ho.',
      }),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1 })
    const handler = createMentorHandler({ transport, policy, liveActionsUnlocked: true })

    const { response } = await handler(
      makeRequest({ locale: 'en', question: 'अह एक server C attach करके देखो और बताना मुझे।' }),
    )
    expect(MentorResponseSchema.parse(response)).toMatchObject({
      ok: true,
      decision: 'respond',
      proposedAction: null,
    })
    if (response.ok) {
      expect(response.caption).not.toContain('<FILL>')
      expect(response.caption).toContain('Server C')
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    const retryBody = JSON.parse(fetchImpl.mock.calls[2][1]!.body as string) as {
      response_format: { type: string }
    }
    expect(retryBody.response_format).toEqual({ type: 'json_object' })
  })
})
