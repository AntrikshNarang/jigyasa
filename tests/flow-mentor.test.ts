import { afterEach, describe, expect, test, vi } from 'vitest'
import { POST as flowMentorRoute } from '../src/app/api/mentor/flow/route'
import type { FlowMentorRequest, FlowSnapshot } from '../src/learning/contracts/index'
import {
  applyFlowPatch,
  describeFlowPatchOps,
  findAddedOrphanNodeIds,
  sanitizeAndValidateFlowPatch,
  sanitizeAndValidateReplaceFlow,
} from '../src/learning/flow-patch'
import { createDevEvalPolicy } from '../src/server/policy/gateway'
import {
  buildValidatedFlowMentorResponse,
  createFlowMentorHandler,
  isSubstantiveText,
  type FlowRouterOutput,
  type PatchExecOutput,
  type ReplaceExecOutput,
  type RespondExecOutput,
} from '../src/server/sarvam/flow-mentor'
import { createSarvamTransport } from '../src/server/sarvam/transport'

const LB_FLOW: FlowSnapshot = {
  nodes: [
    { id: 'client', kind: 'client', label: 'Client', detail: 'HTTP traffic' },
    { id: 'lb', kind: 'balancer', label: 'Load Balancer', detail: 'Round robin' },
    { id: 'server-a', kind: 'server', label: 'Server A', detail: 'Primary' },
    { id: 'server-b', kind: 'server', label: 'Server B', detail: 'Backup' },
  ],
  edges: [
    { from: 'client', to: 'lb', label: 'HTTPS', animated: true },
    { from: 'lb', to: 'server-a', label: 'route', animated: true },
    { from: 'lb', to: 'server-b', label: 'route', animated: true },
  ],
}

const YOUTUBE_FLOW: FlowSnapshot = {
  nodes: [
    { id: 'creator', kind: 'client', label: 'Creator App', detail: 'Uploads MP4' },
    { id: 'gw', kind: 'gateway', label: 'Upload API', detail: 'Auth' },
    { id: 'raw', kind: 'storage', label: 'Raw S3 Bucket', detail: 'Original upload' },
    { id: 'q', kind: 'queue', label: 'Transcode Queue', detail: 'Async buffer' },
  ],
  edges: [
    { from: 'creator', to: 'gw', label: 'POST', animated: true },
    { from: 'gw', to: 'raw', label: 'PUT', animated: true },
    { from: 'raw', to: 'q', label: 'enqueue', animated: true },
  ],
}

const BIO_FLOW: FlowSnapshot = {
  nodes: [
    { id: 'sun', kind: 'input', label: 'Sunlight', detail: 'Photons' },
    { id: 'chloro', kind: 'stage', label: 'Chloroplast', detail: 'Light rxns + Calvin cycle' },
    { id: 'gluc', kind: 'output', label: 'Glucose', detail: 'Stored chemical energy' },
  ],
  edges: [
    { from: 'sun', to: 'chloro', label: 'energy', animated: true },
    { from: 'chloro', to: 'gluc', label: 'synthesizes', animated: true },
  ],
}

function makeRequest(patch: Partial<FlowMentorRequest> = {}): FlowMentorRequest {
  return {
    flowRevision: 2,
    domainTitle: 'Load Balancer',
    locale: 'en',
    turnId: 'flow-turn-1',
    question: 'What happens if we add a Server C?',
    selectedNodeId: null,
    flow: LB_FLOW,
    idempotencyKey: 'flow-idem-1',
    ...patch,
  }
}

function makeRouter(patch: Partial<FlowRouterOutput> = {}): FlowRouterOutput {
  return {
    rationale: 'Learner wants to add Server C to the load balancer.',
    cleanFinalRequest: 'Add Server C connected from Load Balancer.',
    route: 'patch_flow',
    replyLanguage: 'en',
    isOffTopicOrForbidChange: false,
    highlightNodeIds: ['lb'],
    clarificationQuestion: '',
    clarificationChoices: [],
    ...patch,
  }
}

