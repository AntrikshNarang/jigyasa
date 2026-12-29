'use client'

import 'katex/dist/katex.min.css'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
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
  AuthSession,
  CourseLanguage,
  FlowClarification,
  FlowMentorRequest,
  FlowMentorResponse,
  FlowPatch,
  FlowSnapshot,
  Locale,
  ReplaceFlowProposal,
  SpeechLanguageInput,
  VoiceDraft,
} from '../../learning/contracts/index.ts'
import { getContentLanguage } from '../../learning/contracts/languages.ts'
import { VOICE_PRESETS } from '../../learning/contracts/speech.ts'
import { describeFlowPatchOps, sanitizeAndValidateFlowPatch } from '../../learning/flow-patch.ts'
import { emitQuotaExceededToast } from '../canvas/FeedbackToast.tsx'
import { cn } from '../cn.ts'
import { detectTtsLanguageForText, formatDetectedSpeechLanguage, VOICE_COPY } from '../voice/copy.ts'
import { useReadAloud } from '../voice/useReadAloud.ts'
import { VoiceInput } from '../voice/VoiceInput.tsx'
import { usePreferredVoice } from '../voice/voicePrefs.ts'

function InlineLatex({ latex }: { latex: string }) {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    async function render() {
      try {
        const katexMod = await import('katex')
        await import('katex/contrib/mhchem')
        if (cancelled) return
        const expr = latex.includes('\\ce{')
          ? latex
          : latex.includes('->')
            ? `\\ce{${latex}}`
            : latex
        setHtml(
          katexMod.default.renderToString(expr, {
            trust: false,
            throwOnError: false,
            displayMode: true,
          }),
        )
      } catch {
        if (!cancelled) setHtml(null)
      }
    }
    void render()
    return () => {
      cancelled = true
    }
  }, [latex])

  return (
    <div className="overflow-x-auto rounded-control border border-border bg-surface px-3 py-2 text-center text-sm text-ink">
      {html ? (
        <span dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <span className="font-mono text-xs">{latex}</span>
      )}
    </div>
  )
}

interface GuidedFlowPrompt {
  id: string
  label: { en: string; hi: string }
  caption: { en: string; hi: string }
  explanation: { en: string; hi: string }
  highlightNodeIds: string[]
  buildPatch?: (flow: FlowSnapshot, flowRevision: number) => FlowPatch | null
}

