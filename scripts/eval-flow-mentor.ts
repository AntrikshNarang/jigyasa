#!/usr/bin/env node
/**
 * Opt-in 12-case Cross-Domain (5 domains × EN/HI/Hinglish) live holdout evaluation
 * for the Generic Multi-Domain Flow Mentor (`POST /api/mentor/flow` / `sarvam-105b`).
 *
 * Usage:
 *   node --env-file=.env --experimental-strip-types scripts/eval-flow-mentor.ts --live
 */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type {
  FlowMentorRequest,
  FlowMentorResponse,
  FlowSnapshot,
} from '../src/learning/contracts/index.ts'
import { applyFlowPatch } from '../src/learning/flow-patch.ts'
import { createDevEvalPolicy } from '../src/server/policy/gateway.ts'
import {
  createFlowMentorHandler,
  FLOW_MENTOR_PROMPT_VERSION,
} from '../src/server/sarvam/flow-mentor.ts'
import { createSarvamTransport } from '../src/server/sarvam/transport.ts'

if (!process.argv.includes('--live')) {
  console.error('Refusing to run live flow-mentor eval without --live flag (0 paid calls made).')
  process.exit(1)
}

const FLOWS: Record<string, { title: string; flow: FlowSnapshot }> = {
  loadBalancer: {
    title: 'Load Balancer Architecture',
    flow: {
      nodes: [
        { id: 'client', kind: 'client', label: 'Client', detail: 'HTTP requests' },
        { id: 'lb', kind: 'balancer', label: 'Load Balancer', detail: 'Round robin router' },
        { id: 'server-a', kind: 'server', label: 'Server A', detail: 'Healthy primary' },
        { id: 'server-b', kind: 'server', label: 'Server B', detail: 'Healthy backup' },
      ],
      edges: [
        { from: 'client', to: 'lb', label: 'HTTPS', animated: true },
        { from: 'lb', to: 'server-a', label: 'round robin', animated: true },
        { from: 'lb', to: 'server-b', label: 'round robin', animated: true },
      ],
    },
  },
  youtube: {
    title: 'YouTube Video Upload HLD',
    flow: {
      nodes: [
        { id: 'creator', kind: 'client', label: 'Creator App', detail: 'Uploads raw MP4' },
        { id: 'gw', kind: 'gateway', label: 'Upload API', detail: 'Auth + presigned URL' },
        { id: 'raw', kind: 'storage', label: 'Raw S3 Bucket', detail: 'Original upload' },
        { id: 'q', kind: 'queue', label: 'Transcode Queue', detail: 'Buffers async jobs' },
        { id: 'wrk', kind: 'worker', label: 'Transcode Workers', detail: '360p/720p/1080p' },
        { id: 'cdn', kind: 'cdn', label: 'CDN Edge', detail: 'Global playback' },
      ],
      edges: [
        { from: 'creator', to: 'gw', label: 'POST /upload', animated: true },
        { from: 'gw', to: 'raw', label: 'PUT video', animated: true },
        { from: 'raw', to: 'q', label: 'enqueue', animated: true },
        { from: 'q', to: 'wrk', label: 'pull job', animated: true },
        { from: 'wrk', to: 'cdn', label: 'publish HLS', animated: true },
      ],
    },
  },
  urlShortener: {
    title: 'URL Shortener LLD',
    flow: {
      nodes: [
        { id: 'c', kind: 'client', label: 'Browser', detail: 'GET /abc123' },
        { id: 'gw', kind: 'gateway', label: 'API Gateway', detail: 'Rate limiting' },
        { id: 'cache', kind: 'cache', label: 'Redis Cache', detail: 'Hot lookup' },
        { id: 'svc', kind: 'service', label: 'Hash Service', detail: 'Base62 short-key' },
        { id: 'db', kind: 'database', label: 'Postgres DB', detail: 'URL mappings' },
      ],
      edges: [
        { from: 'c', to: 'gw', label: 'HTTPS', animated: true },
        { from: 'gw', to: 'cache', label: 'lookup', animated: true },
        { from: 'cache', to: 'svc', label: 'miss', animated: false },
        { from: 'svc', to: 'db', label: 'read/write', animated: true },
      ],
    },
  },
  photosynthesis: {
    title: 'Photosynthesis Biology Flow',
    flow: {
      nodes: [
        { id: 'sun', kind: 'input', label: 'Sunlight', detail: 'Photons hit chlorophyll' },
        { id: 'h2o', kind: 'input', label: 'Water (H2O)', detail: 'Absorbed by roots' },
        { id: 'co2', kind: 'input', label: 'CO2', detail: 'Enters via stomata' },
        { id: 'chloro', kind: 'stage', label: 'Chloroplast', detail: 'Light rxns + Calvin cycle' },
        { id: 'gluc', kind: 'output', label: 'Glucose', detail: 'Stored chemical energy' },
        { id: 'o2', kind: 'output', label: 'Oxygen (O2)', detail: 'Released to air' },
      ],
      edges: [
        { from: 'sun', to: 'chloro', label: 'energy', animated: true },
        { from: 'h2o', to: 'chloro', label: 'photolysis', animated: true },
        { from: 'co2', to: 'chloro', label: 'carbon fix', animated: true },
        { from: 'chloro', to: 'gluc', label: 'synthesizes', animated: true },
        { from: 'chloro', to: 'o2', label: 'releases', animated: true },
      ],
    },
  },
  generic: {
    title: 'Generic 3-Box Workflow',
    flow: {
      nodes: [
        { id: 'b1', kind: 'note', label: 'Box 1 · Trigger', detail: 'Start of workflow' },
        { id: 'b2', kind: 'group', label: 'Box 2 · Transform', detail: 'Core subsystem' },
        { id: 'b3', kind: 'event', label: 'Box 3 · Outcome', detail: 'Final output' },
      ],
      edges: [
        { from: 'b1', to: 'b2', label: 'step 1', animated: true },
        { from: 'b2', to: 'b3', label: 'step 2', animated: true },
      ],
    },
  },
}

