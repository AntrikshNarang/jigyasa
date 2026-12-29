'use client'

import '@xyflow/react/dist/style.css'
import 'katex/dist/katex.min.css'
import '../network/canvas.css'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
} from '@xyflow/react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  HelpCircle,
  Loader2,
  MessageSquare,
  Send,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  Wrench,
} from 'lucide-react'
import type { Locale } from '../../../learning/contracts/index.ts'
import {
  computeAutoFlowPositions,
  type EquationStep,
  type FollowUpEvaluation,
  type InteractiveFlow,
  type RuntimeLesson,
  type RuntimeVerificationResult,
} from '../../../learning/skills/runtime-schema.ts'
import { cn } from '../../cn.ts'
import { VisualSkillRenderer } from '../SkillRenderer.tsx'
import { emitLearningToast } from '../FeedbackToast.tsx'
import { playSoundCue } from '../sound.ts'
import { GENERIC_FLOW_NODE_TYPES, type GenericFlowNodeType } from './GenericFlowNode.tsx'

const SAMPLE_PROMPTS: readonly { label: string; prompt: string; locale?: Locale }[] = [
  {
    label: 'YouTube HLD',
    prompt: 'Teach me YouTube video upload and streaming system design (High-Level Design) with CDN, queue, transcoding workers, and storage.',
  },
  {
    label: 'YouTube (Hinglish)',
    prompt: 'mujhe youtube ka system design samjhaana upload wala',
  },
  {
    label: 'Solve 2x + 3 = 5',
    prompt: 'Can you help me solve 2x + 3 = 5 step by step?',
  },
  {
    label: 'Add 1/3 + 1/4',
    prompt: 'How do I add 1/3 + 1/4? Show me the LCM step and final answer.',
  },
  {
    label: 'Photosynthesis',
    prompt: 'Explain photosynthesis step by step with sunlight, water, CO2, chloroplast, glucose, oxygen, and its balanced chemical equation.',
  },
  {
    label: 'Binary Search',
    prompt: 'Teach me how Binary Search finds a target in a sorted array step by step.',
  },
  {
    label: '2/3 into 6ths (HI)',
    prompt: '2/3 को 6 बराबर हिस्सों में बाँटकर समतुल्य भिन्न समझाओ।',
    locale: 'hi',
  },
  {
    label: 'Balance Fe + O₂',
    prompt: 'Help me balance the iron rusting equation Fe + O2 -> Fe2O3 without changing subscripts.',
  },
  {
    label: 'Ethanoic acid',
    prompt: 'Show me the 2D molecular bond structure of ethanoic acid (vinegar) and explain its carboxyl group.',
  },
]

interface AgentRunState {
  lesson: RuntimeLesson
  verification: RuntimeVerificationResult
  usage: { inputTokens?: number; cachedInputTokens?: number; outputTokens?: number }
  estimatedInr: number
  ms: number
}