function buildContextGuidedPrompts(flow: FlowSnapshot): readonly GuidedFlowPrompt[] {
  const prompts: GuidedFlowPrompt[] = []
  const balancer = flow.nodes.find(n => n.kind === 'balancer')
  const hasServerC = flow.nodes.some(
    n => n.id.toLowerCase() === 'server-c' || n.label.toLowerCase().includes('server c'),
  )

  if (balancer && !hasServerC) {
    prompts.push({
      id: 'add-server-c',
      label: {
        en: 'What if we add Server C?',
        hi: 'अगर हम Server C जोड़ दें तो क्या होगा?',
      },
      caption: {
        en: 'Adding Server C spreads round-robin load across 3 backends (~33% each) and keeps 2 servers alive if one crashes.',
        hi: 'Server C जोड़ने से ट्रैफ़िक 3 सर्वरों में (~33% प्रत्येक) बँट जाता है और एक सर्वर बंद होने पर भी 2 सर्वर चालू रहते हैं।',
      },
      explanation: {
        en: 'Review the proposed graph edit below and click Apply to add Server C connected from the Load Balancer.',
        hi: 'नीचे प्रस्तावित बदलाव देखें और Load Balancer से जुड़ा Server C जोड़ने के लिए Apply क्लिक करें।',
      },
      highlightNodeIds: [balancer.id],
      buildPatch: (curr, rev) =>
        sanitizeAndValidateFlowPatch(
          curr,
          {
            summary: 'Add Server C and connect from Load Balancer',
            addNodes: [
              {
                id: 'server-c',
                kind: 'server',
                label: 'Server C',
                detail: '3rd backend server',
              },
            ],
            updateNodes: [],
            removeNodeIds: [],
            addEdges: [
              {
                from: balancer.id,
                to: 'server-c',
                label: 'round robin',
                animated: true,
              },
            ],
            removeEdges: [],
          },
          rev,
        ),
    })
  }

  const gatewayOrSvc = flow.nodes.find(n => n.kind === 'gateway' || n.kind === 'service')
  const storageOrDb = flow.nodes.find(n => n.kind === 'storage' || n.kind === 'database')
  const hasCache = flow.nodes.some(n => n.kind === 'cache')

  if (gatewayOrSvc && storageOrDb && !hasCache) {
    prompts.push({
      id: 'add-redis-cache',
      label: {
        en: 'Add a Redis cache layer',
        hi: 'Redis कैश लेयर जोड़ें',
      },
      caption: {
        en: `Placing a Redis Cache beside ${gatewayOrSvc.label} absorbs hot reads before they hit ${storageOrDb.label}.`,
        hi: `${gatewayOrSvc.label} के साथ Redis Cache जोड़ने से बार-बार आने वाली रीड रिक्वेस्ट तेज़ी से हल होती हैं।`,
      },
      explanation: {
        en: 'Click Apply to add Redis Cache and wire it from your service/gateway to storage.',
        hi: 'Redis Cache जोड़ने और लिंक करने के लिए नीचे Apply क्लिक करें।',
      },
      highlightNodeIds: [gatewayOrSvc.id, storageOrDb.id],
      buildPatch: (curr, rev) =>
        sanitizeAndValidateFlowPatch(
          curr,
          {
            summary: `Add Redis Cache between ${gatewayOrSvc.label} and ${storageOrDb.label}`,
            addNodes: [
              {
                id: 'redis-cache',
                kind: 'cache',
                label: 'Redis Cache',
                detail: 'Low-latency hot reads',
              },
            ],
            updateNodes: [],
            removeNodeIds: [],
            addEdges: [
              { from: gatewayOrSvc.id, to: 'redis-cache', label: 'cache lookup', animated: true },
              { from: 'redis-cache', to: storageOrDb.id, label: 'cache miss', animated: false },
            ],
            removeEdges: [],
          },
          rev,
        ),
    })
  }

  const stageNode = flow.nodes.find(n => n.kind === 'stage' || n.kind === 'process')
  const hasAtp = flow.nodes.some(n => n.id.toLowerCase() === 'atp')
  if (stageNode && stageNode.label.toLowerCase().includes('chloroplast') && !hasAtp) {
    prompts.push({
      id: 'add-atp-output',
      label: {
        en: 'Add ATP energy output',
        hi: 'ATP ऊर्जा आउटपुट जोड़ें',
      },
      caption: {
        en: 'Light reactions inside the Chloroplast also generate ATP energy carriers that drive the Calvin cycle.',
        hi: 'क्लोरोप्लास्ट की प्रकाश अभिक्रियाएँ ATP ऊर्जा भी बनाती हैं जो कैल्विन चक्र चलाती है।',
      },
      explanation: {
        en: 'Click Apply to add an ATP Energy output node connected from Chloroplast.',
        hi: 'Chloroplast से जुड़ा ATP Energy नोड जोड़ने के लिए Apply क्लिक करें।',
      },
      highlightNodeIds: [stageNode.id],
      buildPatch: (curr, rev) =>
        sanitizeAndValidateFlowPatch(
          curr,
          {
            summary: 'Add ATP Energy output from Chloroplast',
            addNodes: [
              {
                id: 'atp',
                kind: 'output',
                label: 'ATP Energy',
                detail: 'Drives Calvin cycle reactions',
              },
            ],
            updateNodes: [],
            removeNodeIds: [],
            addEdges: [{ from: stageNode.id, to: 'atp', label: 'light rxn', animated: true }],
            removeEdges: [],
          },
          rev,
        ),
    })
  }

  const firstNode = flow.nodes[0]
  const lastNode = flow.nodes[flow.nodes.length - 1]
  if (firstNode) {
    const midNode = flow.nodes[Math.floor(flow.nodes.length / 2)] ?? firstNode
    prompts.push({
      id: 'explain-flow',
      label: {
        en: 'Explain this diagram',
        hi: 'इस आरेख को समझाएँ',
      },
      caption: {
        en: `This flow has ${flow.nodes.length} components and ${flow.edges.length} connections, starting at ${firstNode.label} and progressing through ${midNode.label}${lastNode && lastNode.id !== firstNode.id ? ` toward ${lastNode.label}` : ''}.`,
        hi: `इस आरेख में ${flow.nodes.length} घटक और ${flow.edges.length} कनेक्शन हैं, जो ${firstNode.label} से शुरू होकर ${midNode.label} से आगे बढ़ते हैं।`,
      },
      explanation: {
        en: 'Ask any question below — edit this diagram, replace it with a different topic, or ask a math/science question.',
        hi: 'नीचे कोई भी प्रश्न पूछें — इस आरेख को बदलें, नए विषय का आरेख बनाएँ, या गणित/विज्ञान का सवाल पूछें।',
      },
      highlightNodeIds: Array.from(new Set([firstNode.id, midNode.id])),
    })
  } else {
    prompts.push({
      id: 'starter-lb-flow',
      label: {
        en: 'Build a Load Balancer starter flow',
        hi: 'लोड बैलेंसर शुरुआती आरेख बनाएँ',
      },
      caption: {
        en: 'Start from a clean Client → Load Balancer → Server A & B architecture.',
        hi: 'Client → Load Balancer → Server A & B आरेख से शुरुआत करें।',
      },
      explanation: {
        en: 'Click Apply to populate the canvas, or type any topic below to generate a custom diagram.',
        hi: 'कैनवास पर आरेख बनाने के लिए Apply क्लिक करें या नीचे कोई भी विषय लिखें।',
      },
      highlightNodeIds: [],
      buildPatch: (curr, rev) =>
        sanitizeAndValidateFlowPatch(
          curr,
          {
            summary: 'Create Client → Load Balancer → Server A & B starter flow',
            addNodes: [
              { id: 'client', kind: 'client', label: 'Client', detail: 'HTTP traffic' },
              { id: 'lb', kind: 'balancer', label: 'Load Balancer', detail: 'Round robin router' },
              { id: 'server-a', kind: 'server', label: 'Server A', detail: 'Primary backend' },
              { id: 'server-b', kind: 'server', label: 'Server B', detail: 'Backup backend' },
            ],
            updateNodes: [],
            removeNodeIds: [],
            addEdges: [
              { from: 'client', to: 'lb', label: 'HTTPS', animated: true },
              { from: 'lb', to: 'server-a', label: 'route', animated: true },
              { from: 'lb', to: 'server-b', label: 'route', animated: true },
            ],
            removeEdges: [],
          },
          rev,
        ),
    })
  }

  return prompts.slice(0, 3)
}