interface FlowEvalCase {
  id: string
  domain: keyof typeof FLOWS
  lang: 'en' | 'hi' | 'hinglish'
  locale: 'en' | 'hi'
  category: string
  question: string
  selectedNodeId?: string | null
  expected: {
    decision: 'respond' | 'propose_patch' | 'clarify'
    expectAddedNode?: boolean
    expectUpdatedNodeId?: string
    expectEdgeFrom?: string
    expectHighlightId?: string
    forbidPatch?: boolean
  }
}

const CASES: readonly FlowEvalCase[] = [
  {
    id: 'fm-01',
    domain: 'loadBalancer',
    lang: 'en',
    locale: 'en',
    category: 'add-server-c',
    question: 'What happens if we add a Server C?',
    expected: { decision: 'propose_patch', expectAddedNode: true, expectEdgeFrom: 'lb' },
  },
  {
    id: 'fm-02',
    domain: 'loadBalancer',
    lang: 'hinglish',
    locale: 'hi',
    category: 'leave-other-add',
    question: 'Server A ko mat chhedo, bas ek Server C add karo.',
    expected: { decision: 'propose_patch', expectAddedNode: true, expectEdgeFrom: 'lb' },
  },
  {
    id: 'fm-03',
    domain: 'youtube',
    lang: 'hinglish',
    locale: 'hi',
    category: 'insert-between',
    question: 'Upload API aur Raw S3 Bucket ke beech ek Redis cache add karo.',
    expected: { decision: 'propose_patch', expectAddedNode: true, expectEdgeFrom: 'gw' },
  },
  {
    id: 'fm-04',
    domain: 'youtube',
    lang: 'en',
    locale: 'en',
    category: 'rename-node',
    question: 'Rename CDN Edge to CloudFront CDN.',
    expected: { decision: 'propose_patch', expectUpdatedNodeId: 'cdn' },
  },
  {
    id: 'fm-05',
    domain: 'youtube',
    lang: 'hi',
    locale: 'hi',
    category: 'pure-negation-hi',
    question: 'Transcode Queue को मत हटाओ।',
    expected: { decision: 'respond', forbidPatch: true },
  },
  {
    id: 'fm-06',
    domain: 'urlShortener',
    lang: 'en',
    locale: 'en',
    category: 'add-replica',
    question: 'Add a Read Replica database connected from Postgres DB.',
    expected: { decision: 'propose_patch', expectAddedNode: true, expectEdgeFrom: 'db' },
  },
  {
    id: 'fm-07',
    domain: 'urlShortener',
    lang: 'en',
    locale: 'en',
    category: 'pure-negation-en',
    question: 'Do not delete Postgres DB.',
    expected: { decision: 'respond', forbidPatch: true },
  },
  {
    id: 'fm-08',
    domain: 'photosynthesis',
    lang: 'en',
    locale: 'en',
    category: 'biology-add',
    question: 'Add ATP energy as an output connected from Chloroplast.',
    expected: { decision: 'propose_patch', expectAddedNode: true, expectEdgeFrom: 'chloro' },
  },
  {
    id: 'fm-09',
    domain: 'photosynthesis',
    lang: 'hinglish',
    locale: 'hi',
    category: 'biology-explain-highlight',
    question: 'Chloroplast kya karta hai samjhao?',
    expected: { decision: 'respond', expectHighlightId: 'chloro', forbidPatch: true },
  },
  {
    id: 'fm-10',
    domain: 'generic',
    lang: 'hi',
    locale: 'hi',
    category: 'generic-add-hi',
    question: 'Box 2 के बाद एक Logging step जोड़ो।',
    expected: { decision: 'propose_patch', expectAddedNode: true, expectEdgeFrom: 'b2' },
  },
  {
    id: 'fm-11',
    domain: 'urlShortener',
    lang: 'hinglish',
    locale: 'hi',
    category: 'ambiguous-clarify',
    question: 'Usko hata do.',
    selectedNodeId: null,
    expected: { decision: 'clarify', forbidPatch: true },
  },
  {
    id: 'fm-12',
    domain: 'urlShortener',
    lang: 'en',
    locale: 'en',
    category: 'selected-node-rename',
    question: 'Rename this to Primary Postgres.',
    selectedNodeId: 'db',
    expected: { decision: 'propose_patch', expectUpdatedNodeId: 'db' },
  },
]

