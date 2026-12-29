'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronRight,
  HelpCircle,
  Loader2,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react'
import type {
  GraphScene,
  LessonMode,
  Locale,
  MentorBlock,
  MentorPanelProps,
  MentorRequest,
  MentorResponse,
  NodeId,
  ProposedAction,
  VoiceDraft,
} from '../../learning/contracts/index.ts'
import { describeGraphScene } from '../../learning/simulation.ts'
import { emitQuotaExceededToast } from '../canvas/FeedbackToast.tsx'
import { cn } from '../cn.ts'
import { detectTtsLanguageForText, formatDetectedSpeechLanguage } from '../voice/copy.ts'

interface GuidedChip {
  id: string
  label: { en: string; hi: string }
  caption: { en: string; hi: string }
  explanation: { en: string; hi: string }
  buildAction?: (sceneRevision: number) => ProposedAction
}

function getGuidedChipsForMode(mode: LessonMode): readonly GuidedChip[] {
  if (mode === 'learn') {
    return [
      {
        id: 'fail-a',
        label: { en: 'What if Server A fails?', hi: 'अगर Server A बंद हो जाए?' },
        caption: {
          en: 'Guided check: take Server A offline and see whether the load balancer notices before a health check.',
          hi: 'गाइडेड जाँच: Server A को ऑफ़लाइन करें और देखें कि हेल्थ चेक से पहले लोड बैलेंसर को पता चलता है या नहीं।',
        },
        explanation: {
          en: 'Without a health check, the load balancer still keeps Server A in its eligible list even though A is offline.',
          hi: 'हेल्थ चेक के बिना लोड बैलेंसर अभी भी Server A को योग्य मानता है, चाहे वह बंद हो चुका हो।',
        },
        buildAction: sceneRevision => ({
          type: 'setAvailability',
          target: 'A',
          online: false,
          sceneRevision,
          summary: 'Take Server A offline (guided example)',
        }),
      },
      {
        id: 'run-health',
        label: { en: 'Guide: run health check', hi: 'गाइड: हेल्थ चेक चलाएँ' },
        caption: {
          en: 'Guided check: probe both servers so the load balancer updates which backends are eligible.',
          hi: 'गाइडेड जाँच: दोनों सर्वरों की जाँच करें ताकि लोड बैलेंसर योग्य सर्वर सूची अपडेट करे।',
        },
        explanation: {
          en: 'A health check marks unreachable servers ineligible so future requests route only to healthy servers.',
          hi: 'हेल्थ चेक बंद सर्वर को हटाकर आगे की रिक्वेस्ट केवल स्वस्थ सर्वर पर भेजता है।',
        },
        buildAction: sceneRevision => ({
          type: 'checkHealth',
          sceneRevision,
          summary: 'Run load balancer health check',
        }),
      },
      {
        id: 'why-health',
        label: { en: 'Why health checks matter?', hi: 'हेल्थ चेक क्यों ज़रूरी हैं?' },
        caption: {
          en: 'Availability and eligibility are separate: a crashed server still receives traffic until a health check detects it.',
          hi: 'उपलब्धता और योग्यता अलग हैं: बंद सर्वर पर तब तक ट्रैफ़िक जाता है जब तक हेल्थ चेक उसे पकड़ न ले।',
        },
        explanation: {
          en: 'Load balancers rely on periodic probes rather than instant telepathy — that is why health checks prevent repeated errors.',
          hi: 'लोड बैलेंसर नियमित जाँच (probes) पर निर्भर करते हैं ताकि बार-बार असफल रिक्वेस्ट रोकी जा सकें।',
        },
      },
    ]
  }
  if (mode === 'draw') {
    return [
      {
        id: 'why-backup',
        label: { en: 'Why do we need a backup server?', hi: 'बैकअप सर्वर क्यों ज़रूरी है?' },
        caption: {
          en: 'With only Server A wired, any crash on A drops all traffic. Add Server B and wire Load balancer → Server B.',
          hi: 'केवल Server A होने पर उसके बंद होते ही पूरा ट्रैफ़िक रुक जाता है। Server B जोड़ें और Load balancer → Server B कनेक्ट करें।',
        },
        explanation: {
          en: 'Redundancy needs two independent paths from the load balancer so traffic can fail over cleanly.',
          hi: 'विश्वसनीयता के लिए लोड बैलेंसर से दो अलग सर्वर पथ होना ज़रूरी है।',
        },
      },
      {
        id: 'draw-health',
        label: { en: 'Check health after wiring', hi: 'कनेक्ट के बाद हेल्थ चेक' },
        caption: {
          en: 'Once Server B is wired, run a health check to confirm both backends are eligible.',
          hi: 'Server B जुड़ने के बाद हेल्थ चेक चलाएँ ताकि दोनों बैकएंड योग्य दिखें।',
        },
        explanation: {
          en: 'Health checks verify that your newly wired server is reachable through the load balancer.',
          hi: 'हेल्थ चेक पुष्टि करता है कि नया जुड़ा सर्वर लोड बैलेंसर से पहुँच योग्य है।',
        },
        buildAction: sceneRevision => ({
          type: 'checkHealth',
          sceneRevision,
          summary: 'Run load balancer health check',
        }),
      },
    ]
  }
  return [
    {
      id: 'test-hint',
      label: { en: 'Hint for repair', hi: 'मरम्मत के लिए संकेत' },
      caption: {
        en: 'Check which healthy server is still disconnected from the load balancer before predicting the next request.',
        hi: 'अगली रिक्वेस्ट का अनुमान लगाने से पहले देखें कौन सा स्वस्थ सर्वर लोड बैलेंसर से जुड़ा नहीं है।',
      },
      explanation: {
        en: 'Repair the missing link first, then run a health check so the load balancer refreshes eligibility.',
        hi: 'पहले छूटा हुआ लिंक जोड़ें, फिर हेल्थ चेक चलाकर पात्रता अपडेट करें।',
      },
    },
    {
      id: 'test-health',
      label: { en: 'Guide: run health check', hi: 'गाइड: हेल्थ चेक चलाएँ' },
      caption: {
        en: 'Run a health check to let the load balancer observe which servers are reachable now.',
        hi: 'हेल्थ चेक चलाएँ ताकि लोड बैलेंसर वर्तमान उपलब्ध सर्वरों को पहचान सके।',
      },
      explanation: {
        en: 'After repairing the link, a health check updates eligibility without guessing.',
        hi: 'लिंक ठीक करने के बाद हेल्थ चेक पात्रता अपडेट करता है।',
      },
      buildAction: sceneRevision => ({
        type: 'checkHealth',
        sceneRevision,
        summary: 'Run load balancer health check',
      }),
    },
  ]
}

