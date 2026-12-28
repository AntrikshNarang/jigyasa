'use client'

import 'katex/dist/katex.min.css'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Bot, ChevronDown, Loader2, Send, Sparkles } from 'lucide-react'
import type { ExpandedSection, SectionAskResponse } from '../../learning/contracts/course'
import { normalizeKatex } from '../../learning/latex'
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
  courseGoal,
  section,
  solved,
  canAskLive,
}: {
  courseGoal: string
  section: ExpandedSection
  solved: boolean
  canAskLive: boolean
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(false)
  const [thread, setThread] = useState<TutorTurn[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const threadRef = useRef<TutorTurn[]>(thread)
  threadRef.current = thread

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
          question: trimmed,
          ...(history.length > 0 ? { history } : {}),
          idempotencyKey: newId(),
        }),
      })
      const data = (await res.json()) as SectionAskResponse
      if (!data.ok) {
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
      setThread(prev => [
        ...prev.slice(-4),
        {
          id: newId(),
          userQuestion: trimmed,
          caption: data.caption,
          explanation: data.explanation,
          equationLatex: data.equationLatex,
          isHint: data.isHint,
        },
      ])
      setDraft('')
    } catch {
      setNotice(
        hi
          ? 'नेटवर्क समस्या — कृपया फिर कोशिश करें।'
          : 'Network error — please try again.',
      )
    } finally {
      setLoading(false)
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    void askQuestion(draft)
  }

  return (
    <div
      data-testid="section-mentor"
      className="mt-6 rounded-control border border-border bg-page"
    >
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

      {open && (
        <div className="space-y-3 border-t border-border p-4">
          <div className="flex flex-wrap gap-2">
            {quickPrompts.map(q => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void askQuestion(q)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent hover:bg-surface-selected disabled:opacity-50"
              >
                <Sparkles size={13} className="text-mentor" aria-hidden="true" />
                {q}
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

          {thread.length > 0 && (
            <div className="space-y-3" data-testid="section-mentor-thread">
              {thread.map(turn => (
                <div key={turn.id} className="space-y-2">
                  <div className="flex justify-end">
                    <p className="max-w-[88%] rounded-control bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink">
                      {turn.userQuestion}
                    </p>
                  </div>
                  <div className="space-y-2 rounded-control border border-border bg-surface p-3.5">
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
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={e => setDraft(e.target.value)}
              aria-label={hi ? 'AI ट्यूटर से सवाल पूछें' : 'Ask AI Tutor a follow-up question'}
              placeholder={
                hi
                  ? 'हिंदी, Hinglish या English में कोई भी सवाल या उदाहरण पूछें...'
                  : 'Ask anything — a simpler analogy, why it works, or Hinglish...'
              }
              className="min-h-11 min-w-0 flex-1 rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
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