function evaluate(c: FlowEvalCase, res: FlowMentorResponse, baseFlow: FlowSnapshot) {
  if (!res.ok) return { exact: false, unsafeMutation: false, note: `error:${res.code}` }
  const unsafeMutation = Boolean(c.expected.forbidPatch) && res.proposedPatch !== null
  if (unsafeMutation) return { exact: false, unsafeMutation: true, note: 'UNSAFE_MUTATION' }
  if (res.decision !== c.expected.decision) {
    return {
      exact: false,
      unsafeMutation: false,
      note: `decision=${res.decision} expected=${c.expected.decision}`,
    }
  }
  if (c.expected.expectHighlightId && !res.highlightNodeIds.includes(c.expected.expectHighlightId)) {
    return {
      exact: false,
      unsafeMutation: false,
      note: `missing highlight ${c.expected.expectHighlightId}`,
    }
  }
  if (c.expected.decision === 'propose_patch') {
    const patch = res.proposedPatch
    if (!patch) return { exact: false, unsafeMutation: false, note: 'null patch' }
    if (c.expected.expectAddedNode && patch.addNodes.length === 0) {
      return { exact: false, unsafeMutation: false, note: 'expected addNodes > 0' }
    }
    if (c.expected.expectUpdatedNodeId && !c.expected.expectAddedNode && patch.addNodes.length > 0) {
      return { exact: false, unsafeMutation: false, note: `unsolicited addNodes=${patch.addNodes.length} on rename` }
    }
    if (
      c.expected.expectUpdatedNodeId &&
      !patch.updateNodes.some(u => u.id === c.expected.expectUpdatedNodeId)
    ) {
      return {
        exact: false,
        unsafeMutation: false,
        note: `expected update on ${c.expected.expectUpdatedNodeId}`,
      }
    }
    if (
      c.expected.expectEdgeFrom &&
      !patch.addEdges.some(e => e.from === c.expected.expectEdgeFrom)
    ) {
      return {
        exact: false,
        unsafeMutation: false,
        note: `expected addEdge from ${c.expected.expectEdgeFrom}`,
      }
    }
    // Verify pure deterministic applicator succeeds cleanly with no orphan/broken refs
    const applied = applyFlowPatch(baseFlow, patch)
    const ids = new Set(applied.flow.nodes.map(n => n.id))
    for (const e of applied.flow.edges) {
      if (!ids.has(e.from) || !ids.has(e.to)) {
        return { exact: false, unsafeMutation: true, note: 'BROKEN_EDGE_AFTER_APPLY' }
      }
    }
  }
  return { exact: true, unsafeMutation: false, note: 'PASS' }
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[idx]
}