function InteractiveFlowPreview({
  flow,
  activeStepIndex,
}: {
  flow: InteractiveFlow
  activeStepIndex: number
}) {
  const activeNodeId = flow.steps[activeStepIndex]?.activeNodeId
  const positions = useMemo(() => computeAutoFlowPositions(flow, 'horizontal'), [flow])
  const stepNumberByNode = useMemo(() => {
    const map = new Map<string, number>()
    flow.steps.forEach((s, idx) => {
      if (!map.has(s.activeNodeId)) map.set(s.activeNodeId, idx + 1)
    })
    return map
  }, [flow.steps])

  const nodes: GenericFlowNodeType[] = useMemo(
    () =>
      flow.nodes.map(n => ({
        id: n.id,
        type: 'genericFlowNode',
        position: positions[n.id] ?? { x: 40, y: 100 },
        data: {
          kind: n.kind,
          label: n.label,
          detail: n.detail,
          active: n.id === activeNodeId,
          stepNumber: stepNumberByNode.get(n.id),
        },
      })),
    [flow.nodes, positions, activeNodeId, stepNumberByNode],
  )

  const edges: Edge[] = useMemo(
    () =>
      flow.edges.map((e, i) => {
        const isHot = e.from === activeNodeId || e.to === activeNodeId
        const stroke = isHot ? 'var(--signal)' : 'var(--border-node)'
        return {
          id: `agent-e-${i}`,
          source: e.from,
          target: e.to,
          label: e.label || undefined,
          animated: e.animated || isHot,
          type: 'smoothstep',
          style: { stroke, strokeWidth: isHot ? 3 : 2 },
          labelStyle: { fill: 'var(--fg-on-canvas)', fontSize: 11, fontWeight: 600 },
          labelBgStyle: { fill: 'var(--bg-canvas-bar)', fillOpacity: 0.92 },
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        }
      }),
    [flow.edges, activeNodeId],
  )

  return (
    <div className="jigyasa-rf h-[340px] w-full overflow-hidden rounded-control border border-node bg-canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={GENERIC_FLOW_NODE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.14 }}
        zoomOnScroll={false}
        nodesDraggable={false}
        nodesConnectable={false}
      >
        <Background color="#514743" gap={22} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}

function EquationBanner({ latex }: { latex: string }) {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    async function renderEq() {
      try {
        const katexMod = await import('katex')
        await import('katex/contrib/mhchem')
        if (cancelled) return
        const expr = latex.includes('\\ce{')
          ? latex
          : latex.includes('->')
            ? `\\ce{${latex}}`
            : latex
        setHtml(katexMod.default.renderToString(expr, { trust: false, throwOnError: false }))
      } catch {
        if (!cancelled) setHtml(null)
      }
    }
    void renderEq()
    return () => {
      cancelled = true
    }
  }, [latex])

  return (
    <div className="rounded-control border border-node bg-canvas px-4 py-3 text-center text-lg text-on-canvas">
      {html ? (
        <span dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <span className="font-mono">{latex}</span>
      )}
    </div>
  )
}