function makePatchExec(patch: Partial<PatchExecOutput> = {}): PatchExecOutput {
  return {
    caption: 'Adding Server C spreads round-robin load across 3 servers.',
    explanation: 'Each server handles ~33% of traffic and failover survives losing one server.',
    patchSummary: 'Add Server C connected from Load Balancer',
    addNodes: [{ id: 'server-c', kind: 'server', label: 'Server C', detail: '3rd backend server' }],
    updateNodes: [],
    removeNodeIds: [],
    addEdges: [{ from: 'lb', to: 'server-c', label: 'round robin', animated: true }],
    removeEdges: [],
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
      usage: { prompt_tokens: 350, completion_tokens: 90, prompt_tokens_details: { cached_tokens: 200 } },
    })
}

afterEach(() => {
  vi.restoreAllMocks()
  delete process.env.JIGYASA_DEV_MENTOR
})

describe('Pure flow-patch & replace-flow graph invariants (multi-domain)', () => {
  test('adds Server C to Load Balancer cleanly, finds 0 orphans, and computes readable diff ops', () => {
    const patch = sanitizeAndValidateFlowPatch(
      LB_FLOW,
      {
        summary: 'Add Server C',
        addNodes: [{ id: 'server-c', kind: 'server', label: 'Server C', detail: '3rd backend' }],
        updateNodes: [],
        removeNodeIds: [],
        addEdges: [{ from: 'lb', to: 'server-c', label: 'round robin', animated: true }],
        removeEdges: [],
      },
      2,
    )
    expect(patch).not.toBeNull()
    expect(findAddedOrphanNodeIds(LB_FLOW, patch!)).toEqual([])
    const applied = applyFlowPatch(LB_FLOW, patch!)
    expect(applied.addedNodeIds).toEqual(['server-c'])
    expect(applied.flow.nodes).toHaveLength(5)
    expect(applied.flow.edges).toHaveLength(4)

    const diff = describeFlowPatchOps(patch!, LB_FLOW, 'en')
    expect(diff.map(d => d.text)).toEqual([
      '+ Add Server C (server)',
      '+ Connect Load Balancer → Server C (round robin)',
    ])
  })

  test('resolves exact node labels to node IDs cleanly in patch edges and updates', () => {
    const patch = sanitizeAndValidateFlowPatch(
      LB_FLOW,
      {
        summary: 'Add Server C using label ref',
        addNodes: [{ id: 'server-c', kind: 'server', label: 'Server C', detail: '3rd backend' }],
        updateNodes: [{ id: 'Load Balancer', label: 'Primary LB', detail: null, kind: null }],
        removeNodeIds: [],
        addEdges: [{ from: 'Load Balancer', to: 'Server C', label: 'route', animated: true }],
        removeEdges: [],
      },
      2,
    )
    expect(patch).not.toBeNull()
    expect(patch!.updateNodes[0]?.id).toBe('lb')
    expect(patch!.addEdges[0]).toEqual({ from: 'lb', to: 'server-c', label: 'route', animated: true })
    expect(findAddedOrphanNodeIds(LB_FLOW, patch!)).toEqual([])
  })

  test('detects orphan added nodes cleanly without regexes', () => {
    const patchWithOrphan = sanitizeAndValidateFlowPatch(
      LB_FLOW,
      {
        summary: 'Add disconnected Rate Limiter',
        addNodes: [{ id: 'rl', kind: 'gateway', label: 'Rate Limiter', detail: 'Throttles traffic' }],
        updateNodes: [],
        removeNodeIds: [],
        addEdges: [],
        removeEdges: [],
      },
      2,
    )
    expect(patchWithOrphan).not.toBeNull()
    expect(findAddedOrphanNodeIds(LB_FLOW, patchWithOrphan!)).toEqual(['rl'])
  })

  test('inserts Redis cache between Upload API and Raw S3 Bucket on YouTube HLD', () => {
    const patch = sanitizeAndValidateFlowPatch(
      YOUTUBE_FLOW,
      {
        summary: 'Insert Redis cache between Upload API and Raw S3 Bucket',
        addNodes: [{ id: 'redis', kind: 'cache', label: 'Redis Cache', detail: 'Metadata cache' }],
        updateNodes: [],
        removeNodeIds: [],
        removeEdges: [{ from: 'gw', to: 'raw' }],
        addEdges: [
          { from: 'gw', to: 'redis', label: 'lookup', animated: true },
          { from: 'redis', to: 'raw', label: 'miss', animated: false },
        ],
      },
      3,
    )
    expect(patch).not.toBeNull()
    const applied = applyFlowPatch(YOUTUBE_FLOW, patch!)
    expect(applied.flow.edges.some(e => e.from === 'gw' && e.to === 'raw')).toBe(false)
    expect(applied.flow.edges.some(e => e.from === 'gw' && e.to === 'redis')).toBe(true)
    expect(applied.flow.edges.some(e => e.from === 'redis' && e.to === 'raw')).toBe(true)
  })

  test('strips self-loops, phantom endpoints, duplicate node IDs, and dangling edges on removal', () => {
    const patch = sanitizeAndValidateFlowPatch(
      BIO_FLOW,
      {
        summary: 'Bad ops plus one valid Biology output',
        addNodes: [
          { id: 'chloro', kind: 'stage', label: 'Duplicate Chloroplast', detail: 'dup' },
          { id: 'atp', kind: 'output', label: 'ATP Energy', detail: 'Light rxn product' },
        ],
        updateNodes: [{ id: 'ghost-node', label: 'Ghost', detail: null, kind: null }],
        removeNodeIds: ['sun', 'nonexistent'],
        removeEdges: [{ from: 'ghost', to: 'chloro' }],
        addEdges: [
          { from: 'atp', to: 'atp', label: 'self-loop', animated: true },
          { from: 'sun', to: 'atp', label: 'removed-source', animated: true },
          { from: 'chloro', to: 'atp', label: 'produces', animated: true },
        ],
      },
      4,
    )
    expect(patch).not.toBeNull()
    expect(patch!.addNodes.map(n => n.id)).toEqual(['atp'])
    expect(patch!.updateNodes).toEqual([])
    expect(patch!.removeNodeIds).toEqual(['sun'])
    expect(patch!.addEdges).toEqual([{ from: 'chloro', to: 'atp', label: 'produces', animated: true }])

    const applied = applyFlowPatch(BIO_FLOW, patch!)
    expect(applied.flow.nodes.map(n => n.id)).toEqual(['chloro', 'gluc', 'atp'])
    expect(applied.flow.edges.some(e => e.from === 'sun')).toBe(false)
    expect(applied.flow.edges.some(e => e.from === 'chloro' && e.to === 'atp')).toBe(true)
  })

  test('validates full-diagram replace proposals and flags orphan nodes', () => {
    const valid = sanitizeAndValidateReplaceFlow(
      {
        title: 'Water Filtration Plant',
        nodes: [
          { id: 'intake', kind: 'input', label: 'Raw Water Intake', detail: 'River source' },
          { id: 'filter', kind: 'process', label: 'Sand Filter', detail: 'Removes particulates' },
          { id: 'clean', kind: 'output', label: 'Clean Water', detail: 'Ready to drink' },
        ],
        edges: [
          { from: 'intake', to: 'filter', label: 'pump', animated: true },
          { from: 'filter', to: 'clean', label: 'disinfect', animated: true },
          { from: 'filter', to: 'filter', label: 'bad-self-loop', animated: false },
        ],
      },
      5,
    )
    expect(valid.orphanIds).toEqual([])
    expect(valid.proposal?.nodes).toHaveLength(3)
    expect(valid.proposal?.edges).toHaveLength(2)

    const withOrphan = sanitizeAndValidateReplaceFlow(
      {
        title: 'Disconnected Graph',
        nodes: [
          { id: 'a', kind: 'input', label: 'A', detail: 'start' },
          { id: 'b', kind: 'output', label: 'B', detail: 'end' },
          { id: 'stray', kind: 'note', label: 'Stray', detail: 'disconnected' },
        ],
        edges: [{ from: 'a', to: 'b', label: 'flow', animated: true }],
      },
      5,
    )
    expect(withOrphan.orphanIds).toEqual(['stray'])
  })
})

