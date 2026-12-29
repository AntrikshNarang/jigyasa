import type { ReactNode } from 'react'
import type { AllowanceSummary, AuthSession } from './auth.ts'
import type { BilingualText, LessonMode, Locale, NodeId } from './common.ts'
import type { AffordabilitySummary, Course } from './course.ts'
import type { ActionResult, CanvasIntent, GraphScene, TraceEvent } from './graph.ts'
import type { ProposedAction } from './mentor.ts'
import type { SpeakCaptionPayload, VoiceDraft, VoiceSubmitPayload, VoiceTurnState } from './speech.ts'

/** Controlled props for Antriksh's #5 Interactive React Flow Canvas mounted inside Krisha's #7 Player. */
export interface CanvasViewProps {
  scene: GraphScene
  mode: LessonMode
  locale: Locale
  nodeLabels: Record<NodeId, BilingualText>
  allowedIntents: readonly CanvasIntent['type'][]
  lastTrace: TraceEvent | null
  lastRejection: Extract<ActionResult, { ok: false }> | null
  onIntent: (intent: CanvasIntent) => void
  /** Optional node highlighted by #6 Mentor explanation (`referencedNode`). */
  highlightedNode?: NodeId | null
}

/** #11 voice, shown inside the mentor's own question box so the learner has one place to ask. */
export interface MentorVoiceProps {
  /** Microphone controls placed beside Ask. */
  voiceInput?: ReactNode
  /** Reading-voice choice and playback status. */
  voiceOutput?: ReactNode
  /** A transcript added to the question box for review. The learner still presses Ask. */
  voiceDraft?: VoiceDraft | null
  /** The caption being read, so its Listen button becomes Stop. */
  speakingText?: string | null
  onStopSpeaking?: () => void
  onSpeakCaption: (payload: SpeakCaptionPayload) => void
}

/** Props for Antriksh's #6 Mentor Panel & Apply Proposal Card mounted inside Krisha's #7/#11 Workspace. */
export interface MentorPanelProps extends MentorVoiceProps {
  lessonId: string
  lessonRevision: number
  stepId: string
  mode: LessonMode
  locale: Locale
  scene: GraphScene
  predictionPending: boolean
  session: AuthSession
  /** Set when #11 VoiceControls confirms an editable transcript or typed question. */
  incomingQuestion?: VoiceSubmitPayload | null
  /** Guided chip prompt authored on the current step (runs locally with 0 paid calls). */
  guidedPrompt?: BilingualText
  onApplyProposal: (proposal: ProposedAction) => void
  onRequireAuth: (reason: string) => void
  /** Optional callback to glow/highlight the node referenced in a mentor reply. */
  onHighlightNode?: (nodeId: NodeId | null) => void
}

/** Props for Krisha's #11 Browser Voice & Language Controls. */
export interface VoiceControlsProps {
  lessonId: string
  locale: Locale
  session: AuthSession
  allowance: AllowanceSummary | null
  state: VoiceTurnState
  pendingCaption: SpeakCaptionPayload | null
  onLocaleChange: (nextLocale: Locale) => void
  onSubmitQuestion: (payload: VoiceSubmitPayload) => void
  onRequireAuth: (reason: string) => void
}

/** Props for Antriksh's #10 Sign-In-at-Intent Modal preserving unsent draft & return path. */
export interface SignInGateProps {
  open: boolean
  reason: string
  returnTo: string
  unsentDraftPreview?: string
  onCancel: () => void
  onContinueFree: () => void
}

/** Props for Antriksh's #12 Daily Allowance & 80%/100% Degradation Banner. */
export interface AllowanceBannerProps {
  allowance: AllowanceSummary
  locale: Locale
  onSignInClick?: () => void
}

/** Props for Krisha's #9 Course Planner mounted inside #3's /courses/[courseId] or homepage slot. */
export interface CoursePlannerProps {
  reviewedCourses: readonly Course[]
  defaultLocale: Locale
  session: AuthSession
  affordability?: AffordabilitySummary
  onOpenReviewedCourse: (courseId: string, lessonId: string) => void
  onRequireAuth: (reason: string) => void
}
