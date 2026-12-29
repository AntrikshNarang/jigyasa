'use client'

import 'katex/dist/katex.min.css'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Bot, ChevronDown, Loader2, Send, Sparkles } from 'lucide-react'
import type { CourseLanguage, ExpandedSection, SectionAskResponse } from '../../learning/contracts/course'
import { normalizeKatex } from '../../learning/latex'
import { emitQuotaExceededToast } from '../canvas/FeedbackToast'
import { newId } from './storage'

function InlineLatex({ latex }: { latex: string }) {
  const [html, setHtml] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    async function render() {
      try {
        const katexMod = await import('katex')
        await import('katex/contrib/mhchem')
        if (cancelled) return
        setHtml(
          katexMod.default.renderToString(normalizeKatex(latex), {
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
        <code className="font-mono text-xs">{latex}</code>
      )}
    </div>
  )
}

interface TutorTurn {
  id: string
  userQuestion: string
  caption: string
  explanation: string | null
  equationLatex: string | null
  isHint: boolean
}

export function SectionMentor({
  courseId,
  courseGoal,
  courseLanguage,
  section,
  solved,
  canAskLive,
  persistCloud = false,
  embedded = false,
}: {
  courseId?: string
  courseGoal: string
  courseLanguage?: CourseLanguage
  section: ExpandedSection
  solved: boolean
  canAskLive: boolean
  persistCloud?: boolean
  /** When mounted in the unified side rail or mobile bottom sheet, stay always open without extra toggle chrome. */
  embedded?: boolean
}) {
  const [open, setOpen] = useState(embedded)
  const [draft, setDraft] = useState('')
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [thread, setThread] = useState<TutorTurn[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const [loadedFromCloud, setLoadedFromCloud] = useState(false)
  const threadRef = useRef<TutorTurn[]>(thread)
  threadRef.current = thread
  const threadRefId = `${(courseId ?? 'plan').slice(0, 64)}:${section.objectiveId}`

  useEffect(() => {
    setThread([])
    setNotice(null)
    setPendingQuestion(null)
    setLoadedFromCloud(false)
  }, [threadRefId])

  useEffect(() => {
    if ((!open && !embedded) || !persistCloud || loadedFromCloud) return
    let cancelled = false
    async function load() {
      try {
        const res = await fetch(
          `/api/mentor/threads?surface=section&refId=${encodeURIComponent(threadRefId)}`,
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
              isHint?: boolean
            }>
          } | null
        }
        if (!cancelled) setLoadedFromCloud(true)
        if (!data.ok || !data.thread || cancelled || threadRef.current.length > 0) return
        const restored: TutorTurn[] = data.thread.messages.slice(-10).map(m => ({
          id: m.id,
          userQuestion: m.userQuestion ?? '',
          caption: m.caption,
          explanation: m.explanation ?? null,
          equationLatex: m.equationLatex ?? null,
          isHint: Boolean(m.isHint),
        }))
        if (restored.length > 0) setThread(restored)
      } catch {
        // Offline or pre-migration
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [open, persistCloud, loadedFromCloud, threadRefId])

  const hi = section.locale === 'hi'
  const correctLabel = section.options.find(o => o.id === section.correctOptionId)?.label

  const quickPrompts = hi
    ? [
        'इसे रोज़मर्रा के सरल उदाहरण से समझाएँ',
        'यह नियम काम क्यों करता है?',
        'Simple Hinglish mein samjhao',
      ]
    : [
        'Explain with a simpler everyday analogy',
        'Why does this rule work?',
        'Explain in simple Hinglish',
      ]

  async function askQuestion(questionText: string) {
    const trimmed = questionText.trim()
    if (!trimmed || loading) return

    if (!canAskLive) {
      setDraft(trimmed)
      setNotice(
        hi
          ? 'कस्टम फ़ॉलो-अप पूछने के लिए साइन इन करें (या ऊपर दिए गए मुफ़्त हिंट और विज़ुअल लैब का उपयोग करें)।'
          : 'Sign in to ask live follow-up questions (free hints and Visual Lab stay open without signing in).',
      )
      return
    }

    setLoading(true)
    setPendingQuestion(trimmed)
    setDraft('')
    setNotice(null)
    const history: { role: 'user' | 'assistant'; content: string }[] = []
    for (const turn of threadRef.current.slice(-2)) {
      history.push({ role: 'user', content: turn.userQuestion.slice(0, 380) })
      history.push({ role: 'assistant', content: turn.caption.slice(0, 380) })
    }

    try {
      const res = await fetch('/api/courses/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          courseGoal,
          sectionTitle: section.title,
          instruction: section.instruction,
          predictionQuestion: section.predictionQuestion,
          correctOptionLabel: correctLabel,
          solved,
          locale: section.locale,
          ...(courseLanguage ? { courseLanguage } : {}),
          question: trimmed,
          ...(history.length > 0 ? { history } : {}),
          idempotencyKey: newId(),
        }),
      })
      const data = (await res.json()) as SectionAskResponse
      if (!data.ok) {
        if (data.code === 'QUOTA_EXCEEDED') {
          emitQuotaExceededToast(section.locale)
        }
        setNotice(
          data.code === 'AUTH_REQUIRED'
            ? hi
              ? 'लाइव ट्यूटर के लिए साइन इन आवश्यक है।'
              : 'Sign in required for live tutor replies.'
            : data.code === 'QUOTA_EXCEEDED'
              ? hi
                ? 'आज की AI सीमा पूरी हो गई।'
                : 'Daily AI allowance reached.'
              : hi
                ? 'ट्यूटर अभी जवाब नहीं दे सका — कृपया फिर कोशिश करें।'
                : 'Could not reach the section tutor — try again in a moment.',
        )
        return
      }
      setThread(prev => {
        const next: TutorTurn[] = [
          ...prev.slice(-4),
          {
            id: newId(),
            userQuestion: trimmed,
            caption: data.caption,
            explanation: data.explanation,
            equationLatex: data.equationLatex,
            isHint: data.isHint,
          },
        ]
        if (persistCloud) {
          void fetch('/api/mentor/threads', {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              surface: 'section',
              refId: threadRefId,
              title: section.title.slice(0, 200),
              messages: next.map(turn => ({
                id: turn.id,
                userQuestion: turn.userQuestion.slice(0, 480),
                caption: turn.caption.slice(0, 580),
                explanation: turn.explanation ? turn.explanation.slice(0, 880) : null,
                equationLatex: turn.equationLatex ? turn.equationLatex.slice(0, 280) : null,
                source: 'live',
                isHint: turn.isHint,
              })),
            }),
          }).catch(() => undefined)
        }
        return next
      })
      setDraft('')
    } catch {
      setNotice(
        hi
          ? 'नेटवर्क समस्या — कृपया फिर कोशिश करें।'
          : 'Network error — please try again.',
      )
    } finally {
      setPendingQuestion(null)
      setLoading(false)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void askQuestion(draft)
  }

  const isExpanded = embedded || open

  return (
    <div
      data-testid="section-mentor"
      className={
        embedded
          ? 'flex h-full flex-col bg-surface text-ink'
          : 'mt-6 rounded-control border border-border bg-page'
      }
    >
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            aria-expanded={open}
            data-testid="section-mentor-toggle"
            onClick={() => setOpen(v => !v)}
            className="inline-flex min-h-11 items-center gap-2 text-left text-sm font-semibold text-ink hover:text-accent"
          >
            <Bot size={17} className="text-mentor" aria-hidden="true" />
            <span>{hi ? 'इस भाग के बारे में AI ट्यूटर से पूछें' : 'Ask AI Tutor about this section'}</span>
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={`transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-surface-selected text-mentor">
            <Bot className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold leading-tight text-ink">
              {hi ? 'AI सेक्शन ट्यूटर' : 'Section AI Tutor'}
            </h3>
            <p className="mt-0.5 truncate text-xs text-ink-muted">
              {hi ? 'हिंदी, Hinglish या English में पूछें' : 'Ask in English, Hindi, or Hinglish'}
            </p>
          </div>
        </div>
      )}

      {isExpanded && (
        <div
          className={
            embedded
              ? 'flex flex-1 flex-col gap-3 p-4'
              : 'space-y-3 border-t border-border p-4'
          }
        >
          <div className="flex flex-wrap gap-2">
            {quickPrompts.map(q => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void askQuestion(q)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-page px-3 py-1.5 text-left text-xs font-medium text-ink hover:border-accent hover:bg-surface-selected disabled:opacity-50"
              >
                <Sparkles size={13} className="shrink-0 text-mentor" aria-hidden="true" />
                <span>{q}</span>
              </button>
            ))}
          </div>

          {notice && (
            <p
              role="status"
              data-testid="section-mentor-notice"
              className="rounded-control border border-pending/40 bg-surface-selected px-3 py-2 text-xs text-ink"
            >
              {notice}
            </p>
          )}

          {(thread.length > 0 || pendingQuestion) && (
            <div
              className={embedded ? 'max-h-[380px] flex-1 space-y-3 overflow-y-auto pr-0.5' : 'space-y-3'}
              data-testid="section-mentor-thread"
            >
              {thread.map(turn => (
                <div key={turn.id} className="space-y-2">
                  <div className="flex justify-end">
                    <p className="max-w-[88%] rounded-control bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink">
                      {turn.userQuestion}
                    </p>
                  </div>
                  <div className="space-y-2 rounded-control border border-border bg-page p-3.5">
                    {turn.isHint && (
                      <p className="text-[11px] font-semibold text-mentor">
                        {hi ? 'संकेत (उत्तर छिपाया गया)' : 'Guided hint (answer kept hidden until you check)'}
                      </p>
                    )}
                    <p className="text-sm font-medium leading-relaxed text-ink">{turn.caption}</p>
                    {turn.equationLatex && <InlineLatex latex={turn.equationLatex} />}
                    {turn.explanation && (
                      <p className="text-xs leading-relaxed text-ink-muted">{turn.explanation}</p>
                    )}
                  </div>
                </div>
              ))}
              {pendingQuestion && (
                <div className="space-y-2" role="status" aria-live="polite">
                  <div className="flex justify-end">
                    <p className="max-w-[88%] rounded-control bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink">
                      {pendingQuestion}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 rounded-control border border-border bg-page p-3 text-xs text-ink-muted">
                    <Loader2 size={14} className="animate-spin text-mentor" aria-hidden="true" />
                    <span>{hi ? 'AI ट्यूटर सोच रहा है…' : 'AI Tutor is thinking…'}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className={embedded ? 'mt-auto flex items-center gap-2 pt-2' : 'flex items-center gap-2'}>
            <input
              type="text"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              aria-label={hi ? 'AI ट्यूटर से सवाल पूछें' : 'Ask AI Tutor a follow-up question'}
              placeholder={
                hi
                  ? 'हिंदी, Hinglish या English में कोई भी सवाल पूछें...'
                  : 'Ask anything — an analogy, why it works, or Hinglish...'
              }
              className="min-h-11 min-w-0 flex-1 rounded-control border border-border bg-page px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
            />
            <button
              type="submit"
              disabled={loading || !draft.trim()}
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              {canAskLive ? (hi ? 'पूछें' : 'Ask') : hi ? 'साइन इन' : 'Sign in'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