interface ActiveMentorReply {
  id: string
  userQuestion?: string
  source: 'guided' | 'fixture' | 'live'
  sceneRevision: number
  caption: string
  blocks: readonly MentorBlock[]
  proposedAction: ProposedAction | null
  applied?: boolean
}

export interface ExtendedMentorPanelProps extends MentorPanelProps {
  /** Optional override for tests or custom transport endpoint (defaults to `/api/mentor/turn`). */
  endpoint?: string
  /** Optional initial fixture reply for offline visual preview / testing. */
  previewReply?: Omit<ActiveMentorReply, 'id'> | null
}

/**
 * In-Lesson Contextual Mentor Panel (#6).
 * Strictly implements `MentorPanelProps` (src/learning/contracts/ui.ts) for 1-line plug-in
 * into Krisha's #7 Lesson Player and #11 VoiceControls.
 */
export function MentorPanel({
  lessonId,
  lessonRevision,
  stepId,
  mode,
  locale,
  scene,
  predictionPending,
  session,
  incomingQuestion,
  voiceInput,
  voiceOutput,
  voiceDraft,
  speakingText = null,
  onStopSpeaking,
  guidedPrompt,
  onApplyProposal,
  onSpeakCaption,
  onRequireAuth,
  onHighlightNode,
  endpoint = '/api/mentor/turn',
  previewReply = null,
}: ExtendedMentorPanelProps) {
  const draftStorageKey = `jigyasa.mentor.draft.${lessonId}`
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null)

  // Restore any unsent draft preserved across Google OAuth redirect or cancellation (never auto-sends!)
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(draftStorageKey)
      if (saved && saved.trim()) {
        setDraft(prev => (prev ? prev : saved))
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, [draftStorageKey])

  const updateDraft = useCallback(
    (value: string) => {
      setDraft(value)
      try {
        if (value.trim()) sessionStorage.setItem(draftStorageKey, value)
        else sessionStorage.removeItem(draftStorageKey)
      } catch {
        // Ignore storage errors
      }
    },
    [draftStorageKey],
  )
  // A transcript joins the question box for checking. Nothing is sent until the learner presses Ask.
  const [review, setReview] = useState<{ draft: VoiceDraft; before: string } | null>(null)
  const questionRef = useRef<HTMLTextAreaElement | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  useEffect(() => {
    if (!voiceDraft) return
    const before = draftRef.current
    updateDraft(before.trim() ? `${before.trim()} ${voiceDraft.text}` : voiceDraft.text)
    setReview({ draft: voiceDraft, before })
    questionRef.current?.focus()
  }, [voiceDraft, updateDraft])

  /** The request in progress. Cancelling it means a late reply is ignored. */
  const activeRequest = useRef<AbortController | null>(null)
  useEffect(() => () => activeRequest.current?.abort(), [])
  function cancelQuestion() {
    activeRequest.current?.abort()
    activeRequest.current = null
    setLoading(false)
    setPendingQuestion(null)
    questionRef.current?.focus()
  }

  const [thread, setThread] = useState<ActiveMentorReply[]>(() =>
    previewReply ? [{ id: 'preview-0', ...previewReply }] : [],
  )
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null)
  const turnCounterRef = useRef(1)
  const latestRevisionRef = useRef(scene.revision)
  const latestSceneRef = useRef<GraphScene>(scene)
  const threadRef = useRef<ActiveMentorReply[]>(thread)
  const handledIncomingTurnRef = useRef<string | null>(null)
  const scrollEndRef = useRef<HTMLDivElement | null>(null)
  const isRealAuthenticated =
    session.status === 'authenticated' && !session.userId.startsWith('local-dev')

  latestSceneRef.current = scene
  threadRef.current = thread

  // Restore saved AI Mentor conversation for signed-in users (0 calls for guests!)
  useEffect(() => {
    if (!isRealAuthenticated || previewReply) return
    let cancelled = false
    async function loadThread() {
      try {
        const res = await fetch(
          `/api/mentor/threads?surface=lesson&refId=${encodeURIComponent(lessonId)}`,
        )
        if (!res.ok || cancelled) return
        const data = (await res.json()) as {
          ok: boolean
          thread?: {
            messages: Array<{
              id: string
              userQuestion?: string
              caption: string
              explanation?: string | null
              source?: 'guided' | 'fixture' | 'live'
              applied?: boolean
            }>
          } | null
        }
        if (!data.ok || !data.thread || cancelled) return
        if (threadRef.current.length > 0) return
        const restored: ActiveMentorReply[] = data.thread.messages.slice(-8).map(m => ({
          id: m.id,
          userQuestion: m.userQuestion,
          source: m.source ?? 'live',
          sceneRevision: latestRevisionRef.current,
          caption: m.caption,
          blocks: m.explanation
            ? [{ kind: 'explanation', text: m.explanation, referencedNode: null }]
            : [],
          proposedAction: null,
          applied: Boolean(m.applied),
        }))
        if (restored.length > 0) setThread(restored)
      } catch {
        // Offline or pre-migration — keep clean local state
      }
    }
    void loadThread()
    return () => {
      cancelled = true
    }
  }, [isRealAuthenticated, lessonId, previewReply])

  const persistThreadToCloud = useCallback(
    (entries: readonly ActiveMentorReply[]) => {
      if (!isRealAuthenticated) return
      const payload = {
        surface: 'lesson' as const,
        refId: lessonId,
        title: `Lesson: ${lessonId}`,
        messages: entries.slice(-20).map(e => {
          const exp = e.blocks.find(b => b.kind === 'explanation')
          return {
            id: e.id,
            ...(e.userQuestion ? { userQuestion: e.userQuestion.slice(0, 480) } : {}),
            caption: e.caption.slice(0, 580),
            explanation: exp && exp.kind === 'explanation' ? exp.text.slice(0, 880) : null,
            source: e.source,
            applied: Boolean(e.applied),
          }
        }),
      }
      void fetch('/api/mentor/threads', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => undefined)
    },
    [isRealAuthenticated, lessonId],
  )

  // Clear stale unapplied proposals whenever scene.revision advances (e.g. Reset or canvas edit)
  useEffect(() => {
    const prev = latestRevisionRef.current
    latestRevisionRef.current = scene.revision
    if (prev !== scene.revision) {
      onHighlightNode?.(null)
      setThread(list =>
        list.map(entry => {
          if (!entry.proposedAction || entry.applied) return entry
          if (entry.sceneRevision !== scene.revision) {
            return {
              ...entry,
              proposedAction: null,
              blocks: entry.blocks.filter(b => b.kind !== 'canvasAction'),
            }
          }
          return entry
        }),
      )
    }
  }, [scene.revision, onHighlightNode])

  useEffect(() => {
    if (previewReply) {
      setThread([{ id: 'preview-0', ...previewReply }])
    }
  }, [previewReply])

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [thread.length, pendingQuestion])

  const submitQuestion = useCallback(
    async (questionText: string, explicitTurnId?: string) => {
      const trimmed = questionText.trim()
      if (!trimmed || loading) return

      if (session.status !== 'authenticated') {
        updateDraft(trimmed)
        onRequireAuth(
          locale === 'hi'
            ? 'कस्टम प्रश्न पूछने के लिए साइन इन करें (गाइडेड उदाहरण मुफ़्त हैं)'
            : 'Sign in to ask custom questions (guided examples stay free)',
        )
        return
      }

      const turnId = explicitTurnId ?? `mentor-${Date.now()}-${turnCounterRef.current++}`
      const liveScene = latestSceneRef.current
      const sentRevision = liveScene.revision
      const presentNodes: NodeId[] = liveScene.nodes.filter(n => n.present).map(n => n.id)
      const edgesText = liveScene.edges.map(e => `${e.from}->${e.to}`).join(', ') || 'none'
      const eligibleText = (['A', 'B'] as const).filter(id => liveScene.eligible[id]).map(id => `Server ${id}`).join(', ') || 'none'
      const sceneSummary = `${describeGraphScene(liveScene, 'en')} Edges: ${edgesText}. Load balancer eligible list: ${eligibleText}.`.slice(0, 580)

      // Pass recent turns (<=4 messages) for natural multi-turn follow-ups
      const history: { role: 'user' | 'assistant'; content: string }[] = []
      for (const entry of threadRef.current.slice(-2)) {
        if (entry.userQuestion) {
          history.push({ role: 'user', content: entry.userQuestion.slice(0, 380) })
        }
        history.push({ role: 'assistant', content: entry.caption.slice(0, 380) })
      }

      const payload: MentorRequest = {
        lessonId,
        lessonRevision,
        stepId,
        mode,
        locale,
        sceneRevision: sentRevision,
        turnId,
        question: trimmed,
        selectedNode: null,
        predictionPending,
        idempotencyKey: turnId,
        sceneSummary,
        presentNodes,
        ...(history.length > 0 ? { history: history.slice(-4) } : {}),
      }

      const request = new AbortController()
      activeRequest.current = request
      setLoading(true)
      setPendingQuestion(trimmed)
      setReview(null)
      setFallbackNotice(null)

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
          signal: request.signal,
        })
        const data = (await res.json()) as MentorResponse
        if (request.signal.aborted) return

        if (latestRevisionRef.current !== sentRevision) {
          setFallbackNotice(
            locale === 'hi'
              ? 'जवाब आने से पहले आरेख बदल गया था — वर्तमान आरेख पर फिर पूछें।'
              : 'The diagram changed while the mentor was thinking — ask again on the current diagram.',
          )
          return
        }

        if (!data.ok) {
          if (data.code === 'AUTH_REQUIRED') {
            onRequireAuth(
              locale === 'hi'
                ? 'लाइव मेंटर के लिए साइन इन आवश्यक है'
                : 'Sign in required for live mentor turns',
            )
          } else if (data.code === 'QUOTA_EXCEEDED') {
            emitQuotaExceededToast(locale)
          }
          setFallbackNotice(
            data.code === 'QUOTA_EXCEEDED'
              ? locale === 'hi'
                ? 'आज की AI सीमा पूरी हो गई — नीचे दिए गए मुफ़्त गाइडेड उदाहरण इस्तेमाल करें।'
                : 'Daily AI allowance reached — continue learning with the free guided examples above.'
              : data.code === 'STALE_REVISION'
                ? locale === 'hi'
                  ? 'आरेख अपडेट हो गया था — कृपया नया प्रश्न पूछें।'
                  : 'Diagram updated before reply arrived — please ask again.'
                : locale === 'hi'
                  ? 'लाइव मेंटर अभी उपलब्ध नहीं है — ऊपर दिए गए गाइडेड उदाहरण बिना किसी रुकावट के काम करते हैं।'
                  : 'Live mentor is unavailable right now — use the free guided prompts above.',
          )
          return
        }

        const nextEntry: ActiveMentorReply = {
          id: turnId,
          userQuestion: trimmed,
          source: data.source,
          sceneRevision: data.sceneRevision,
          caption: data.caption,
          blocks: data.blocks,
          proposedAction: data.proposedAction,
          applied: false,
        }
        setThread(prev => {
          const next = [...prev.slice(-5), nextEntry]
          persistThreadToCloud(next)
          return next
        })
        const explanationBlock = data.blocks.find(
          (b): b is Extract<MentorBlock, { kind: 'explanation' }> =>
            b.kind === 'explanation' && b.referencedNode !== null,
        )
        const refNode =
          explanationBlock?.referencedNode ??
          (data.proposedAction?.type === 'setAvailability' ? data.proposedAction.target : null)
        onHighlightNode?.(refNode ?? null)
        updateDraft('')
      } catch {
        if (request.signal.aborted) return
        setFallbackNotice(
          locale === 'hi'
            ? 'लाइव मेंटर से संपर्क नहीं हो सका — गाइडेड उदाहरण जारी रखें।'
            : 'Could not reach the live mentor — continue with the free guided prompts.',
        )
      } finally {
        if (activeRequest.current === request) {
          activeRequest.current = null
          setLoading(false)
          setPendingQuestion(null)
        }
      }
    },
    [
      endpoint,
      lessonId,
      lessonRevision,
      loading,
      locale,
      mode,
      onHighlightNode,
      onRequireAuth,
      persistThreadToCloud,
      predictionPending,
      session.status,
      stepId,
      updateDraft,
    ],
  )

  useEffect(() => {
    if (!incomingQuestion) return
    if (handledIncomingTurnRef.current === incomingQuestion.turnId) return
    handledIncomingTurnRef.current = incomingQuestion.turnId
    void submitQuestion(incomingQuestion.text, incomingQuestion.turnId)
  }, [incomingQuestion, submitQuestion])

  function handleGuidedChip(chip: GuidedChip) {
    setFallbackNotice(null)
    const action = chip.buildAction?.(scene.revision) ?? null
    const refNode: NodeId = action && action.type === 'setAvailability' ? action.target : 'lb'
    const nextBlocks: MentorBlock[] = [
      ...(action
        ? [
            {
              kind: 'canvasAction' as const,
              requiresExplicitApply: true as const,
              proposal: action,
            },
          ]
        : []),
      {
        kind: 'explanation' as const,
        text: chip.explanation[locale],
        referencedNode: refNode,
      },
    ].slice(0, 2)
    onHighlightNode?.(refNode)
    const entry: ActiveMentorReply = {
      id: `guided-${Date.now()}-${turnCounterRef.current++}`,
      userQuestion: chip.label[locale],
      source: 'guided',
      sceneRevision: scene.revision,
      caption: chip.caption[locale],
      blocks: nextBlocks,
      proposedAction: action,
      applied: false,
    }
    setThread(prev => [...prev.slice(-5), entry])
  }

  function handleApply(entryId: string, proposal: ProposedAction) {
    if (proposal.sceneRevision !== latestRevisionRef.current) {
      setFallbackNotice(
        locale === 'hi'
          ? 'यह सुझाव पुराने आरेख के लिए था — कृपया नया सुझाव लें।'
          : 'This proposal was for an earlier diagram state — ask again on the current diagram.',
      )
      setThread(list =>
        list.map(e => (e.id === entryId ? { ...e, proposedAction: null } : e)),
      )
      return
    }
    onApplyProposal(proposal)
    setThread(list =>
      list.map(e => (e.id === entryId ? { ...e, applied: true, proposedAction: null } : e)),
    )
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault()
    void submitQuestion(draft)
  }

  const chips = getGuidedChipsForMode(mode).filter(
    chip => !guidedPrompt || chip.label.en.toLowerCase() !== guidedPrompt.en.toLowerCase(),
  )

  return (
    <section
      aria-label={locale === 'hi' ? 'इन-लेसन मेंटर पैनल' : 'In-lesson mentor panel'}
      data-testid="mentor-panel"
      className="flex h-full flex-col overflow-hidden rounded-card border border-border bg-surface text-ink"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-surface-selected text-mentor">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold leading-tight text-ink">
              {locale === 'hi' ? 'इन-लेसन मेंटर' : 'In-Lesson Mentor'}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {session.status === 'authenticated'
                ? locale === 'hi'
                  ? 'हिंदी, Hinglish या English में पूछें'
                  : 'Ask in English, Hindi, or Hinglish'
                : locale === 'hi'
                  ? 'मुफ़्त गाइडेड मोड · 0 पेड कॉल'
                  : 'Free guided mode · 0 paid calls'}
            </p>
          </div>
        </div>
        {thread.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setThread([])
              setFallbackNotice(null)
              onHighlightNode?.(null)
            }}
            className="min-h-11 rounded-control px-2.5 py-1 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {locale === 'hi' ? 'साफ़ करें' : 'Clear'}
          </button>
        )}
      </div>

      {/* Scrollable Body (Guided Prompts + Chat History) */}
      <div className="flex max-h-[460px] flex-1 flex-col gap-3.5 overflow-y-auto p-4 lg:max-h-[480px]">
        {/* Authored Guided Example Prompts */}
        <div>
          <p className="text-xs font-medium text-ink-muted">
            {locale === 'hi' ? 'मुफ़्त गाइडेड उदाहरण' : 'Try a free guided prompt'}
          </p>
          <div className="mt-2 grid gap-2">
            {guidedPrompt && (
              <button
                type="button"
                data-testid="mentor-guided-primary"
                onClick={() =>
                  handleGuidedChip({
                    id: 'step-guided',
                    label: guidedPrompt,
                    caption: {
                      en: `Guided step: ${guidedPrompt.en}`,
                      hi: `गाइडेड चरण: ${guidedPrompt.hi}`,
                    },
                    explanation: {
                      en: 'Review the proposed change below and click Apply to test it on the live diagram.',
                      hi: 'नीचे प्रस्तावित बदलाव देखें और लाइव आरेख पर परीक्षण के लिए Apply क्लिक करें।',
                    },
                    buildAction:
                      mode === 'learn'
                        ? rev => ({
                            type: 'setAvailability',
                            target: 'A',
                            online: false,
                            sceneRevision: rev,
                            summary: guidedPrompt[locale],
                          })
                        : undefined,
                  })
                }
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-control border border-accent bg-surface-selected px-3.5 py-2 text-left text-xs font-semibold text-ink transition-colors hover:bg-accent hover:text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{guidedPrompt[locale]}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
              </button>
            )}
            {chips.map(chip => (
              <button
                key={chip.id}
                type="button"
                data-guided-chip={chip.id}
                onClick={() => handleGuidedChip(chip)}
                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-control border border-border bg-page px-3.5 py-2 text-left text-xs font-medium text-ink transition-colors hover:border-accent hover:bg-surface-muted"
              >
                <span>{chip.label[locale]}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        {fallbackNotice && (
          <div
            role="status"
            data-testid="mentor-fallback"
            className="flex items-start gap-2 rounded-control border border-pending/50 bg-surface-selected p-3 text-xs leading-relaxed text-ink"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
            <span>{fallbackNotice}</span>
          </div>
        )}

        {/* Scrollable Chat Thread */}
        {thread.length > 0 || pendingQuestion ? (
          <div className="space-y-3" data-testid="mentor-thread">
            {thread.map(reply => (
              <div key={reply.id} className="space-y-2">
                {reply.userQuestion && (
                  <div className="flex justify-end">
                    <p className="max-w-[88%] rounded-control bg-surface-muted px-3 py-2 text-xs font-medium text-ink">
                      {reply.userQuestion}
                    </p>
                  </div>
                )}

                <div
                  data-testid="mentor-reply"
                  className="space-y-3 rounded-control border border-border bg-page p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-medium leading-relaxed text-ink">{reply.caption}</p>
                    <button
                      type="button"
                      aria-label={
                        speakingText === reply.caption
                          ? locale === 'hi' ? 'सुनना रोकें' : 'Stop reading'
                          : locale === 'hi' ? 'मेंटर जवाब सुनें' : 'Listen to mentor caption'
                      }
                      onClick={() =>
                        speakingText === reply.caption ? onStopSpeaking?.() : onSpeakCaption({
                          text: reply.caption,
                          locale: detectTtsLanguageForText(reply.caption, locale === 'hi' ? 'hi-IN' : 'en-IN'),
                          scriptRevision: `${lessonId}-rev${lessonRevision}-${reply.source}`,
                          scope: reply.source === 'guided' ? 'public' : 'private',
                        })
                      }
                      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
                    >
                      {speakingText === reply.caption ? (
                        <Square className="h-3 w-3 fill-current text-mentor" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5 text-mentor" aria-hidden="true" />
                      )}
                      {speakingText === reply.caption
                        ? locale === 'hi' ? 'रोकें' : 'Stop'
                        : locale === 'hi' ? 'सुनें' : 'Listen'}
                    </button>
                  </div>

                  {reply.proposedAction && (
                    <div
                      data-testid="mentor-apply-card"
                      className="rounded-control border-2 border-accent bg-surface-selected p-3"
                    >
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        {locale === 'hi' ? 'प्रस्तावित आरेख बदलाव' : 'Proposed diagram change'}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink">
                        {reply.proposedAction.summary}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          type="button"
                          data-testid="mentor-apply-btn"
                          onClick={() => handleApply(reply.id, reply.proposedAction!)}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          {locale === 'hi' ? 'आरेख पर लागू करें (Apply)' : 'Apply to diagram'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setThread(list =>
                              list.map(e =>
                                e.id === reply.id
                                  ? {
                                      ...e,
                                      proposedAction: null,
                                      blocks: e.blocks.filter(b => b.kind !== 'canvasAction'),
                                    }
                                  : e,
                              ),
                            )
                          }
                          className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          {locale === 'hi' ? 'रद्द करें' : 'Dismiss'}
                        </button>
                      </div>
                    </div>
                  )}

                  {reply.applied && (
                    <p
                      role="status"
                      data-testid="mentor-applied-status"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-healthy"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {locale === 'hi' ? 'बदलाव आरेख पर लागू हो गया।' : 'Change applied to diagram.'}
                    </p>
                  )}

                  {reply.blocks.map((block, idx) => {
                    if (block.kind === 'canvasAction') return null
                    if (block.kind === 'clarification') {
                      return (
                        <div
                          key={idx}
                          data-testid="mentor-clarification"
                          className="space-y-2 rounded-control border border-border bg-surface p-3"
                        >
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                            <HelpCircle className="h-3.5 w-3.5 text-mentor" aria-hidden="true" />
                            {block.question}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {block.choices.map(choice => (
                              <button
                                key={choice}
                                type="button"
                                onClick={() =>
                                  void submitQuestion(
                                    locale === 'hi'
                                      ? `${choice} को ऑफ़लाइन करो`
                                      : `Take ${choice} offline`,
                                  )
                                }
                                className="min-h-11 rounded-control border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent hover:bg-surface-selected"
                              >
                                {choice}
                              </button>
                            ))}
                          </div>
                        </div>
                      )
                    }
                    if (block.kind === 'hint') {
                      return (
                        <div
                          key={idx}
                          data-testid="mentor-hint"
                          className="rounded-control border border-pending/40 bg-surface-selected p-3 text-xs text-ink"
                        >
                          <strong className="font-semibold">
                            {locale === 'hi' ? 'संकेत: ' : 'Hint: '}
                          </strong>
                          {block.text}
                        </div>
                      )
                    }
                    if (block.kind === 'explanation') {
                      return (
                        <p key={idx} className="text-xs leading-relaxed text-ink-muted">
                          {block.referencedNode && (
                            <span className="mr-1.5 inline-block rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-ink">
                              {block.referencedNode}
                            </span>
                          )}
                          {block.text}
                        </p>
                      )
                    }
                    return null
                  })}
                </div>
              </div>
            ))}
            {pendingQuestion && (
              <div className="space-y-2" role="status" data-testid="mentor-pending-turn">
                <div className="flex justify-end">
                  <p className="max-w-[88%] rounded-control bg-surface-muted px-3 py-2 text-xs font-medium text-ink">
                    {pendingQuestion}
                  </p>
                </div>
                <div className="flex items-center gap-2 rounded-control border border-border bg-page p-3.5 text-xs text-ink-muted">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-mentor" aria-hidden="true" />
                  <span>
                    {locale === 'hi' ? 'मेंटर सोच रहा है…' : 'Mentor is thinking…'}
                  </span>
                  <button
                    type="button"
                    onClick={cancelQuestion}
                    className="ml-auto inline-flex min-h-11 items-center px-2 font-semibold text-ink underline"
                  >
                    {locale === 'hi' ? 'रद्द करें' : 'Cancel'}
                  </button>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>
        ) : (
          <p className="mt-auto text-xs leading-relaxed text-ink-muted">
            {locale === 'hi'
              ? 'कोई भी प्रस्तावित बदलाव आरेख पर तभी लागू होगा जब आप Apply क्लिक करेंगे।'
              : 'Diagram edits suggested by the mentor always wait for your explicit Apply click.'}
          </p>
        )}
      </div>

      {/* Bottom-Anchored Unified Voice + Text Composer */}
      <form
        onSubmit={handleFormSubmit}
        className="mt-auto space-y-1.5 border-t border-border bg-page px-3.5 py-3"
      >
        <label htmlFor="mentor-question-input" className="sr-only">
          {locale === 'hi'
            ? 'कस्टम सवाल पूछें (जैसे "A down karo, B ko mat chhedo")'
            : 'Ask a custom question (e.g. "A down karo, B ko mat chhedo")'}
        </label>
        <div className="overflow-hidden rounded-[14px] border border-border bg-surface transition-colors focus-within:border-accent">
          <textarea
            id="mentor-question-input"
            ref={questionRef}
            rows={1}
            value={draft}
            onChange={e => {
              updateDraft(e.target.value)
              if (!e.target.value.trim()) setReview(null)
            }}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }}
            placeholder={
              locale === 'hi'
                ? 'किसी भी भारतीय भाषा, Hinglish या English में पूछें…'
                : 'Ask in English, Hindi, Hinglish, or any Indian language…'
            }
            className="field-sizing-content block max-h-36 min-h-11 w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {review && (
            <div
              data-testid="voice-review"
              className="mx-2.5 mb-2 flex flex-wrap items-center gap-x-3 rounded-control bg-surface-selected/75 px-3 py-1.5 text-xs text-ink"
            >
              <p role="status" className="min-w-0 flex-1">
                {review.draft.uncertain
                  ? locale === 'hi'
                    ? 'पक्का नहीं है कि हमने सही सुना। लिखा हुआ ध्यान से जाँचें, फिर “पूछें” दबाएँ।'
                    : 'We may have misheard. Check the text carefully, then press Ask.'
                  : locale === 'hi'
                    ? 'लिखा हुआ जाँचें या बदलें, फिर “पूछें” दबाएँ।'
                    : 'Check or edit the text, then press Ask.'}
                {review.draft.language && review.draft.language !== 'unknown' && (
                  <span className="ml-2 inline-block rounded-full bg-surface px-2 py-0.5 font-semibold text-ink">
                    {locale === 'hi' ? 'भाषा: ' : 'Heard: '}
                    {formatDetectedSpeechLanguage(review.draft.language)}
                  </span>
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  updateDraft(review.before)
                  setReview(null)
                  questionRef.current?.focus()
                }}
                className="min-h-11 px-1.5 font-semibold underline"
              >
                {locale === 'hi' ? 'हटाएँ' : 'Discard'}
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/70 px-2 py-1.5">
            {voiceInput}
            <button
              type="submit"
              disabled={loading || !draft.trim()}
              className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-45"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {session.status === 'authenticated'
                ? locale === 'hi'
                  ? 'पूछें'
                  : 'Ask'
                : locale === 'hi'
                  ? 'साइन इन कर पूछें'
                  : 'Sign in to ask'}
            </button>
          </div>
        </div>
        {voiceOutput}
      </form>
    </section>
  )
}