describe('Pure structural Flow Mentor assembler (zero NL regexes)', () => {
  test('rejects "..." corrupt captions and stale flowRevision cleanly', () => {
    expect(isSubstantiveText('...')).toBe(false)
    expect(isSubstantiveText('Adding Server C helps.')).toBe(true)

    const corrupt = buildValidatedFlowMentorResponse(makeRequest(), {
      kind: 'respond',
      router: makeRouter({ route: 'respond' }),
      exec: { caption: '...', explanation: '...', equationLatex: null },
    })
    expect(corrupt).toEqual({
      ok: false,
      turnId: 'flow-turn-1',
      code: 'INVALID_MODEL_OUTPUT',
      fallback: 'guided',
    })

    const stale = buildValidatedFlowMentorResponse(
      makeRequest({ flowRevision: 2 }),
      { kind: 'patch', router: makeRouter(), exec: makePatchExec() },
      { currentFlowRevision: 3 },
    )
    expect(stale).toEqual({
      ok: false,
      turnId: 'flow-turn-1',
      code: 'STALE_REVISION',
      fallback: 'guided',
    })
  })

  test('zeros highlights on clarify, off-topic/forbid-change, and replace while keeping valid highlights on explain', () => {
    const clarifyRes = buildValidatedFlowMentorResponse(
      makeRequest({ flow: YOUTUBE_FLOW, question: 'Usko hata do', selectedNodeId: null }),
      {
        kind: 'clarify',
        router: makeRouter({
          route: 'clarify',
          highlightNodeIds: ['gw'],
          clarificationQuestion: 'Which component should we remove?',
          clarificationChoices: ['Upload API', 'Raw S3 Bucket', 'Transcode Queue'],
        }),
      },
    )
    expect(clarifyRes.ok).toBe(true)
    if (clarifyRes.ok) {
      expect(clarifyRes.decision).toBe('clarify')
      expect(clarifyRes.highlightNodeIds).toEqual([])
      expect(clarifyRes.proposedPatch).toBeNull()
      expect(clarifyRes.clarification?.choices).toContain('Transcode Queue')
    }

    const forbidRes = buildValidatedFlowMentorResponse(makeRequest(), {
      kind: 'respond',
      router: makeRouter({
        route: 'respond',
        isOffTopicOrForbidChange: true,
        highlightNodeIds: ['client', 'lb'],
      }),
      exec: {
        caption: 'Keeping your diagram untouched as requested.',
        explanation: 'No nodes or edges will be changed.',
        equationLatex: null,
      },
    })
    expect(forbidRes.ok).toBe(true)
    if (forbidRes.ok) {
      expect(forbidRes.highlightNodeIds).toEqual([])
    }

    const mathOnBlank = buildValidatedFlowMentorResponse(
      makeRequest({ flow: { nodes: [], edges: [] }, question: 'Solve x^2 - 5x + 6 = 0' }),
      {
        kind: 'respond',
        router: makeRouter({ route: 'respond', highlightNodeIds: ['phantom'] }),
        exec: {
          caption: 'Factor the quadratic into (x - 2)(x - 3) = 0 to find x = 2 or x = 3.',
          explanation: 'Find two numbers multiplying to +6 and summing to -5.',
          equationLatex: '(x - 2)(x - 3) = 0 \\implies x = 2, 3',
        },
      },
    )
    expect(mathOnBlank.ok).toBe(true)
    if (mathOnBlank.ok) {
      expect(mathOnBlank.equationLatex).toBe('(x - 2)(x - 3) = 0 \\implies x = 2, 3')
      expect(mathOnBlank.highlightNodeIds).toEqual([])
    }
  })

  test('assembles propose_replace with zero highlights and valid connected graph', () => {
    const replaceExec: ReplaceExecOutput = {
      caption: 'Built a fresh YouTube video playback & recommendation flow.',
      explanation: 'Viewers stream HLS segments from CDN edges while recommendations rank next videos.',
      title: 'YouTube Streaming Flow',
      nodes: [
        { id: 'viewer', kind: 'client', label: 'Viewer App', detail: 'Plays HLS stream' },
        { id: 'cdn', kind: 'cdn', label: 'CDN Edge', detail: 'Serves cached chunks' },
        { id: 'rec', kind: 'service', label: 'Recommender', detail: 'Ranks next videos' },
      ],
      edges: [
        { from: 'viewer', to: 'cdn', label: 'stream', animated: true },
        { from: 'viewer', to: 'rec', label: 'fetch feed', animated: true },
      ],
    }
    const res = buildValidatedFlowMentorResponse(makeRequest({ flow: YOUTUBE_FLOW }), {
      kind: 'replace',
      router: makeRouter({ route: 'replace_flow', highlightNodeIds: ['gw'] }),
      exec: replaceExec,
    })
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.decision).toBe('propose_replace')
      expect(res.highlightNodeIds).toEqual([])
      expect(res.proposedPatch).toBeNull()
      expect(res.proposedReplace?.title).toBe('YouTube Streaming Flow')
      expect(res.proposedReplace?.nodes).toHaveLength(3)
    }
  })
})