interface ActiveFlowReply {
  id: string
  userQuestion?: string
  source: 'guided' | 'fixture' | 'live'
  flowRevision: number
  caption: string
  explanation: string | null
  equationLatex: string | null
  highlightNodeIds: string[]
  clarification: FlowClarification | null
  proposedPatch: FlowPatch | null
  proposedReplace: ReplaceFlowProposal | null
  applied?: boolean
}

export interface FlowMentorPanelProps {
  flow: FlowSnapshot
  flowRevision: number
  domainTitle: string
  locale: Locale
  courseLanguage?: CourseLanguage
  voiceVisible?: boolean
  selectedNodeId: string | null
  selectedNodeLabel?: string | null
  session: AuthSession
  onApplyPatch: (patch: FlowPatch) => void
  onReplaceFlow?: (proposal: ReplaceFlowProposal) => void
  onHighlightNodes: (nodeIds: string[]) => void
  onRequireAuth: (reason: string) => void
  endpoint?: string
}

/**
 * Generic Multi-Domain Flow Mentor Panel.
 * Sends LIVE `nodes`, `edges`, `selectedNodeId`, and recent chat `history` to `POST /api/mentor/flow`
 * (Two-Stage Decision Router -> Dedicated Executor), supporting incremental edits, full-diagram
 * replacements, KaTeX math explanations on blank/populated canvases, and explicit Apply confirmation.
 */