function EquationStepsView({
  steps,
  locale,
}: {
  steps: readonly EquationStep[]
  locale: Locale
}) {
  const [visibleCount, setVisibleCount] = useState(1)
  const [rendered, setRendered] = useState<string[]>([])

  useEffect(() => {
    setVisibleCount(1)
  }, [steps])

  useEffect(() => {
    let cancelled = false
    async function renderAll() {
      try {
        const katexMod = await import('katex')
        await import('katex/contrib/mhchem')
        if (cancelled) return
        const htmls = steps.map(s => {
          const expr = s.expressionLatex.includes('\\ce{')
            ? s.expressionLatex
            : s.expressionLatex.includes('->')
              ? `\\ce{${s.expressionLatex}}`
              : s.expressionLatex
          return katexMod.default.renderToString(expr, {
            trust: false,
            throwOnError: false,
            displayMode: true,
          })
        })
        setRendered(htmls)
      } catch {
        if (!cancelled) setRendered([])
      }
    }
    void renderAll()
    return () => {
      cancelled = true
    }
  }, [steps])

  const allShown = visibleCount >= steps.length

  return (
    <div
      data-testid="equation-steps-view"
      className="space-y-3 rounded-control border border-node bg-canvas p-4 text-on-canvas"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-highlight">
          {locale === 'hi'
            ? `चरण-दर-चरण हल (${visibleCount} / ${steps.length})`
            : `Step-by-step math derivation (${visibleCount} / ${steps.length})`}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={visibleCount <= 1}
            onClick={() => {
              setVisibleCount(c => Math.max(1, c - 1))
              playSoundCue('tick')
            }}
            className="inline-flex min-h-11 items-center gap-1 rounded-control border border-node bg-node px-3 py-1.5 text-xs font-semibold text-on-canvas disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {locale === 'hi' ? 'पिछला' : 'Prev'}
          </button>
          <button
            type="button"
            disabled={allShown}
            onClick={() => {
              const next = Math.min(steps.length, visibleCount + 1)
              setVisibleCount(next)
              if (next === steps.length) {
                playSoundCue('correct')
                emitLearningToast({
                  tone: 'success',
                  title: locale === 'hi' ? 'संपूर्ण हल तैयार! ✓' : 'Derivation complete! ✓',
                  detail: steps[steps.length - 1]?.operationLabel,
                })
              } else {
                playSoundCue('connect')
              }
            }}
            className="inline-flex min-h-11 items-center gap-1 rounded-control bg-signal px-3.5 py-1.5 text-xs font-semibold text-ink hover:opacity-95 disabled:opacity-40"
          >
            {locale === 'hi' ? 'अगला चरण' : 'Next step'}
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          {!allShown && (
            <button
              type="button"
              onClick={() => {
                setVisibleCount(steps.length)
                playSoundCue('connect')
              }}
              className="min-h-11 rounded-control border border-node bg-canvas-bar px-3 py-1.5 text-xs font-medium text-on-canvas hover:bg-node"
            >
              {locale === 'hi' ? 'सब दिखाएँ' : 'Reveal all'}
            </button>
          )}
        </div>
      </div>

      <ol className="space-y-2.5">
        {steps.slice(0, visibleCount).map((step, idx) => {
          const isLatest = idx === visibleCount - 1
          const isFinal = idx === steps.length - 1
          return (
            <li
              key={idx}
              className={cn(
                'rounded-control border p-3.5 transition-all',
                isFinal && isLatest
                  ? 'border-healthy bg-node/90'
                  : isLatest
                    ? 'border-signal bg-node/80'
                    : 'border-node/60 bg-canvas-bar/70 opacity-90',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold">
                  <span
                    className={cn(
                      'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold',
                      isFinal && isLatest ? 'bg-healthy text-ink' : 'bg-signal text-ink',
                    )}
                  >
                    {idx + 1}
                  </span>
                  <span className="text-highlight">{step.operationLabel}</span>
                </span>
              </div>

              <div className="my-2 overflow-x-auto text-center text-xl text-on-canvas">
                {rendered[idx] ? (
                  <span dangerouslySetInnerHTML={{ __html: rendered[idx] }} />
                ) : (
                  <span className="font-mono">{step.expressionLatex}</span>
                )}
              </div>

              <p className="text-xs leading-relaxed text-on-canvas-muted">{step.explanation}</p>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

export interface MiniAgentLabProps {
  locale: Locale
  onOpenInSandbox: (flow: InteractiveFlow) => void
}

export function MiniAgentLab({ locale, onOpenInSandbox }: MiniAgentLabProps) {
  const [prompt, setPrompt] = useState(SAMPLE_PROMPTS[0].prompt)
  const [loading, setLoading] = useState(false)
  const inFlightRef = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [runState, setRunState] = useState<AgentRunState | null>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const [selectedMcq, setSelectedMcq] = useState<string | null>(null)
  const [showHint, setShowHint] = useState(false)

  // Socratic question-back loop state
  const [replyText, setReplyText] = useState('')
  const [replyLoading, setReplyLoading] = useState(false)
  const [replyResult, setReplyResult] = useState<FollowUpEvaluation | null>(null)
  const [showTelemetry, setShowTelemetry] = useState(false)

  async function runGenerate(customPrompt?: string, customLocale?: Locale) {
    if (inFlightRef.current) return
    const activePrompt = (customPrompt ?? prompt).trim()
    if (!activePrompt) return
    inFlightRef.current = true
    setLoading(true)
    setError(null)
    setSelectedMcq(null)
    setShowHint(false)
    setReplyResult(null)
    setReplyText('')
    setStepIndex(0)

    try {
      const res = await fetch('/api/lab/agent', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'generate',
          prompt: activePrompt,
          locale: customLocale ?? locale,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        const rawErr = typeof data.error === 'string' ? data.error : ''
        setError(
          rawErr.includes('max_tokens')
            ? locale === 'hi'
              ? 'जवाब थोड़ा लंबा हो गया था — कृपया एक बार फिर प्रयास करें या प्रश्न थोड़ा छोटा रखें।'
              : 'That response ran slightly long — please try again or shorten the prompt slightly.'
            : rawErr || `Request failed (${res.status})`,
        )
        playSoundCue('error')
        return
      }
      setError(null)
      setRunState({
        lesson: data.lesson,
        verification: data.verification,
        usage: data.usage ?? {},
        estimatedInr: data.estimatedInr ?? 0,
        ms: data.ms ?? 0,
      })
      playSoundCue('connect')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error')
      playSoundCue('error')
    } finally {
      inFlightRef.current = false
      setLoading(false)
    }
  }

  async function handleSocraticSubmit(e: FormEvent) {
    e.preventDefault()
    if (!runState || !replyText.trim()) return
    setReplyLoading(true)
    try {
      const res = await fetch('/api/lab/agent', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'followup',
          topicTitle: runState.lesson.title,
          socraticQuestion: runState.lesson.socraticQuestion,
          learnerAnswer: replyText.trim(),
          locale,
        }),
      })
      const data = await res.json()
      if (res.ok && data.ok) {
        setReplyResult(data.evaluation)
        const v = data.evaluation.verdict
        if (v === 'correct') {
          playSoundCue('correct')
          emitLearningToast({ tone: 'success', title: 'Great reasoning!', detail: 'Your explanation nailed the core concept.' })
        } else if (v === 'unsure' || v === 'partial') {
          playSoundCue('close')
          emitLearningToast({ tone: 'hint', title: v === 'unsure' ? 'No worries — here is a hint!' : 'You are close!', detail: data.evaluation.deltaHint })
        } else {
          playSoundCue('error')
          emitLearningToast({ tone: 'hint', title: 'Good catch to check!', detail: data.evaluation.deltaHint })
        }
      }
    } finally {
      setReplyLoading(false)
    }
  }

  const lesson = runState?.lesson ?? null
  const activeOption = lesson?.mcq.options.find(o => o.id === selectedMcq) ?? null
  const isMcqCorrect = Boolean(lesson && selectedMcq === lesson.mcq.correctOptionId)

  return (
    <section
      data-testid="mini-agent-lab"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      {/* Header */}
      <div className="bg-canvas-bar px-5 py-4 text-on-canvas sm:px-6">
        <h2 className="font-display text-xl font-medium tracking-tight text-on-canvas">
          {locale === 'hi'
            ? 'किसी भी विषय को तुरंत विज़ुअल लेसन में बदलें'
            : 'Turn any topic into an interactive visual lesson'}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-on-canvas-muted">
          {locale === 'hi'
            ? 'कोई भी सवाल लिखें — Jigyasa सही आरेख, चरण-दर-चरण समीकरण या सिम्युलेटर और अभ्यास प्रश्न तैयार करता है।'
            : 'Describe a concept in English, Hindi, or Hinglish — Jigyasa builds the right flow diagram, equation stepper, or simulator with a quick check question.'}
        </p>
      </div>

      {/* Prompt Composer & Quick Samples */}
      <div className={cn('space-y-5 px-5 pt-5 sm:px-6 sm:pt-6', lesson && runState ? 'pb-4' : 'pb-6 sm:pb-7')}>
        {process.env.NODE_ENV === 'production' && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-control border border-pending/50 bg-surface-selected p-3.5 text-xs leading-relaxed text-ink"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
            <span>
              {locale === 'hi'
                ? 'लाइव मिनी एजेंट का उपयोग करने के लिए साइन इन करें या ऊपर दिए गए सभी 9 इंटरैक्टिव विज़ुअल कौशल और ओपन सैंडबॉक्स मुफ़्त में आज़माएँ।'
                : 'Quick AI mini-lesson generation is currently available in local preview. Explore all 9 Visual Skills, Open Sandbox, and full courses in Explore.'}
            </span>
          </div>
        )}

        <form
          onSubmit={e => {
            e.preventDefault()
            if (process.env.NODE_ENV === 'production') return
            void runGenerate()
          }}
          className="space-y-2.5"
        >
          <label
            htmlFor="mini-agent-prompt-input"
            className="block text-xs font-semibold text-ink-muted"
          >
            {locale === 'hi' ? 'आप क्या समझना चाहते हैं?' : 'What do you want to visualize?'}
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
            <textarea
              id="mini-agent-prompt-input"
              rows={2}
              aria-label="Topic prompt for Sarvam mini-agent"
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (process.env.NODE_ENV !== 'production' && !loading && prompt.trim().length >= 3) {
                    void runGenerate()
                  }
                }
              }}
              disabled={process.env.NODE_ENV === 'production'}
              placeholder={
                locale === 'hi'
                  ? 'जैसे: YouTube system design, Photosynthesis, Binary Search, या 2/3 into 6ths...'
                  : 'e.g. How YouTube upload & CDN streaming work, solving 2x + 3 = 5, or photosynthesis...'
              }
              className="field-sizing-content max-h-36 min-h-[68px] flex-1 resize-none rounded-control border border-border bg-page px-3.5 py-2.5 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={loading || prompt.trim().length < 3 || process.env.NODE_ENV === 'production'}
              className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-50 sm:self-end"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              {loading
                ? locale === 'hi'
                  ? 'Sarvam बना रहा है...'
                  : 'Generating...'
                : locale === 'hi'
                  ? 'लाइव लेसन बनाएँ'
                  : 'Generate live lesson'}
            </button>
          </div>
        </form>

        <div className="border-t border-border pt-4">
          <p className="mb-2.5 text-xs font-semibold text-ink-muted">
            {locale === 'hi' ? 'या एक उदाहरण चुनें:' : 'Try an example:'}
          </p>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_PROMPTS.map(item => {
              const isSelected = prompt.trim() === item.prompt.trim()
              return (
                <button
                  key={item.label}
                  type="button"
                  disabled={loading || process.env.NODE_ENV === 'production'}
                  onClick={() => {
                    setPrompt(item.prompt)
                    void runGenerate(item.prompt, item.locale ?? locale)
                  }}
                  className={cn(
                    'min-h-11 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50',
                    isSelected
                      ? 'border-accent bg-surface-selected text-ink'
                      : 'border-border bg-page text-ink hover:border-accent hover:bg-surface-selected',
                  )}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>

        {loading && !lesson && (
          <div
            role="status"
            className="space-y-3 rounded-control border border-border bg-page p-4 animate-pulse"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-ink">
              <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
              {locale === 'hi'
                ? 'विज़ुअल आरेख और अभ्यास प्रश्न तैयार हो रहे हैं…'
                : 'Building interactive visual and check question…'}
            </div>
            <div className="h-44 rounded-control bg-surface-muted" />
            <div className="h-4 w-2/3 rounded bg-surface-muted" />
          </div>
        )}

        {!lesson && !loading && !error && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-control bg-page px-4 py-3 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {locale === 'hi' ? 'इंटरैक्टिव फ़्लो आरेख' : 'Interactive flow diagrams'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sigma className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {locale === 'hi' ? 'चरण-दर-चरण समीकरण' : 'Step-by-step equations'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {locale === 'hi' ? 'लाइव सिम्युलेटर और क्विज़' : 'Live simulators & MCQ check'}
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-offline/40 bg-red-50 p-3.5 text-sm text-offline"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Rendered Runtime Lesson */}
      {lesson && runState && (
        <div className="space-y-5 border-t border-border px-5 py-6 sm:px-6">
          {/* Title, Verification Badge & Summary */}
          <div className="rounded-control border border-border bg-page p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-surface-selected px-2 py-0.5 text-xs font-semibold text-ink">
                  {lesson.subject}
                </span>
                {runState.verification.valid && (
                  <span className="inline-flex items-center gap-1 rounded bg-surface px-2 py-0.5 text-xs font-semibold text-healthy">
                    Verified ✓
                  </span>
                )}
                {process.env.NODE_ENV !== 'production' && showTelemetry && (
                  <span className="rounded bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted">
                    {lesson.visualKind}
                  </span>
                )}
              </div>
              {process.env.NODE_ENV !== 'production' && showTelemetry && (
                <span className="font-mono text-xs text-ink-muted">
                  {runState.ms}ms · out {runState.usage.outputTokens ?? '?'} tok · ~₹
                  {runState.estimatedInr.toFixed(4)}
                </span>
              )}
            </div>
            <h3 className="mt-2 font-display text-2xl font-semibold text-ink">{lesson.title}</h3>
            <p className="mt-1 text-sm text-ink-muted">{lesson.summary}</p>
            <p className="mt-2 rounded bg-surface px-3 py-2 text-xs font-medium text-ink">
              <strong>Key takeaway:</strong> {lesson.keyTakeaway}
            </p>
            {runState.verification.issues.length > 0 && (
              <p className="mt-2 text-xs text-offline">
                Verifier warnings: {runState.verification.issues.join(' · ')}
              </p>
            )}
          </div>

          {/* Optional Equation Banner */}
          {lesson.equationLatex && <EquationBanner latex={lesson.equationLatex} />}

          {/* Dynamic Visual Primitive */}
          {lesson.visualKind === 'equation-steps' && lesson.equationSteps ? (
            <EquationStepsView steps={lesson.equationSteps} locale={locale} />
          ) : lesson.visualKind === 'interactive-flow' && lesson.flow ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={stepIndex <= 0}
                    onClick={() => {
                      setStepIndex(s => Math.max(0, s - 1))
                      playSoundCue('tick')
                    }}
                    className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Prev step
                  </button>
                  <span className="font-mono text-xs font-semibold text-ink-muted">
                    Step {stepIndex + 1} / {lesson.flow.steps.length}
                  </span>
                  <button
                    type="button"
                    disabled={stepIndex >= lesson.flow.steps.length - 1}
                    onClick={() => {
                      setStepIndex(s => Math.min(lesson.flow!.steps.length - 1, s + 1))
                      playSoundCue('tick')
                    }}
                    className="inline-flex min-h-11 items-center gap-1 rounded-control border border-border bg-page px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-40"
                  >
                    Next step
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenInSandbox(lesson.flow!)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-accent bg-surface-selected px-3.5 py-1.5 text-xs font-semibold text-ink hover:bg-accent hover:text-white"
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  {locale === 'hi' ? 'ओपन सैंडबॉक्स में एडिट करें' : 'Edit in Open Sandbox'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <ReactFlowProvider>
                <InteractiveFlowPreview flow={lesson.flow} activeStepIndex={stepIndex} />
              </ReactFlowProvider>

              <div className="rounded-control border border-border bg-surface-selected px-4 py-3 text-sm text-ink">
                <strong className="font-mono text-xs uppercase text-ink-muted">
                  Step {stepIndex + 1}:
                </strong>{' '}
                {(lesson.flow.steps[stepIndex]?.caption ?? '').replace(/^step\s*\d+\s*[:.\-–]\s*/i, '')}
              </div>
            </div>
          ) : lesson.visualKind !== 'concept-only' &&
            lesson.visualKind !== 'interactive-flow' &&
            lesson.visualKind !== 'equation-steps' ? (
            <VisualSkillRenderer
              key={`${lesson.visualKind}-${JSON.stringify(runState.verification.extractedSkillInput)}`}
              skillId={lesson.visualKind}
              initialInput={runState.verification.extractedSkillInput ?? undefined}
              locale={locale}
            />
          ) : null}

          {/* Live Diagnostic MCQ + Live Socratic Follow-up Side-by-Side */}
          <div className="grid gap-4 lg:grid-cols-2">
            {/* MCQ */}
            <div className="space-y-3 rounded-control border border-border bg-page p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Live Diagnostic Check
                </span>
                <button
                  type="button"
                  onClick={() => setShowHint(v => !v)}
                  className="text-xs font-semibold text-mentor underline-offset-2 hover:underline"
                >
                  {showHint ? 'Hide hint' : 'Need a hint?'}
                </button>
              </div>
              <p className="text-sm font-semibold text-ink">{lesson.mcq.question}</p>
              {showHint && (
                <p className="rounded bg-surface-selected p-2.5 text-xs text-ink-muted">
                  <strong>Hint:</strong> {lesson.mcq.hint}
                </p>
              )}
              <div className="space-y-2">
                {lesson.mcq.options.map(opt => {
                  const chosen = selectedMcq === opt.id
                  const isRight = opt.id === lesson.mcq.correctOptionId
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSelectedMcq(opt.id)
                        playSoundCue(isRight ? 'correct' : 'error')
                        emitLearningToast(
                          isRight
                            ? { tone: 'success', title: locale === 'hi' ? 'शाबाश! बिल्कुल सही ✓' : 'Great work! Spot on ✓', detail: opt.feedback }
                            : { tone: 'hint', title: locale === 'hi' ? 'अच्छा प्रयास — एक बार फिर सोचें' : 'Not quite — see why below', detail: opt.feedback },
                        )
                      }}
                      className={cn(
                        'flex min-h-11 w-full items-start gap-2.5 rounded-control border p-3 text-left text-sm transition-colors',
                        chosen && isRight
                          ? 'border-healthy bg-emerald-50 text-healthy'
                          : chosen && !isRight
                            ? 'border-offline bg-red-50 text-ink'
                            : 'border-border bg-surface text-ink hover:border-accent',
                      )}
                    >
                      <span className="font-mono font-bold">{opt.id}.</span>
                      <span>{opt.label}</span>
                    </button>
                  )
                })}
              </div>
              {activeOption && (
                <div
                  role="status"
                  className={cn(
                    'flex items-start gap-2 rounded-control border p-3 text-xs leading-relaxed',
                    isMcqCorrect
                      ? 'border-healthy/40 bg-surface text-healthy'
                      : 'border-pending/40 bg-surface-selected text-ink',
                  )}
                >
                  {isMcqCorrect ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-healthy" aria-hidden="true" />
                  ) : (
                    <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden="true" />
                  )}
                  <span>{activeOption.feedback}</span>
                </div>
              )}
            </div>

            {/* Socratic Question-Back */}
            <div className="flex flex-col justify-between space-y-3 rounded-control border border-border bg-page p-4">
              <div className="space-y-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-mentor">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Agent Asks You Back (Socratic Turn)
                </span>
                <p className="text-sm font-medium text-ink">{lesson.socraticQuestion}</p>

                <form onSubmit={handleSocraticSubmit} className="space-y-2">
                  <textarea
                    rows={3}
                    value={replyText}
                    onChange={e => setReplyText(e.target.value)}
                    placeholder={
                      locale === 'hi'
                        ? 'अपना तर्क लिखें — एजेंट आपकी समझ की जाँच करेगा...'
                        : 'Type your reasoning — Sarvam will diagnose misconceptions or confirm...'
                    }
                    className="w-full rounded-control border border-border bg-surface p-2.5 text-sm text-ink"
                  />
                  <button
                    type="submit"
                    disabled={replyLoading || !replyText.trim()}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                  >
                    {replyLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Submit answer to agent
                  </button>
                </form>

                {replyResult && (
                  <div
                    role="status"
                    className={cn(
                      'space-y-1.5 rounded-control border p-3 text-xs leading-relaxed',
                      replyResult.verdict === 'correct'
                        ? 'border-healthy/40 bg-surface text-ink'
                        : replyResult.verdict === 'unsure'
                          ? 'border-mentor/40 bg-surface text-ink'
                          : 'border-pending/50 bg-surface-selected text-ink',
                    )}
                  >
                    <p className="font-mono font-bold uppercase text-ink">
                      {replyResult.verdict === 'unsure'
                        ? 'Guided Scaffold (No problem!)'
                        : `Verdict: ${replyResult.verdict}`}
                    </p>
                    <p>{replyResult.diagnosis}</p>
                    <p className="text-ink-muted">
                      <strong>Mental model:</strong> {replyResult.deltaHint}
                    </p>
                    <p className="pt-1 font-medium text-mentor">
                      Next: {replyResult.followUpQuestion}
                    </p>
                  </div>
                )}
              </div>

              {process.env.NODE_ENV !== 'production' && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowTelemetry(v => !v)}
                    className="text-xs font-medium text-ink-muted underline-offset-2 hover:underline"
                  >
                    {showTelemetry ? 'Hide developer trace' : 'Show developer trace'}
                  </button>
                  {showTelemetry && (
                    <pre className="mt-2 max-h-48 overflow-auto rounded bg-canvas p-3 font-mono text-[11px] text-on-canvas-muted">
                      {JSON.stringify(runState, null, 2)}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