describe('Two-Stage createFlowMentorHandler orchestration & fail-closed API gate', () => {
  test('clarify route finishes in 1 LLM call (zero Stage-2 calls)', async () => {
    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(
        makeRouter({
          route: 'clarify',
          clarificationQuestion: 'Which node do you want to remove?',
          clarificationChoices: ['Server A', 'Server B'],
        }),
      ),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1, nodeEnv: 'development' })
    const handler = createFlowMentorHandler({ transport, policy })

    const { response, meta } = await handler(makeRequest({ question: 'Remove that' }))
    expect(response).toMatchObject({ ok: true, decision: 'clarify', proposedPatch: null })
    expect(meta.route).toBe('clarify')
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(policy.stats().settled).toBe(1)
  })

  test('patch route automatically repairs an orphan node on attempt 0 inside 1 atomic gate turn', async () => {
    const orphanPatch: PatchExecOutput = {
      ...makePatchExec(),
      addEdges: [], // disconnected Server C on attempt 0!
    }
    const fixedPatch: PatchExecOutput = makePatchExec()

    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(makeRouter({ route: 'patch_flow' })),
      jsonReply(orphanPatch),
      jsonReply(fixedPatch),
    ])
    const policy = createDevEvalPolicy({ maxCalls: 5, maxInr: 1, nodeEnv: 'development' })
    const handler = createFlowMentorHandler({ transport, policy })

    const { response } = await handler(makeRequest())
    expect(response.ok).toBe(true)
    if (response.ok) {
      expect(response.decision).toBe('propose_patch')
      expect(response.proposedPatch?.addEdges).toHaveLength(1)
      expect(findAddedOrphanNodeIds(LB_FLOW, response.proposedPatch!)).toEqual([])
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3) // 1 router + 1 orphan attempt + 1 repair retry
    expect(policy.stats().settled).toBe(1)
  })

  test('respond route passes multi-turn history and returns KaTeX equation on blank canvas', async () => {
    const respondExec: RespondExecOutput = {
      caption: 'Use the quadratic formula to solve ax^2 + bx + c = 0.',
      explanation: 'Plug a=1, b=-5, c=6 to get roots x=2 and x=3.',
      equationLatex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    }
    const { fetchImpl, transport } = mockSequenceTransport([
      jsonReply(makeRouter({ route: 'respond', highlightNodeIds: [] })),
      jsonReply(respondExec),
    ])
    const handler = createFlowMentorHandler({
      transport,
      policy: createDevEvalPolicy({ maxCalls: 5, maxInr: 1, nodeEnv: 'development' }),
    })

    const { response } = await handler(
      makeRequest({
        flow: { nodes: [], edges: [] },
        question: 'Explain the quadratic formula',
        history: [
          { role: 'user', content: 'Hi' },
          { role: 'assistant', content: 'Ask me any math or diagram question!' },
        ],
      }),
    )
    expect(response).toMatchObject({
      ok: true,
      decision: 'respond',
      equationLatex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(2)
    const routerBody = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))
    expect(routerBody.messages).toHaveLength(4) // system + 2 history + current user
  })

  test('guest call fails closed with 401 AUTH_REQUIRED and makes 0 provider fetches', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const req = new Request('http://localhost/api/mentor/flow', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(makeRequest()),
    })
    const res = await flowMentorRoute(req)
    expect(res.status).toBe(401)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
    expect(await res.json()).toEqual({
      ok: false,
      turnId: 'flow-turn-1',
      code: 'AUTH_REQUIRED',
      fallback: 'guided',
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  test('does NOT retry on 429 and never logs raw learner question text', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { fetchImpl, transport } = mockSequenceTransport([
      () => new Response('rate limited', { status: 429 }),
    ])
    const handler = createFlowMentorHandler({
      transport,
      policy: createDevEvalPolicy({ maxCalls: 5, maxInr: 1, nodeEnv: 'development' }),
    })

    const secretPrompt = 'UNIQUE_FLOW_LEARNER_SECRET_999 add server C'
    const { response } = await handler(makeRequest({ question: secretPrompt }))
    expect(response).toEqual({
      ok: false,
      turnId: 'flow-turn-1',
      code: 'UNAVAILABLE',
      fallback: 'guided',
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const logged = errSpy.mock.calls.flat().join(' ')
    expect(logged).not.toContain('UNIQUE_FLOW_LEARNER_SECRET_999')
  })
})
