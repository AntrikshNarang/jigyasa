import { z } from 'zod'
import { LabelSchema, LocaleSchema, LongTextSchema, ShortIdSchema } from './common.ts'
import { GenericNodeKindSchema } from '../skills/runtime-schema.ts'

export const FlowNodeSnapshotSchema = z.strictObject({
  id: z.string().trim().min(1).max(48),
  kind: GenericNodeKindSchema,
  label: z.string().trim().min(1).max(80),
  detail: z.string().trim().max(200),
})
export type FlowNodeSnapshot = z.infer<typeof FlowNodeSnapshotSchema>

export const FlowEdgeSnapshotSchema = z.strictObject({
  from: z.string().trim().min(1).max(48),
  to: z.string().trim().min(1).max(48),
  label: z.string().trim().max(60),
  animated: z.boolean(),
})
export type FlowEdgeSnapshot = z.infer<typeof FlowEdgeSnapshotSchema>

export const FlowSnapshotSchema = z.strictObject({
  nodes: z.array(FlowNodeSnapshotSchema).max(24),
  edges: z.array(FlowEdgeSnapshotSchema).max(40),
})
export type FlowSnapshot = z.infer<typeof FlowSnapshotSchema>

export const FlowNodeUpdateSchema = z.strictObject({
  id: ShortIdSchema,
  label: z.string().trim().min(1).max(80).nullable(),
  detail: z.string().trim().min(1).max(200).nullable(),
  kind: GenericNodeKindSchema.nullable(),
})
export type FlowNodeUpdate = z.infer<typeof FlowNodeUpdateSchema>

export const FlowEdgeRefSchema = z.strictObject({
  from: ShortIdSchema,
  to: ShortIdSchema,
})
export type FlowEdgeRef = z.infer<typeof FlowEdgeRefSchema>

export const FlowChatTurnSchema = z.strictObject({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(400),
})
export type FlowChatTurn = z.infer<typeof FlowChatTurnSchema>

/**
 * Bounded, schema-validated incremental graph patch proposed by the generic Flow Mentor.
 * NEVER applied automatically — always requires explicit learner Apply confirmation
 * and monotonic `flowRevision` match.
 */
export const FlowPatchSchema = z.strictObject({
  flowRevision: z.number().int().nonnegative(),
  summary: LabelSchema,
  addNodes: z.array(FlowNodeSnapshotSchema).max(4),
  updateNodes: z.array(FlowNodeUpdateSchema).max(3),
  removeNodeIds: z.array(ShortIdSchema).max(2),
  addEdges: z.array(FlowEdgeSnapshotSchema).max(6),
  removeEdges: z.array(FlowEdgeRefSchema).max(5),
})
export type FlowPatch = z.infer<typeof FlowPatchSchema>

/**
 * Full-diagram replacement proposal (e.g. swapping Upload flow -> Streaming flow,
 * switching domain, or creating a brand-new flow on a blank canvas).
 * Also strictly waits for explicit Apply + monotonic `flowRevision` match.
 */
export const ReplaceFlowProposalSchema = z.strictObject({
  flowRevision: z.number().int().nonnegative(),
  title: z.string().trim().min(2).max(100),
  summary: LabelSchema,
  nodes: z.array(FlowNodeSnapshotSchema).min(2).max(8),
  edges: z.array(FlowEdgeSnapshotSchema).min(1).max(14),
})
export type ReplaceFlowProposal = z.infer<typeof ReplaceFlowProposalSchema>

export const FlowClarificationSchema = z.strictObject({
  question: LabelSchema,
  choices: z.array(LabelSchema).min(2).max(5),
})
export type FlowClarification = z.infer<typeof FlowClarificationSchema>

export const FlowMentorRequestSchema = z.strictObject({
  flowRevision: z.number().int().nonnegative(),
  domainTitle: z.string().trim().min(1).max(120).optional(),
  locale: LocaleSchema,
  turnId: ShortIdSchema,
  question: LongTextSchema,
  selectedNodeId: ShortIdSchema.nullable(),
  flow: FlowSnapshotSchema,
  /** Optional prior conversation turns (<=6) for natural multi-turn follow-ups. */
  history: z.array(FlowChatTurnSchema).max(6).optional(),
  idempotencyKey: ShortIdSchema,
})
export type FlowMentorRequest = z.infer<typeof FlowMentorRequestSchema>

export const FlowMentorResponseSchema = z.discriminatedUnion('ok', [
  z.strictObject({
    ok: z.literal(true),
    source: z.enum(['guided', 'fixture', 'live']),
    turnId: ShortIdSchema,
    flowRevision: z.number().int().nonnegative(),
    locale: LocaleSchema,
    decision: z.enum(['respond', 'propose_patch', 'propose_replace', 'clarify']),
    caption: LongTextSchema,
    explanation: LongTextSchema.nullable(),
    equationLatex: z.string().trim().max(240).nullable(),
    highlightNodeIds: z.array(ShortIdSchema).max(4),
    clarification: FlowClarificationSchema.nullable(),
    proposedPatch: FlowPatchSchema.nullable(),
    proposedReplace: ReplaceFlowProposalSchema.nullable(),
  }).refine(
    res =>
      res.decision === 'clarify' || res.decision === 'respond'
        ? res.proposedPatch === null && res.proposedReplace === null
        : true,
    'Non-mutation responses must carry no executable proposedPatch or proposedReplace',
  ),
  z.strictObject({
    ok: z.literal(false),
    turnId: ShortIdSchema,
    code: z.enum([
      'AUTH_REQUIRED',
      'PAID_DISABLED',
      'QUOTA_EXCEEDED',
      'STALE_REVISION',
      'INVALID_MODEL_OUTPUT',
      'UNAVAILABLE',
    ]),
    fallback: z.literal('guided'),
  }),
])
export type FlowMentorResponse = z.infer<typeof FlowMentorResponseSchema>