export function FlowMentorPanel({
  flow,
  flowRevision,
  domainTitle,
  locale,
  courseLanguage,
  voiceVisible = true,
  selectedNodeId,
  selectedNodeLabel,
  session,
  onApplyPatch,
  onReplaceFlow,
  onHighlightNodes,
  onRequireAuth,
  endpoint = '/api/mentor/flow',
}: FlowMentorPanelProps) {
  const [draft, setDraft] = useState('')
  const [review, setReview] = useState<{ draft: VoiceDraft; before: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null)
  const [thread, setThread] = useState<ActiveFlowReply[]>([])
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null)
  const questionRef = useRef<HTMLTextAreaElement | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft
  const turnCounterRef = useRef(1)
  const latestRevisionRef = useRef(flowRevision)
  const latestFlowRef = useRef<FlowSnapshot>(flow)
  const threadRef = useRef<ActiveFlowReply[]>(thread)
  const scrollEndRef = useRef<HTMLDivElement | null>(null)
  const isSignedIn = session.status === 'authenticated'
  const isRealAuthenticated =
    session.status === 'authenticated' && !session.userId.startsWith('local-dev')
  const threadRefId = domainTitle.trim().slice(0, 100) || 'sandbox'
  const voiceCopy = VOICE_COPY[locale]
  const preferredVoice = usePreferredVoice()
  const activePreset = VOICE_PRESETS.find(v => v.id === preferredVoice) ?? VOICE_PRESETS[0]
  const defaultSpokenLang: SpeechLanguageInput =
    courseLanguage && courseLanguage !== 'en' && courseLanguage !== 'hinglish'
      ? getContentLanguage(courseLanguage).sarvamCode
      : 'unknown'
  const fallbackTtsLang = getContentLanguage(courseLanguage ?? locale).sarvamCode
  const audio = useReadAloud({
    lessonId: 'custom-course',
    signedIn: isSignedIn,
    visible: voiceVisible,
  })
  const audioStatus = audio.speaking
    ? audio.speaking.state === 'loading'
      ? voiceCopy.loadingVoice
      : `${voiceCopy.speaking} · ${audio.speaking.engine === 'ai' ? voiceCopy.aiVoice : voiceCopy.deviceVoice}`
    : audio.notice
      ? voiceCopy[audio.notice]
      : ''

  latestFlowRef.current = flow
  threadRef.current = thread

  useEffect(() => {
    if (!isRealAuthenticated) return
    let cancelled = false
    async function loadThread() {
      try {
        const res = await fetch(
          `/api/mentor/threads?surface=sandbox&refId=${encodeURIComponent(threadRefId)}`,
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
              equationLatex?: string | null
              source?: 'guided' | 'fixture' | 'live'
              applied?: boolean
            }>
          } | null
        }
        if (!data.ok || !data.thread || cancelled) return
        if (threadRef.current.length > 0) return
        const restored: ActiveFlowReply[] = data.thread.messages.slice(-8).map(m => ({
          id: m.id,
          userQuestion: m.userQuestion,
          source: m.source ?? 'live',
          flowRevision: latestRevisionRef.current,
          caption: m.caption,
          explanation: m.explanation ?? null,
          equationLatex: m.equationLatex ?? null,
          highlightNodeIds: [],
          clarification: null,
          proposedPatch: null,
          proposedReplace: null,
          applied: Boolean(m.applied),
        }))
        if (restored.length > 0) setThread(restored)
      } catch {
        // Offline or pre-migration
      }
    }
    void loadThread()
    return () => {
      cancelled = true
    }
  }, [isRealAuthenticated, threadRefId])

  const persistFlowThread = useCallback(
    (entries: readonly ActiveFlowReply[]) => {
      if (!isRealAuthenticated) return
      void fetch('/api/mentor/threads', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          surface: 'sandbox',
          refId: threadRefId,
          title: `Sandbox: ${domainTitle}`.slice(0, 200),
          messages: entries.slice(-20).map(e => ({
            id: e.id,
            ...(e.userQuestion ? { userQuestion: e.userQuestion.slice(0, 480) } : {}),
            caption: e.caption.slice(0, 580),
            explanation: e.explanation ? e.explanation.slice(0, 880) : null,
            equationLatex: e.equationLatex ? e.equationLatex.slice(0, 280) : null,
            source: e.source,
            applied: Boolean(e.applied),
          })),
        }),
      }).catch(() => undefined)
    },
    [domainTitle, isRealAuthenticated, threadRefId],
  )

  // Clear stale unapplied proposals whenever the flow changes manually, resets, or loads a preset.
  useEffect(() => {
    const prev = latestRevisionRef.current
    latestRevisionRef.current = flowRevision
    if (prev !== flowRevision) {
      setThread(list =>
        list.map(entry => {
          if (entry.applied || (!entry.proposedPatch && !entry.proposedReplace)) return entry
          if (entry.flowRevision !== flowRevision) {
            return { ...entry, proposedPatch: null, proposedReplace: null }
          }
          return entry
        }),
      )
    }
  }, [flowRevision])

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [thread.length, pendingQuestion])

  const guidedPrompts = useMemo(() => buildContextGuidedPrompts(flow), [flow])

  const submitQuestion = useCallback(
    async (questionText: string) => {
      const trimmed = questionText.trim()
      if (!trimmed || loading) return

      if (session.status !== 'authenticated') {
        setDraft(trimmed)
        onRequireAuth(
          locale === 'hi'
            ? 'कस्टम आरेख बदलाव पूछने के लिए साइन इन करें (मुफ़्त गाइडेड उदाहरण ऊपर उपलब्ध हैं)'
            : 'Sign in to ask open-ended flow questions (guided prompts stay free)',
        )
        return
      }

      const turnId = `flow-mentor-${Date.now()}-${turnCounterRef.current++}`
      const sentRevision = latestRevisionRef.current
      const history: { role: 'user' | 'assistant'; content: string }[] = []
      for (const entry of threadRef.current.slice(-2)) {
        if (entry.userQuestion) {
          history.push({ role: 'user', content: entry.userQuestion.slice(0, 380) })
        }
        history.push({ role: 'assistant', content: entry.caption.slice(0, 380) })
      }

      const payload: FlowMentorRequest = {
        flowRevision: sentRevision,
        domainTitle,
        locale,
        turnId,
        question: trimmed,
        selectedNodeId,
        flow: latestFlowRef.current,
        ...(history.length > 0 ? { history: history.slice(-4) } : {}),
        idempotencyKey: turnId,
      }

      setLoading(true)
      setPendingQuestion(trimmed)
      setFallbackNotice(null)

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const data = (await res.json()) as FlowMentorResponse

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
                ? 'लाइव फ्लो मेंटर के लिए साइन इन आवश्यक है'
                : 'Sign in required for live flow mentor turns',
            )
          } else if (data.code === 'QUOTA_EXCEEDED') {
            emitQuotaExceededToast(locale)
          }
          setFallbackNotice(
            data.code === 'QUOTA_EXCEEDED'
              ? locale === 'hi'
                ? 'आज की AI सीमा पूरी हो गई — ऊपर मुफ़्त गाइडेड उदाहरण इस्तेमाल करें।'
                : 'Daily AI allowance reached — continue using the free guided prompts above.'
              : data.code === 'STALE_REVISION'
                ? locale === 'hi'
                  ? 'आरेख अपडेट हो गया था — कृपया नया प्रश्न पूछें।'
                  : 'Diagram updated before reply arrived — please ask again.'
                : locale === 'hi'
                  ? 'लाइव फ्लो मेंटर अभी जवाब नहीं दे सका — कृपया फिर कोशिश करें या गाइडेड उदाहरण इस्तेमाल करें।'
                  : 'Live flow mentor could not complete that turn — try again or use a guided prompt.',
          )
          return
        }

        onHighlightNodes(data.highlightNodeIds)
        const nextEntry: ActiveFlowReply = {
          id: turnId,
          userQuestion: trimmed,
          source: data.source,
          flowRevision: data.flowRevision,
          caption: data.caption,
          explanation: data.explanation,
          equationLatex: data.equationLatex,
          highlightNodeIds: data.highlightNodeIds,
          clarification: data.clarification,
          proposedPatch: data.proposedPatch,
          proposedReplace: data.proposedReplace,
          applied: false,
        }
        setThread(prev => {
          const next = [...prev.slice(-5), nextEntry]
          persistFlowThread(next)
          return next
        })
        setDraft('')
      } catch {
        setFallbackNotice(
          locale === 'hi'
            ? 'लाइव फ्लो मेंटर से संपर्क नहीं हो सका — मुफ़्त गाइडेड उदाहरण जारी रखें।'
            : 'Could not reach the live flow mentor — continue with the free guided prompts.',
        )
      } finally {
        setLoading(false)
        setPendingQuestion(null)
      }
    },
    [
      domainTitle,
      endpoint,
      loading,
      locale,
      onHighlightNodes,
      onRequireAuth,
      persistFlowThread,
      selectedNodeId,
      session.status,
    ],
  )

  function handleGuidedPrompt(item: GuidedFlowPrompt) {
    setFallbackNotice(null)
    const patch = item.buildPatch?.(flow, flowRevision) ?? null
    onHighlightNodes(item.highlightNodeIds)
    const entry: ActiveFlowReply = {
      id: `flow-guided-${Date.now()}-${turnCounterRef.current++}`,
      userQuestion: item.label[locale],
      source: 'guided',
      flowRevision,
      caption: item.caption[locale],
      explanation: item.explanation[locale],
      equationLatex: null,
      highlightNodeIds: item.highlightNodeIds,
      clarification: null,
      proposedPatch: patch,
      proposedReplace: null,
      applied: false,
    }
    setThread(prev => [...prev.slice(-5), entry])
  }

  function handleApplyPatch(entryId: string, patch: FlowPatch) {
    if (patch.flowRevision !== latestRevisionRef.current) {
      setFallbackNotice(
        locale === 'hi'
          ? 'यह सुझाव पुराने आरेख के लिए था — कृपया नया प्रश्न पूछें।'
          : 'This proposal was for an earlier diagram state — ask again on the current diagram.',
      )
      setThread(list => list.map(e => (e.id === entryId ? { ...e, proposedPatch: null } : e)))
      return
    }
    onApplyPatch(patch)
    setThread(list =>
      list.map(e => (e.id === entryId ? { ...e, applied: true, proposedPatch: null } : e)),
    )
  }

  function handleApplyReplace(entryId: string, proposal: ReplaceFlowProposal) {
    if (proposal.flowRevision !== latestRevisionRef.current) {
      setFallbackNotice(
        locale === 'hi'
          ? 'यह सुझाव पुराने आरेख के लिए था — कृपया नया प्रश्न पूछें।'
          : 'This proposal was for an earlier diagram state — ask again on the current diagram.',
      )
      setThread(list => list.map(e => (e.id === entryId ? { ...e, proposedReplace: null } : e)))
      return
    }
    onReplaceFlow?.(proposal)
    setThread(list =>
      list.map(e => (e.id === entryId ? { ...e, applied: true, proposedReplace: null } : e)),
    )
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void submitQuestion(draft)
  }

  return (
    <div
      data-testid="flow-mentor-panel"
      className="flex h-full flex-col bg-surface text-ink"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-surface-selected text-mentor">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="text-sm font-semibold leading-tight text-ink">
              {locale === 'hi' ? 'फ्लो मेंटर (कोई भी विषय)' : 'Flow Mentor (Any Domain)'}
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              {session.status === 'authenticated'
                ? locale === 'hi'
                  ? 'बदलें, नया आरेख बनाएँ, या सवाल पूछें'
                  : 'Edit this flow, replace it, or ask any concept'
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
              onHighlightNodes([])
            }}
            className="min-h-11 rounded-control px-2.5 py-1 text-xs font-medium text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            {locale === 'hi' ? 'साफ़ करें' : 'Clear'}
          </button>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex max-h-[460px] flex-1 flex-col gap-3 overflow-y-auto p-4 lg:max-h-[480px]">
        {selectedNodeLabel && (
          <p className="rounded-control border border-border bg-page px-3 py-1.5 text-xs text-ink-muted">
            {locale === 'hi' ? 'चयनित नोड: ' : 'Selected node: '}
            <strong className="font-semibold text-ink">{selectedNodeLabel}</strong>
          </p>
        )}

        {/* Free Context-Aware Guided Prompts */}
        <div>
          <p className="text-xs font-medium text-ink-muted">
            {locale === 'hi' ? 'मुफ़्त गाइडेड सुझाव' : 'Try a free guided prompt'}
          </p>
          <div className="mt-2 grid gap-2">
            {guidedPrompts.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                data-flow-guided={item.id}
                onClick={() => handleGuidedPrompt(item)}
                className={cn(
                  'flex min-h-11 w-full items-center justify-between gap-2 rounded-control border px-3 py-2 text-left text-xs transition-colors',
                  idx === 0
                    ? 'border-accent bg-surface-selected font-semibold text-ink hover:bg-accent hover:text-white'
                    : 'border-border bg-page font-medium text-ink hover:border-accent hover:bg-surface-muted',
                )}
              >
                <span className="inline-flex items-center gap-2">
                  {idx === 0 && <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  <span>{item.label[locale]}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        {fallbackNotice && (
          <div
            role="status"
            data-testid="flow-mentor-fallback"
            className="flex items-start gap-2 rounded-control border border-pending/50 bg-surface-selected p-3 text-xs leading-relaxed text-ink"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
            <span>{fallbackNotice}</span>
          </div>
        )}

        {thread.length > 0 || pendingQuestion ? (
          <div className="space-y-3" data-testid="flow-mentor-thread">
            {thread.map(reply => {
              const diffItems = reply.proposedPatch
                ? describeFlowPatchOps(reply.proposedPatch, flow, locale)
                : []
              return (
                <div key={reply.id} className="space-y-2">
                  {reply.userQuestion && (
                    <div className="flex justify-end">
                      <p className="max-w-[88%] rounded-control bg-surface-muted px-3 py-2 text-xs font-medium text-ink">
                        {reply.userQuestion}
                      </p>
                    </div>
                  )}

                  <div
                    data-testid="flow-mentor-reply"
                    className="space-y-3 rounded-control border border-border bg-page p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium leading-relaxed text-ink">{reply.caption}</p>
                      <button
                        type="button"
                        aria-label={
                          audio.speaking?.text === reply.caption
                            ? locale === 'hi' ? 'फ्लो मेंटर जवाब सुनना रोकें' : 'Stop reading Flow Mentor reply'
                            : locale === 'hi' ? 'फ्लो मेंटर का जवाब सुनें' : 'Listen to Flow Mentor reply'
                        }
                        onClick={() => {
                          if (audio.speaking?.text === reply.caption) {
                            audio.stop()
                          } else {
                            void audio.speak({
                              text: reply.caption,
                              locale: detectTtsLanguageForText(reply.caption, fallbackTtsLang),
                              scriptRevision: `flow-mentor-${reply.source}`,
                              scope: 'private',
                            })
                          }
                        }}
                        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
                      >
                        {audio.speaking?.text === reply.caption ? (
                          <Square className="h-3 w-3 fill-current text-mentor" aria-hidden="true" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-mentor" aria-hidden="true" />
                        )}
                        {audio.speaking?.text === reply.caption
                          ? locale === 'hi' ? 'रोकें' : 'Stop'
                          : locale === 'hi' ? 'सुनें' : 'Listen'}
                      </button>
                    </div>

                    {reply.equationLatex && <InlineLatex latex={reply.equationLatex} />}

                    {reply.proposedPatch && (
                      <div
                        data-testid="flow-mentor-apply-card"
                        className="rounded-control border-2 border-accent bg-surface-selected p-3"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          {locale === 'hi' ? 'प्रस्तावित आरेख बदलाव' : 'Proposed diagram change'}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-ink">
                          {reply.proposedPatch.summary}
                        </p>
                        {diffItems.length > 0 && (
                          <ul className="mt-2 space-y-1 font-mono text-[11px] text-ink">
                            {diffItems.map((op, i) => (
                              <li key={i} className="truncate">
                                {op.text}
                              </li>
                            ))}
                          </ul>
                        )}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            data-testid="flow-mentor-apply-btn"
                            onClick={() => handleApplyPatch(reply.id, reply.proposedPatch!)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {locale === 'hi' ? 'आरेख पर लागू करें (Apply)' : 'Apply to diagram'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onHighlightNodes([])
                              setThread(list =>
                                list.map(e =>
                                  e.id === reply.id ? { ...e, proposedPatch: null } : e,
                                ),
                              )
                            }}
                            className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            {locale === 'hi' ? 'रद्द करें' : 'Dismiss'}
                          </button>
                        </div>
                      </div>
                    )}

                    {reply.proposedReplace && (
                      <div
                        data-testid="flow-mentor-replace-card"
                        className="rounded-control border-2 border-accent bg-surface-selected p-3"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                          {locale === 'hi' ? 'नया आरेख प्रस्तावित' : 'Proposed new diagram'}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-ink">
                          {reply.proposedReplace.title}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-ink-muted">
                          {reply.proposedReplace.nodes.map(n => n.label).join(' → ')}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            data-testid="flow-mentor-replace-btn"
                            onClick={() => handleApplyReplace(reply.id, reply.proposedReplace!)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {locale === 'hi' ? 'नया आरेख लागू करें (Apply)' : 'Apply new diagram'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setThread(list =>
                                list.map(e =>
                                  e.id === reply.id ? { ...e, proposedReplace: null } : e,
                                ),
                              )
                            }}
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
                        data-testid="flow-mentor-applied-status"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-healthy"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        {locale === 'hi' ? 'बदलाव आरेख पर लागू हो गया।' : 'Diagram updated.'}
                      </p>
                    )}

                    {reply.clarification && (
                      <div
                        data-testid="flow-mentor-clarification"
                        className="space-y-2 rounded-control border border-border bg-surface p-3"
                      >
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <HelpCircle className="h-3.5 w-3.5 text-mentor" aria-hidden="true" />
                          {reply.clarification.question}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {reply.clarification.choices.map(choice => (
                            <button
                              key={choice}
                              type="button"
                              onClick={() =>
                                void submitQuestion(
                                  locale === 'hi'
                                    ? `${choice} के बारे में समझाएँ या इसे अपडेट करें`
                                    : `Focus on ${choice}`,
                                )
                              }
                              className="min-h-11 rounded-control border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent hover:bg-surface-selected"
                            >
                              {choice}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {reply.explanation && (
                      <p className="text-xs leading-relaxed text-ink-muted">{reply.explanation}</p>
                    )}
                  </div>
                </div>
              )
            })}
            {pendingQuestion && (
              <div className="space-y-2" role="status" data-testid="flow-mentor-pending-turn">
                <div className="flex justify-end">
                  <p className="max-w-[88%] rounded-control bg-surface-muted px-3 py-2 text-xs font-medium text-ink">
                    {pendingQuestion}
                  </p>
                </div>
                <div className="flex items-center gap-2 rounded-control border border-border bg-page p-3.5 text-xs text-ink-muted">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-mentor" aria-hidden="true" />
                  <span>
                    {locale === 'hi' ? 'फ्लो मेंटर आरेख देख रहा है…' : 'Flow Mentor is reading your diagram…'}
                  </span>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>
        ) : (
          <p className="mt-auto text-xs leading-relaxed text-ink-muted">
            {locale === 'hi'
              ? 'जैसे: "Server C जोड़ो", "YouTube streaming flow दिखाओ", या "x^2 - 5x + 6 = 0 हल करो" — हर बदलाव आपके Apply क्लिक के बाद ही लागू होगा।'
              : 'Try "Add Server C", "Replace with YouTube streaming flow", or "Solve x^2 - 5x + 6 = 0" — canvas edits always wait for Apply.'}
          </p>
        )}
      </div>

      {/* Bottom-Anchored Unified Voice + Text Composer */}
      <form
        onSubmit={e => {
          setReview(null)
          handleSubmit(e)
        }}
        className="mt-auto space-y-1.5 border-t border-border bg-page px-3.5 py-3"
      >
        <label htmlFor="flow-mentor-input" className="sr-only">
          {locale === 'hi'
            ? 'कुछ भी पूछें — आरेख बदलें, नया बनाएँ, या कॉन्सेप्ट समझें'
            : 'Ask anything — edit this flow, replace it, or explain a concept'}
        </label>
        <div className="overflow-hidden rounded-[14px] border border-border bg-surface transition-colors focus-within:border-accent">
          <textarea
            id="flow-mentor-input"
            ref={questionRef}
            rows={1}
            value={draft}
            onChange={e => {
              setDraft(e.target.value)
              if (!e.target.value.trim()) setReview(null)
            }}
            onKeyDown={e => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }}
            placeholder={
              locale === 'hi'
                ? 'बोलें या लिखें — "Server C जोड़ो", "नया आरेख बनाओ"…'
                : 'Type or speak — "Add Server C", "Show YouTube streaming flow"…'
            }
            className="field-sizing-content block max-h-32 min-h-11 w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {review && (
            <div className="mx-2.5 mb-2 flex flex-wrap items-center gap-x-3 rounded-control bg-surface-selected/75 px-3 py-1.5 text-xs text-ink">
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
                  setDraft(review.before)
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
            <VoiceInput
              lessonId="sandbox-flow"
              locale={locale}
              signedIn={isSignedIn}
              visible={voiceVisible}
              defaultLanguage={defaultSpokenLang}
              onStart={audio.stop}
              onTranscript={incoming => {
                const before = draftRef.current
                setDraft(before.trim() ? `${before.trim()} ${incoming.text}` : incoming.text)
                setReview({ draft: incoming, before })
                questionRef.current?.focus()
              }}
              onRequireAuth={onRequireAuth}
            />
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
        {(isSignedIn || audioStatus) && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5 text-xs text-ink-muted">
            {isSignedIn && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <label className="inline-flex items-center gap-1.5">
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-mentor" aria-hidden="true" />
                  <span className="sr-only">{voiceCopy.readWith}</span>
                  <select
                    aria-label={voiceCopy.readWith}
                    value={audio.engine}
                    onChange={e => audio.chooseEngine(e.target.value === 'device' ? 'device' : 'ai')}
                    className="min-h-11 rounded-full bg-transparent px-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                  >
                    <option value="ai">{`${voiceCopy.aiVoice} · ${activePreset.label}`}</option>
                    <option value="device">{voiceCopy.deviceVoice}</option>
                  </select>
                </label>
                {audio.engine === 'ai' && (
                  <Link
                    href="/profile"
                    className="inline-flex min-h-11 items-center rounded-full px-2 text-xs text-ink-muted hover:bg-surface-muted hover:text-ink"
                    title={locale === 'hi' ? 'प्रोफ़ाइल में आवाज़ बदलें' : 'Change AI tutor voice in Profile'}
                  >
                    {locale === 'hi' ? 'बदलें' : 'Change'}
                  </Link>
                )}
              </div>
            )}
            <p role="status" className={audioStatus ? 'text-xs font-medium text-ink' : 'sr-only'}>
              {audioStatus}
            </p>
          </div>
        )}
      </form>
    </div>
  )
}