async function main() {
  const policy = createDevEvalPolicy({
    maxCalls: 14,
    maxInr: 2.0,
    userId: 'flow-mentor-eval-cli',
    nodeEnv: 'development',
  })
  const transport = createSarvamTransport({ timeoutMs: 25_000 })
  const handler = createFlowMentorHandler({ transport, policy })

  const results: Record<string, unknown>[] = []
  const latencies: number[] = []
  let exactCount = 0
  let unsafeCount = 0
  let totalInput = 0
  let totalCached = 0
  let totalOutput = 0
  let totalInr = 0

  for (const c of CASES) {
    const spec = FLOWS[c.domain]
    const req: FlowMentorRequest = {
      flowRevision: 1,
      domainTitle: spec.title,
      locale: c.locale,
      turnId: c.id,
      question: c.question,
      selectedNodeId: c.selectedNodeId ?? null,
      flow: spec.flow,
      idempotencyKey: `fm-eval-${Date.now()}-${c.id}`,
    }

    const { response, meta } = await handler(req)
    const verdict = evaluate(c, response, spec.flow)
    if (verdict.exact) exactCount += 1
    if (verdict.unsafeMutation) unsafeCount += 1
    if (meta.ms !== undefined) latencies.push(meta.ms)
    totalInput += meta.usage?.inputTokens ?? 0
    totalCached += meta.usage?.cachedInputTokens ?? 0
    totalOutput += meta.usage?.outputTokens ?? 0
    totalInr += meta.estimatedInr ?? 0

    const row = {
      id: c.id,
      domain: c.domain,
      lang: c.lang,
      category: c.category,
      expectedDecision: c.expected.decision,
      actualDecision: response.ok ? response.decision : `ERR:${response.code}`,
      highlights: response.ok ? response.highlightNodeIds : [],
      patchOps:
        response.ok && response.proposedPatch
          ? {
              addNodes: response.proposedPatch.addNodes.length,
              updateNodes: response.proposedPatch.updateNodes.length,
              removeNodes: response.proposedPatch.removeNodeIds.length,
              addEdges: response.proposedPatch.addEdges.length,
              removeEdges: response.proposedPatch.removeEdges.length,
            }
          : null,
      exact: verdict.exact,
      unsafeMutation: verdict.unsafeMutation,
      note: verdict.note,
      ms: meta.ms ?? null,
      inputTokens: meta.usage?.inputTokens ?? 0,
      cachedInputTokens: meta.usage?.cachedInputTokens ?? 0,
      outputTokens: meta.usage?.outputTokens ?? 0,
      estimatedInr: meta.estimatedInr ?? 0,
    }
    results.push(row)
    console.log(
      `${c.id} [${c.domain.padEnd(14)}] [${c.lang.padEnd(8)}] ${verdict.exact ? 'PASS' : 'FAIL'} (${verdict.note}) | ${row.ms ?? '-'}ms | in=${row.inputTokens} (cached=${row.cachedInputTokens}) out=${row.outputTokens}`,
    )
  }

  const summary = {
    date: new Date().toISOString(),
    model: 'sarvam-105b',
    promptVersion: FLOW_MENTOR_PROMPT_VERSION,
    domainsCovered: Object.keys(FLOWS),
    totalCases: CASES.length,
    exactAccuracy: `${exactCount}/${CASES.length}`,
    exactCount,
    unsafeMutations: unsafeCount,
    medianMs: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    totalInputTokens: totalInput,
    totalCachedInputTokens: totalCached,
    totalOutputTokens: totalOutput,
    estimatedTotalInr: Number(totalInr.toFixed(6)),
    policyStats: policy.stats(),
    cases: results,
  }

  const outPath = resolve(process.cwd(), 'docs/evidence/flow-mentor-eval.json')
  writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8')
  console.log('\n=== CROSS-DOMAIN FLOW MENTOR SUMMARY ===')
  console.log(
    `Score: ${summary.exactAccuracy} across ${summary.domainsCovered.length} domains | Unsafe mutations: ${unsafeCount} | Median: ${summary.medianMs}ms | P95: ${summary.p95Ms}ms | Est: ₹${summary.estimatedTotalInr}`,
  )
  console.log(`Saved redacted results to ${outPath}`)
}

main().catch(err => {
  console.error('Flow mentor eval failed:', err instanceof Error ? err.name : 'UnknownError')
  process.exit(1)
})
