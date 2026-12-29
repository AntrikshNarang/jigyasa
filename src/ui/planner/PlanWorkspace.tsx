'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Compass,
  FlaskConical,
  Globe,
  Languages,
  Loader2,
  Lock,
  Share2,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import type { AuthSession } from '../../learning/contracts/auth'
import type { Course, CourseLanguage, ExpandedSection, PlannedObjective } from '../../learning/contracts/course'
import {
  CONTENT_LANGUAGES,
  formatContentLanguageLabel,
  getContentLanguage,
  isContentLanguage,
} from '../../learning/contracts/languages'
import type { FlowPatch, FlowSnapshot, ReplaceFlowProposal } from '../../learning/contracts/flow-mentor'
import { APP_ROUTES } from '../../learning/contracts/registry'
import { applyFlowPatch } from '../../learning/flow-patch'
import { activeObjectives, totalMinutes } from '../../learning/planner'
import type { InteractiveFlow } from '../../learning/skills/runtime-schema'
import { visualLessons } from '../../learning/visualLessons'
import type { StoredCourseSummary } from '../../server/db/courses'
import { emitLearningToast, emitQuotaExceededToast } from '../canvas/FeedbackToast'
import { isSoundEnabled, playSoundCue, setSoundEnabled } from '../canvas/sound'
import { cn } from '../cn'
import { FlowMentorPanel } from '../mentor/FlowMentorPanel'
import { IndicFontLoader } from '../shell/IndicFontLoader'
import { LiveAllowanceStrip, notifyUsageUpdated } from '../usage/LiveAllowanceStrip'
import { applyExpansion, requestSection, type FailureCode } from './api'
import { ConfettiBurst } from './ConfettiBurst'
import { COPY, SECTION_FAILURE } from './copy'
import { OutlineEditor } from './OutlineEditor'
import { SectionMentor } from './SectionMentor'
import { SectionPractice } from './SectionPractice'
import { SANDBOX_HANDOFF_KEY } from './SectionVisual'
import { newId, noProgress, type Plan } from './storage'
import { primary, quiet, secondary } from './styles'

type Loading = { status: 'loading' } | { status: 'failed'; code: FailureCode; fallbackCourseId?: string }

const isDone = (plan: Plan, id: string) => {
  const last = plan.progress[id]?.lastAttempt
  return last != null && last === plan.sections[id]?.correctOptionId
}

function SectionLoadingSkeleton({ title, locale }: { title: string; locale: 'en' | 'hi' }) {
  const [phase, setPhase] = useState(0)
  useEffect(() => {
    const t = setTimeout(() => setPhase(1), 2800)
    return () => clearTimeout(t)
  }, [])
  return (
    <div role="status" aria-live="polite" data-testid="section-loading-skeleton" className="space-y-4 border-t border-border p-5">
      <div className="flex items-center gap-2 text-sm font-medium text-ink-muted">
        <Sparkles className="h-4 w-4 animate-pulse text-mentor" aria-hidden="true" />
        <span>
          {phase === 0
            ? locale === 'hi'
              ? `"${title}" तैयार किया जा रहा है…`
              : `Writing "${title}"…`
            : locale === 'hi'
              ? 'इंटरैक्टिव विज़ुअल और अभ्यास सवाल तैयार हो रहा है…'
              : 'Building interactive visual & practice check…'}
        </span>
      </div>
      <div className="space-y-2.5 animate-pulse">
        <div className="h-4 w-5/6 rounded bg-surface-muted" />
        <div className="h-4 w-full rounded bg-surface-muted" />
        <div className="h-4 w-3/4 rounded bg-surface-muted" />
      </div>
      <div className="h-[220px] w-full animate-pulse rounded-control bg-surface-muted" />
      <div className="space-y-2 animate-pulse pt-1">
        <div className="h-11 w-full rounded-control bg-surface-muted" />
        <div className="h-11 w-full rounded-control bg-surface-muted" />
        <div className="h-11 w-full rounded-control bg-surface-muted" />
      </div>
    </div>
  )
}

export function PlanWorkspace({
  plan,
  reviewedCourses,
  similarCourses = [],
  aiVoice,
  session = { status: 'guest' },
  canAskLive = false,
  persistCloud = false,
  cloudCourseId = null,
  cloudVisibility = null,
  isOwner = false,
  visibilityBusy = false,
  initialSectionId = null,
  onPublishCourse,
  onRequireAuth,
  onStartFollowUp,
  update,
  onChangeGoal,
}: {
  plan: Plan
  reviewedCourses: readonly Course[]
  similarCourses?: readonly StoredCourseSummary[]
  aiVoice: boolean
  session?: AuthSession
  canAskLive?: boolean
  persistCloud?: boolean
  cloudCourseId?: string | null
  cloudVisibility?: 'private' | 'public' | 'curated' | null
  isOwner?: boolean
  visibilityBusy?: boolean
  initialSectionId?: string | null
  onPublishCourse?: () => void
  onRequireAuth?: (reason: string) => void
  onStartFollowUp?: (priorKnowledge: string) => void
  update: (change: (plan: Plan) => Plan) => void
  onChangeGoal: () => void
}) {
  const router = useRouter()
  const t = COPY[plan.locale]
  const sample = plan.source === 'sample'
  const hi = plan.locale === 'hi'
  const isPublishedLocked = cloudVisibility === 'public' || cloudVisibility === 'curated'

  const [draft, setDraft] = useState<PlannedObjective[] | null>(null)
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled())
  const [celebrating, setCelebrating] = useState(false)
  const baseLanguage: CourseLanguage = plan.courseLanguage ?? plan.locale
  const [viewLang, setViewLang] = useState<CourseLanguage>(baseLanguage)
  const [translatedOutlines, setTranslatedOutlines] = useState<
    Partial<Record<CourseLanguage, { title: string; goal: string; titlesById: Record<string, string>; cacheHit: boolean }>>
  >({})
  const [translatedSections, setTranslatedSections] = useState<Record<string, ExpandedSection>>({})
  const [translatingOutline, setTranslatingOutline] = useState(false)
  const [translatingSectionKey, setTranslatingSectionKey] = useState<string | null>(null)
  const editing = draft !== null
  const outline = draft ?? plan.outline
  const active = activeObjectives(outline)
  const completedCount = active.filter(row => isDone(plan, row.id)).length
  const expandedActiveCount = active.filter(item => Boolean(plan.sections[item.id])).length
  const canPublishNow = active.length > 0 && expandedActiveCount >= active.length

  const [loading, setLoading] = useState<Record<string, Loading>>({})
  const [mobileMentorOpen, setMobileMentorOpen] = useState(false)
  const [companionTab, setCompanionTab] = useState<'flow' | 'tutor'>('flow')

  // Session-only Flow Mentor mutations & highlights per section (never overwrite DB!)
  const [mentorFlowOverrides, setMentorFlowOverrides] = useState<Record<string, InteractiveFlow>>({})
  const [flowRevisions, setFlowRevisions] = useState<Record<string, number>>({})
  const [highlightedNodesBySection, setHighlightedNodesBySection] = useState<Record<string, string[]>>({})

  const busy = useRef(new Map<string, string>())
  const warning = useRef<HTMLDialogElement>(null)
  const publishDialog = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const didAutoOpenInitial = useRef(false)

  const renamed = (draft ?? []).filter(
    row => plan.source === 'generated' && plan.outline.some(old => old.id === row.id && old.title !== row.title),
  )
  const affected = renamed.filter(
    row => plan.sections[row.id] || plan.progress[row.id] || loading[row.id]?.status === 'loading',
  )

  const openId = plan.outline.find(item => item.expanded)?.id ?? null
  const activeSection = openId ? plan.sections[openId] ?? null : null
  const remaining = active.find(item => !isDone(plan, item.id))

  // Sync `?section=<id>` via replaceState only when the URL actually changes (avoids Next.js 16 router churn)
  useEffect(() => {
    try {
      const url = new URL(window.location.href)
      if (openId) url.searchParams.set('section', openId)
      else url.searchParams.delete('section')
      const nextUrl = url.pathname + url.search
      const currUrl = window.location.pathname + window.location.search
      if (nextUrl !== currUrl) {
        window.history.replaceState(null, '', nextUrl)
      }
    } catch {
      // Ignore history restrictions
    }
  }, [openId])

  // Deep-link to `?section=<id>` strictly on first mount (read once; never auto-triggers paid AI expand on URL sync)
  useEffect(() => {
    if (didAutoOpenInitial.current) return
    didAutoOpenInitial.current = true
    if (!initialSectionId) return
    const target = plan.outline.find(item => item.id === initialSectionId && !item.skipped)
    if (target && plan.sections[target.id]) {
      show(target.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!focusId) return
    list.current?.querySelector<HTMLElement>(`[data-item="${focusId}"] button`)?.focus()
    setFocusId(null)
  }, [focusId])

  // Default companion tab to Flow Mentor when section has a flow, else Section Tutor
  const activeFlow = openId ? mentorFlowOverrides[openId] ?? activeSection?.flow ?? null : null
  const hasFlow = Boolean(activeFlow)
  useEffect(() => {
    setCompanionTab(hasFlow ? 'flow' : 'tutor')
  }, [openId, hasFlow])

  const activeFlowSnapshot = useMemo<FlowSnapshot | null>(() => {
    if (!activeFlow) return null
    return {
      nodes: activeFlow.nodes.map(n => ({
        id: n.id,
        kind: n.kind,
        label: n.label,
        detail: n.detail,
      })),
      edges: activeFlow.edges.map(e => ({
        from: e.from,
        to: e.to,
        label: e.label ?? '',
        animated: Boolean(e.animated),
      })),
    }
  }, [activeFlow])

  const show = (id: string | null) =>
    update(now => ({ ...now, outline: now.outline.map(item => ({ ...item, expanded: item.id === id })) }))

  /** Opens one section and writes it only if it does not exist yet. Siblings are never requested. */
  async function open(item: PlannedObjective) {
    show(item.id)
    if (item.skipped || plan.sections[item.id] || busy.current.has(item.id)) return
    const requestId = newId()
    busy.current.set(item.id, requestId)
    setLoading(now => ({ ...now, [item.id]: { status: 'loading' } }))
    const currentIndex = Math.max(0, plan.outline.findIndex(row => row.id === item.id))
    const coveredSummaries = plan.outline
      .slice(0, currentIndex)
      .map(row => {
        const prev = plan.sections[row.id]
        if (!prev) return null
        const firstSentence = prev.instruction.split(/(?<=[.!?।])\s+/)[0] ?? prev.instruction
        return `${row.title}: ${firstSentence}`.slice(0, 240)
      })
      .filter((s): s is string => Boolean(s))
    const response = await requestSection({
      courseId: plan.id,
      objectiveId: item.id,
      goal: plan.goal,
      experience: plan.experience,
      objectiveTitle: item.title,
      exerciseType: item.exerciseType,
      locale: plan.locale,
      ...(plan.courseLanguage ? { courseLanguage: plan.courseLanguage } : {}),
      outlineContext: {
        titles: plan.outline.map(row => row.title),
        currentIndex,
        ...(coveredSummaries.length > 0 ? { coveredSummaries } : {}),
      },
      idempotencyKey: requestId,
    })
    if (busy.current.get(item.id) !== requestId) return
    busy.current.delete(item.id)
    update(now => applyExpansion(now, item, response))
    notifyUsageUpdated()
    if (!response.ok && response.code === 'QUOTA_EXCEEDED') {
      emitQuotaExceededToast(plan.locale)
    }
    setLoading(({ [item.id]: _, ...rest }) => {
      if (response.ok) return rest
      const fallbackCourseId =
        'fallbackCourseId' in response &&
        ['AUTH_REQUIRED', 'QUOTA_EXCEEDED', 'PAID_DISABLED'].includes(response.code)
          ? response.fallbackCourseId
          : undefined
      return { ...rest, [item.id]: { status: 'failed', code: response.code, fallbackCourseId } }
    })
  }

  function editOutline() {
    if (!draft) {
      show(null)
      setDraft(plan.outline.map(row => ({ ...row, expanded: false })))
      return
    }
    if (affected.length) return warning.current?.showModal()
    saveDraft()
  }

  function saveDraft() {
    if (!draft) return
    warning.current?.close()
    for (const row of renamed) busy.current.delete(row.id)
    setLoading(current => {
      const next = { ...current }
      for (const row of renamed) delete next[row.id]
      return next
    })
    update(now => {
      const sections = { ...now.sections }
      const progress = { ...now.progress }
      for (const row of renamed) {
        delete sections[row.id]
        delete progress[row.id]
      }
      return { ...now, outline: draft, sections, progress }
    })
    setDraft(null)
  }

  function next(id: string) {
    const at = active.findIndex(item => item.id === id)
    const following = [...active.slice(at + 1), ...active.slice(0, at)].find(item => !isDone(plan, item.id))
    setFocusId(following?.id ?? id)
    if (following) void open(following)
    else show(null)
  }

  function handleApplyFlowPatch(patch: FlowPatch) {
    if (!openId || !activeFlowSnapshot || !activeFlow) return
    const applied = applyFlowPatch(activeFlowSnapshot, patch)
    const updatedFlow: InteractiveFlow = {
      nodes: applied.flow.nodes.map(n => ({
        id: n.id,
        kind: n.kind,
        label: n.label,
        detail: n.detail || n.label,
      })),
      edges: applied.flow.edges,
      steps:
        activeFlow.steps.filter(s => applied.flow.nodes.some(n => n.id === s.activeNodeId)).length >= 2
          ? activeFlow.steps.filter(s => applied.flow.nodes.some(n => n.id === s.activeNodeId))
          : applied.flow.nodes.slice(0, 3).map(n => ({ activeNodeId: n.id, caption: n.label })),
    }
    setMentorFlowOverrides(prev => ({ ...prev, [openId]: updatedFlow }))
    setFlowRevisions(prev => ({ ...prev, [openId]: (prev[openId] ?? 1) + 1 }))
    setHighlightedNodesBySection(prev => ({
      ...prev,
      [openId]: [...applied.addedNodeIds, ...applied.updatedNodeIds],
    }))
    setMobileMentorOpen(false)
    emitLearningToast({
      tone: 'success',
      title: hi ? 'आरेख अपडेट हो गया ✓' : 'Diagram updated ✓',
      detail: patch.summary,
    })
  }

  function handleReplaceFlow(proposal: ReplaceFlowProposal) {
    if (!openId) return
    const nextFlow: InteractiveFlow = {
      nodes: proposal.nodes.map(n => ({
        id: n.id,
        kind: n.kind,
        label: n.label,
        detail: n.detail || n.label,
      })),
      edges: proposal.edges,
      steps: proposal.nodes.slice(0, 4).map(n => ({ activeNodeId: n.id, caption: n.label })),
    }
    setMentorFlowOverrides(prev => ({ ...prev, [openId]: nextFlow }))
    setFlowRevisions(prev => ({ ...prev, [openId]: (prev[openId] ?? 1) + 1 }))
    setHighlightedNodesBySection(prev => ({
      ...prev,
      [openId]: proposal.nodes.map(n => n.id),
    }))
    setMobileMentorOpen(false)
    emitLearningToast({
      tone: 'success',
      title: hi ? 'नया आरेख लागू हो गया ✓' : 'New diagram applied ✓',
      detail: proposal.title,
    })
  }

  const activeSolved = Boolean(
    openId && activeSection && plan.progress[openId]?.lastAttempt === activeSection.correctOptionId,
  )

  const activeTranslatedOutline = viewLang !== baseLanguage ? translatedOutlines[viewLang] ?? null : null
  const displayGoal = activeTranslatedOutline?.goal ?? plan.goal
  const displaySectionTitle = (item: PlannedObjective) =>
    activeTranslatedOutline?.titlesById[item.id] ?? item.title
  const getDisplayedSection = (id: string): ExpandedSection | undefined => {
    const canonical = plan.sections[id]
    if (!canonical) return undefined
    if (viewLang === baseLanguage) return canonical
    return translatedSections[`${viewLang}:${id}`] ?? canonical
  }
  const activeDisplayedSection = openId ? getDisplayedSection(openId) ?? null : null
  const contentLangMeta = getContentLanguage(viewLang)
  const isNonLatinIndic = Boolean(contentLangMeta.scriptRegex)

  async function requestSectionTranslation(section: ExpandedSection, target: CourseLanguage) {
    if (target === baseLanguage) return
    const key = `${target}:${section.objectiveId}`
    if (translatedSections[key] || translatingSectionKey === key) return
    setTranslatingSectionKey(key)
    try {
      const res = await fetch('/api/courses/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scope: 'section',
          ...(cloudCourseId ? { courseId: cloudCourseId } : {}),
          section,
          sourceLanguage: baseLanguage,
          targetLanguage: target,
          idempotencyKey: newId(),
        }),
      })
      const data = (await res.json()) as {
        ok: boolean
        code?: string
        section?: ExpandedSection
        cacheHit?: boolean
      }
      if (!data.ok) {
        if (data.code === 'AUTH_REQUIRED') {
          onRequireAuth?.('Sign in with Google to translate this section into another Indian language.')
        } else if (data.code === 'QUOTA_EXCEEDED') {
          emitQuotaExceededToast(plan.locale)
        } else {
          emitLearningToast({
            tone: 'error',
            title: hi ? 'अनुवाद पूरा नहीं हो सका' : 'Translation unavailable right now',
            detail: hi ? 'मूल भाषा में पाठ दिखाया जा रहा है।' : 'Showing the original section instead.',
          })
        }
        return
      }
      if (data.section) {
        setTranslatedSections(prev => ({ ...prev, [key]: data.section! }))
        notifyUsageUpdated()
      }
    } catch {
      emitLearningToast({
        tone: 'error',
        title: hi ? 'अनुवाद विफल' : 'Could not translate section',
        detail: hi ? 'मूल भाषा में पाठ जारी रखें।' : 'Continuing in the original language.',
      })
    } finally {
      setTranslatingSectionKey(prev => (prev === key ? null : prev))
    }
  }

  async function handleSelectViewLanguage(nextLang: CourseLanguage) {
    if (nextLang === viewLang) return
    if (nextLang === baseLanguage) {
      setViewLang(baseLanguage)
      try {
        const url = new URL(window.location.href)
        url.searchParams.delete('lang')
        window.history.replaceState(null, '', url.pathname + url.search)
      } catch {
        // Ignore history errors
      }
      return
    }

    if (translatedOutlines[nextLang]) {
      setViewLang(nextLang)
      try {
        const url = new URL(window.location.href)
        url.searchParams.set('lang', nextLang)
        window.history.replaceState(null, '', url.pathname + url.search)
      } catch {
        // Ignore
      }
      if (openId && plan.sections[openId]) {
        void requestSectionTranslation(plan.sections[openId], nextLang)
      }
      return
    }

    setTranslatingOutline(true)
    try {
      const res = await fetch('/api/courses/translate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scope: 'outline',
          ...(cloudCourseId ? { courseId: cloudCourseId } : {}),
          title: plan.goal.slice(0, 200),
          goal: plan.goal,
          outline: plan.outline.map(o => ({ id: o.id, title: o.title })),
          sourceLanguage: baseLanguage,
          targetLanguage: nextLang,
          idempotencyKey: newId(),
        }),
      })
      const data = (await res.json()) as {
        ok: boolean
        code?: string
        cacheHit?: boolean
        translation?: { title: string; goal: string; outline: { id: string; title: string }[] }
      }
      if (!data.ok || !data.translation) {
        if (data.code === 'AUTH_REQUIRED') {
          onRequireAuth?.(
            `Sign in with Google to translate this course into ${formatContentLanguageLabel(nextLang)}.`,
          )
        } else if (data.code === 'QUOTA_EXCEEDED') {
          emitQuotaExceededToast(plan.locale)
        } else {
          emitLearningToast({
            tone: 'error',
            title: hi ? 'कोर्स अनुवाद उपलब्ध नहीं' : 'Could not translate course right now',
            detail: hi ? 'कृपया थोड़ी देर बाद फिर कोशिश करें।' : 'Try again in a moment.',
          })
        }
        return
      }
      const titlesById: Record<string, string> = {}
      for (const item of data.translation.outline) titlesById[item.id] = item.title
      setTranslatedOutlines(prev => ({
        ...prev,
        [nextLang]: {
          title: data.translation!.title,
          goal: data.translation!.goal,
          titlesById,
          cacheHit: Boolean(data.cacheHit),
        },
      }))
      setViewLang(nextLang)
      notifyUsageUpdated()
      try {
        const url = new URL(window.location.href)
        url.searchParams.set('lang', nextLang)
        window.history.replaceState(null, '', url.pathname + url.search)
      } catch {
        // Ignore
      }
      emitLearningToast({
        tone: 'success',
        title: `${formatContentLanguageLabel(nextLang)} ${data.cacheHit ? '· Instant cached translation' : 'ready'}`,
        detail: 'Open any section below to view it in this language.',
      })
      if (openId && plan.sections[openId]) {
        void requestSectionTranslation(plan.sections[openId], nextLang)
      }
    } catch {
      emitLearningToast({
        tone: 'error',
        title: 'Translation failed',
        detail: 'Please check your connection and try again.',
      })
    } finally {
      setTranslatingOutline(false)
    }
  }

  // Whenever the learner opens an already-expanded section while reading in a translated language,
  // lazily translate that section on demand (0 calls if already cached!).
  useEffect(() => {
    if (viewLang === baseLanguage || !openId) return
    const canonical = plan.sections[openId]
    if (!canonical) return
    const key = `${viewLang}:${openId}`
    if (!translatedSections[key] && translatingSectionKey !== key) {
      void requestSectionTranslation(canonical, viewLang)
    }
  }, [viewLang, baseLanguage, openId, plan.sections, translatedSections, translatingSectionKey])

  const courseFinished = active.length > 0 && completedCount === active.length
  const wasFinishedRef = useRef(courseFinished)
  useEffect(() => {
    if (courseFinished && !wasFinishedRef.current) {
      setCelebrating(true)
      playSoundCue('complete')
      emitLearningToast({
        tone: 'success',
        title: hi ? 'कोर्स पूरा हुआ!' : 'Course complete!',
        detail: hi
          ? `आपने सभी ${active.length} भाग पूरे कर लिए।`
          : `You completed all ${active.length} sections — pick your next step below.`,
      })
    }
    wasFinishedRef.current = courseFinished
  }, [courseFinished, active.length, hi])

  const lastCourseFlow = useMemo<InteractiveFlow | null>(() => {
    for (let i = active.length - 1; i >= 0; i -= 1) {
      const id = active[i].id
      const candidate = mentorFlowOverrides[id] ?? plan.sections[id]?.flow ?? null
      if (candidate && candidate.nodes.length >= 2) return candidate
    }
    return null
  }, [active, mentorFlowOverrides, plan.sections])

  function toggleSound() {
    const next = !soundOn
    setSoundEnabled(next)
    setSoundOn(next)
    if (next) playSoundCue('tick')
  }

  function handleExploreInLab() {
    if (lastCourseFlow) {
      try {
        sessionStorage.setItem(SANDBOX_HANDOFF_KEY, JSON.stringify({ flow: lastCourseFlow }))
      } catch {
        // Ignore storage restrictions
      }
      router.push('/lab?tab=sandbox')
      return
    }
    router.push(APP_ROUTES.lab)
  }

  const suggestedCourses = useMemo(() => {
    const currentKeys = new Set([plan.id, cloudCourseId ?? ''])
    const goalWords = new Set(
      plan.goal
        .toLowerCase()
        .split(/[^a-z0-9\u0900-\u097f]+/i)
        .filter(w => w.length >= 4),
    )
    return similarCourses
      .filter(c => !currentKeys.has(c.id) && (!c.slug || !currentKeys.has(c.slug)))
      .map(c => {
        let score = 0
        if (c.courseLanguage === (plan.courseLanguage ?? plan.locale)) score += 2
        if (c.visibility === 'curated') score += 1
        const text = `${c.topic} ${c.title} ${c.goal}`.toLowerCase()
        for (const w of goalWords) {
          if (text.includes(w)) score += 3
        }
        return { course: c, score }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(x => x.course)
  }, [similarCourses, plan.id, plan.goal, plan.courseLanguage, plan.locale, cloudCourseId])

  function handleGenerateNextCourse() {
    const sectionList = active.map(s => s.title).slice(0, 5).join(', ')
    const prior = `Completed "${plan.goal}" (covered: ${sectionList}).`.slice(0, 380)
    if (onStartFollowUp) {
      onStartFollowUp(prior)
    } else {
      onChangeGoal()
    }
  }

  const renderMentorBody = (voiceVisible: boolean) => {
    if (!activeSection || !openId) {
      return (
        <div className="flex h-full flex-col justify-center gap-2.5 p-6 text-center">
          <Bot className="mx-auto h-7 w-7 text-mentor" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink">
            {hi ? 'AI मेंटर साथ में तैयार है' : 'AI Companion ready'}
          </p>
          <p className="text-xs leading-relaxed text-ink-muted">
            {hi
              ? 'कोई भी भाग खोलें — फिर यहाँ सवाल पूछें, आसान उदाहरण माँगें, या आरेख को लाइव बदलें।'
              : 'Open any section on the left to ask follow-up questions, get analogies, or edit its diagram live.'}
          </p>
        </div>
      )
    }

    const showFlowMentor = hasFlow && activeFlowSnapshot && companionTab === 'flow'
    return (
      <div className="flex h-full flex-col">
        {hasFlow && (
          <div
            role="tablist"
            aria-label={hi ? 'AI सहायक मोड' : 'AI assistant mode'}
            className="grid grid-cols-2 border-b border-border bg-page p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={companionTab === 'flow'}
              onClick={() => setCompanionTab('flow')}
              className={cn(
                'min-h-10 rounded-[8px] px-2.5 text-xs font-semibold transition-colors',
                companionTab === 'flow'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              {hi ? 'फ़्लो मेंटर' : 'Flow Mentor'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={companionTab === 'tutor'}
              onClick={() => setCompanionTab('tutor')}
              className={cn(
                'min-h-10 rounded-[8px] px-2.5 text-xs font-semibold transition-colors',
                companionTab === 'tutor'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              {hi ? 'सेक्शन ट्यूटर' : 'Section Tutor'}
            </button>
          </div>
        )}

        {showFlowMentor ? (
          <div className="flex-1">
            <FlowMentorPanel
              flow={activeFlowSnapshot}
              flowRevision={flowRevisions[openId] ?? 1}
              domainTitle={activeSection.title}
              locale={plan.locale}
              courseLanguage={viewLang}
              voiceVisible={voiceVisible}
              selectedNodeId={null}
              session={session}
              onApplyPatch={handleApplyFlowPatch}
              onReplaceFlow={handleReplaceFlow}
              onHighlightNodes={ids =>
                setHighlightedNodesBySection(prev => ({ ...prev, [openId]: ids }))
              }
              onRequireAuth={reason => {
                if (onRequireAuth) onRequireAuth(reason)
                else {
                  emitLearningToast({
                    tone: 'hint',
                    title: hi ? 'साइन इन आवश्यक' : 'Sign in required',
                    detail: reason,
                  })
                }
              }}
            />
          </div>
        ) : (
          <div className="flex-1">
            <SectionMentor
              courseId={cloudCourseId ?? plan.id}
              courseGoal={displayGoal}
              courseLanguage={viewLang}
              section={activeDisplayedSection ?? activeSection}
              solved={activeSolved}
              canAskLive={canAskLive}
              persistCloud={persistCloud}
              voiceVisible={voiceVisible}
              onRequireAuth={reason => {
                if (onRequireAuth) onRequireAuth(reason)
                else {
                  emitLearningToast({
                    tone: 'hint',
                    title: hi ? 'साइन इन आवश्यक' : 'Sign in required',
                    detail: reason,
                  })
                }
              }}
              embedded
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <main lang={plan.locale} className="mx-auto max-w-[1320px] px-4 pb-24 pt-4 sm:px-6 lg:pb-16">
      <IndicFontLoader language={viewLang} />
      {/* Compact Breadcrumb & Course Controls Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs sm:text-sm">
          <Link
            href={APP_ROUTES.explore}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-control px-2 text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hi ? 'एक्सप्लोर' : 'Explore'}</span>
          </Link>
          <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-ink-muted sm:inline" aria-hidden="true" />
          <span aria-current="page" className="hidden max-w-[340px] truncate font-medium text-ink sm:inline">
            {plan.goal}
          </span>
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <label
            className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-surface px-2.5 text-xs font-medium text-ink"
            title={hi ? 'कोर्स की भाषा बदलें या अनुवाद करें' : 'Read or translate this course in another Indian language'}
          >
            {translatingOutline ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
            ) : (
              <Languages className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            )}
            <span className="sr-only">Course reading language</span>
            <select
              aria-label="Read course in language"
              data-testid="course-translate-select"
              value={viewLang}
              disabled={translatingOutline}
              onChange={e => {
                const v = e.target.value
                if (isContentLanguage(v)) void handleSelectViewLanguage(v)
              }}
              className="min-h-9 bg-transparent pr-1 text-xs font-semibold text-ink focus:outline-none"
            >
              {CONTENT_LANGUAGES.map(item => (
                <option key={item.code} value={item.code} lang={item.bcp47}>
                  {item.code === baseLanguage
                    ? `${formatContentLanguageLabel(item.code)} (Original)`
                    : formatContentLanguageLabel(item.code)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-pressed={soundOn}
            onClick={toggleSound}
            className={cn(
              'inline-flex min-h-10 items-center gap-1.5 rounded-control border px-3 text-xs font-medium transition-colors',
              soundOn
                ? 'border-accent bg-surface-selected text-ink'
                : 'border-border bg-surface text-ink-muted hover:text-ink',
            )}
          >
            {soundOn ? (
              <Volume2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{soundOn ? (hi ? 'ध्वनि: चालू' : 'Sound: On') : hi ? 'ध्वनि: बंद' : 'Sound: Off'}</span>
          </button>
          {cloudCourseId && isOwner && cloudVisibility && cloudVisibility !== 'curated' && onPublishCourse && (
            cloudVisibility === 'public' ? (
              <span className="inline-flex min-h-10 items-center gap-1 rounded-control bg-surface-muted px-3 text-xs font-semibold text-ink">
                <Globe className="h-3.5 w-3.5 text-healthy" aria-hidden="true" />
                {hi ? 'प्रकाशित' : 'Published'}
              </span>
            ) : (
              <button
                type="button"
                disabled={visibilityBusy || !canPublishNow}
                data-testid="plan-publish-btn"
                title={
                  canPublishNow
                    ? undefined
                    : `Open all sections first (${expandedActiveCount}/${active.length} ready)`
                }
                onClick={() => publishDialog.current?.showModal()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-surface px-3 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                {visibilityBusy
                  ? hi
                    ? 'प्रकाशित हो रहा है…'
                    : 'Publishing…'
                  : canPublishNow
                    ? hi
                      ? 'प्रकाशित करें'
                      : 'Publish online'
                    : hi
                      ? `प्रकाशित (${expandedActiveCount}/${active.length})`
                      : `Publish (${expandedActiveCount}/${active.length})`}
              </button>
            )
          )}
        </div>
      </div>

      <LiveAllowanceStrip session={session} locale={plan.locale} className="mb-4" />
      <ConfettiBurst active={celebrating} onDone={() => setCelebrating(false)} />

      {/* Unified 2-Column Studio: Wide Interactive Sections on Left + Sticky AI Companion on Right */}
      <div
        className={cn(
          'grid items-start gap-6',
          editing
            ? 'mx-auto max-w-[780px] grid-cols-1'
            : 'lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_400px]',
        )}
      >
        {/* Main Course Column (Single Source of Truth — zero duplicate section titles) */}
        <div className="min-w-0 space-y-5">
          <section className="rounded-card border border-border bg-surface p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h1 tabIndex={-1} data-stage-heading className="font-display text-3xl font-medium tracking-tight text-ink">
                  {sample ? t.sampleTitle : t.planTitle}
                </h1>
                <p
                  lang={contentLangMeta.bcp47}
                  className={cn(
                    'mt-1.5 text-base text-ink [overflow-wrap:anywhere]',
                    isNonLatinIndic ? 'leading-[1.7]' : 'leading-snug',
                  )}
                >
                  {displayGoal}
                </p>
                {activeTranslatedOutline && (
                  <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-surface-selected px-2.5 py-0.5 text-[11px] font-medium text-ink">
                    <Languages className="h-3 w-3 text-accent" aria-hidden="true" />
                    <span>
                      Reading in {formatContentLanguageLabel(viewLang)}
                      {activeTranslatedOutline.cacheHit ? ' · cached' : ''}
                    </span>
                  </p>
                )}
                <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-muted">
                  <span className="font-medium text-ink">{t.summary(active.length, totalMinutes(outline))}</span>
                  <span aria-hidden="true">·</span>
                  <span role="status">{t.completed(completedCount, active.length)}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isPublishedLocked && (
                  <button type="button" className={secondary} onClick={editOutline}>
                    {editing ? t.doneEditing : t.edit}
                  </button>
                )}
                {editing && (
                  <button type="button" className={quiet} onClick={() => setDraft(null)}>
                    {t.cancelEdits}
                  </button>
                )}
              </div>
            </div>

            {!editing && (
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4">
                {remaining ? (
                  <button
                    type="button"
                    className={primary}
                    onClick={() => {
                      setFocusId(remaining.id)
                      void open(remaining)
                    }}
                  >
                    {Object.keys(plan.progress).length ? t.resume : t.start}
                  </button>
                ) : (
                  <p role="status" className="font-semibold text-healthy">
                    {t.finished}
                  </p>
                )}
                <button type="button" className={quiet} onClick={onChangeGoal}>
                  {sample ? t.backToDetails : t.changeGoal}
                </button>
              </div>
            )}

            <p className={cn('mt-3 text-xs leading-relaxed', sample ? 'rounded-control bg-surface-selected p-3 text-ink' : 'text-ink-muted')}>
              {sample
                ? t.sampleNote
                : plan.source === 'curated'
                  ? t.curatedNote
                  : plan.source === 'fixture'
                    ? t.savedNote
                    : t.aiNote}
            </p>
            {cloudCourseId && isOwner && cloudVisibility === 'private' && !canPublishNow && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                {hi
                  ? `प्रकाशित करने के लिए सभी भाग खोलें (${expandedActiveCount}/${active.length})`
                  : `Open all sections to publish (${expandedActiveCount}/${active.length})`}
              </p>
            )}
          </section>

          {editing ? (
            <section className="rounded-card border border-border bg-surface p-5">
              {plan.source === 'generated' && Object.keys(plan.sections).length > 0 && (
                <p role="status" className="mb-3 text-sm text-ink-muted">
                  {t.editWarning}
                </p>
              )}
              <OutlineEditor outline={outline} t={t} onChange={setDraft} />
            </section>
          ) : (
            <section aria-labelledby="sections-heading">
              <h2 id="sections-heading" className="sr-only">
                {t.sections}
              </h2>
              <ol ref={list} className="grid gap-3">
                {plan.outline.map((item, idx) => {
                  const section = plan.sections[item.id]
                  const state = loading[item.id]
                  const done = isDone(plan, item.id)
                  const tag =
                    state?.status === 'loading'
                      ? t.writing
                      : item.skipped
                        ? t.skippedTag
                        : done
                          ? t.doneTag
                          : item.skippable
                            ? t.optionalTag
                            : ''
                  const origin =
                    section && (plan.source === 'generated' || plan.source === 'curated')
                      ? (() => {
                          const authored = visualLessons.find(
                            lesson => lesson[plan.locale].instruction === section.instruction,
                          )
                          return authored
                            ? authored.reviewed
                              ? t.reviewedSection
                              : t.draftSection
                            : t.aiSection
                        })()
                      : ''
                  return (
                    <li
                      key={item.id}
                      data-item={item.id}
                      className={cn(
                        'overflow-hidden rounded-card border bg-surface transition-colors',
                        item.expanded ? 'border-accent' : 'border-border',
                      )}
                    >
                      <button
                        type="button"
                        disabled={item.skipped}
                        aria-expanded={item.expanded}
                        onClick={() => (item.expanded ? show(null) : void open(item))}
                        className="flex min-h-[68px] w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-page disabled:opacity-50"
                      >
                        <span
                          className={cn(
                            'grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold',
                            done
                              ? 'bg-healthy text-white'
                              : item.expanded
                                ? 'bg-accent text-white'
                                : 'bg-surface-muted text-ink',
                          )}
                        >
                          {done ? <Check size={15} aria-hidden="true" /> : idx + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <strong
                            lang={contentLangMeta.bcp47}
                            className={cn(
                              'block font-semibold text-ink [overflow-wrap:anywhere]',
                              isNonLatinIndic && 'leading-[1.65]',
                              item.skipped && 'line-through',
                            )}
                          >
                            {displaySectionTitle(item)}
                          </strong>
                          <span className="mt-0.5 block text-xs text-ink-muted">
                            {item.estimatedMinutes} {t.min}
                            {tag ? `, ${tag}` : ''}
                            {origin ? ` · ${origin}` : ''}
                          </span>
                        </span>
                        {!item.skipped && !done && (
                          <span
                            className={cn(
                              'hidden shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium sm:inline-flex',
                              section
                                ? 'bg-healthy/10 text-healthy'
                                : 'bg-surface-muted text-ink-muted',
                            )}
                          >
                            {section
                              ? hi
                                ? 'तैयार'
                                : 'Ready'
                              : hi
                                ? 'तैयार करें (~5s)'
                                : 'Generate (~5s)'}
                          </span>
                        )}
                        <ChevronDown
                          size={18}
                          aria-hidden="true"
                          className={cn(
                            'shrink-0 text-ink-muted transition-transform',
                            item.expanded && 'rotate-180',
                          )}
                        />
                      </button>

                      {item.expanded &&
                        (section ? (
                          <div lang={contentLangMeta.bcp47} className={cn(isNonLatinIndic && 'leading-[1.7]')}>
                            {translatingSectionKey === `${viewLang}:${item.id}` && (
                              <div
                                role="status"
                                className="flex items-center gap-2 border-t border-border bg-surface-selected px-5 py-2.5 text-xs font-medium text-ink"
                              >
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                                <span>
                                  Translating this section into {formatContentLanguageLabel(viewLang)}…
                                </span>
                              </div>
                            )}
                            <SectionPractice
                              courseId={cloudCourseId ?? plan.id}
                              courseGoal={displayGoal}
                              contentLanguage={viewLang}
                              section={getDisplayedSection(item.id) ?? section}
                              t={t}
                              aiVoice={aiVoice}
                              canAskLive={canAskLive}
                              persistCloud={persistCloud}
                              hideInlineMentor
                              liveFlowOverride={mentorFlowOverrides[item.id] ?? null}
                              highlightedNodeIds={highlightedNodesBySection[item.id] ?? []}
                              isModifiedByMentor={Boolean(mentorFlowOverrides[item.id])}
                              onResetFlow={() => {
                                setMentorFlowOverrides(prev => {
                                  const nextMap = { ...prev }
                                  delete nextMap[item.id]
                                  return nextMap
                                })
                                setHighlightedNodesBySection(prev => ({ ...prev, [item.id]: [] }))
                                setFlowRevisions(prev => ({ ...prev, [item.id]: (prev[item.id] ?? 1) + 1 }))
                              }}
                              progress={plan.progress[item.id] ?? noProgress}
                              isLast={!active.some(other => other.id !== item.id && !isDone(plan, other.id))}
                              onProgress={progress =>
                                update(now => ({ ...now, progress: { ...now.progress, [item.id]: progress } }))
                              }
                              onNext={() => next(item.id)}
                            />
                          </div>
                        ) : state?.status === 'loading' ? (
                          <SectionLoadingSkeleton title={item.title} locale={plan.locale} />
                        ) : state?.status === 'failed' ? (
                          <div role="status" className="border-t border-border p-5">
                            {(() => {
                              const fallback = state.fallbackCourseId
                                ? reviewedCourses.find(
                                    course =>
                                      course.id === state.fallbackCourseId &&
                                      course.status === 'published' &&
                                      course.languages.includes(plan.locale),
                                  )
                                : undefined
                              return (
                                <>
                                  <p className="flex gap-2 text-sm text-offline">
                                    <CircleAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
                                    {SECTION_FAILURE[state.code][plan.locale]}
                                  </p>
                                  {fallback?.lessons[0] && (
                                    <div className="mt-3">
                                      <Link className={secondary} href={APP_ROUTES.lesson(fallback.lessons[0].lessonId)}>
                                        {t.openCourse} · {fallback.title[plan.locale]}
                                      </Link>
                                    </div>
                                  )}
                                </>
                              )
                            })()}
                            <button
                              type="button"
                              className={`${primary} mt-4`}
                              onClick={() => {
                                setFocusId(item.id)
                                void open(item)
                              }}
                            >
                              {t.retry}
                            </button>
                          </div>
                        ) : null)}
                    </li>
                  )
                })}
              </ol>
            </section>
          )}

          {/* Post-Course Celebration & Guided Next Steps */}
          {!editing && courseFinished && (
            <section
              aria-labelledby="course-complete-heading"
              data-testid="course-complete-card"
              className="rounded-card border border-healthy/40 bg-surface p-5 sm:p-6"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-healthy/15 text-healthy">
                  <Trophy className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 id="course-complete-heading" className="font-display text-2xl font-medium text-ink">
                    {hi ? 'शाबाश! आपने यह कोर्स पूरा कर लिया' : 'Well done — course complete!'}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                    {hi
                      ? `आपने "${plan.goal}" के सभी ${active.length} भाग पूरे किए। आगे क्या सीखना चाहेंगे?`
                      : `You finished all ${active.length} sections of "${plan.goal}". Ready to build on what you learned?`}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  data-testid="course-followup-btn"
                  onClick={handleGenerateNextCourse}
                  className={cn(primary, 'inline-flex items-center gap-2')}
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>{hi ? 'अगला कोर्स बनाएँ' : 'Generate next course'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExploreInLab}
                  className={cn(secondary, 'inline-flex items-center gap-2')}
                >
                  <FlaskConical className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {lastCourseFlow
                      ? hi
                        ? 'आख़िरी आरेख विज़ुअल लैब में खोलें'
                        : 'Open last diagram in Visual Lab'
                      : hi
                        ? 'विज़ुअल लैब खोलें'
                        : 'Explore Visual Lab'}
                  </span>
                </button>
                <Link
                  href={APP_ROUTES.explore}
                  className={cn(secondary, 'inline-flex items-center gap-2')}
                >
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  <span>{hi ? 'और कोर्स देखें' : 'Explore more courses'}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              {suggestedCourses.length > 0 && (
                <div className="mt-5 border-t border-border pt-4">
                  <p className="text-xs font-semibold text-ink-muted">
                    {hi ? 'अन्य विद्यार्थियों ने आगे ये कोर्स चुने' : 'Similar courses learners try next'}
                  </p>
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                    {suggestedCourses.map(course => (
                      <Link
                        key={course.id}
                        href={`/courses/plan?courseId=${encodeURIComponent(course.slug ?? course.id)}`}
                        className="flex flex-col justify-between gap-2 rounded-control border border-border bg-page p-3 text-left transition-colors hover:border-accent"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-ink line-clamp-2 [overflow-wrap:anywhere]">
                            {course.title}
                          </p>
                          <p className="mt-1 text-[11px] text-ink-muted">
                            {course.sectionsTotal} {hi ? 'भाग' : 'sections'} · {course.estimatedMinutes} min
                            {course.enrolledCount && course.enrolledCount > 0
                              ? ` · ${course.enrolledCount >= 10 ? `${Math.floor(course.enrolledCount / 5) * 5}+` : course.enrolledCount} learners`
                              : ''}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
                          {hi ? 'खोलें' : 'Open course'}
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right Sticky AI Companion Rail (Desktop >= 1024px) */}
        {!editing && (
          <aside className="hidden lg:sticky lg:top-[76px] lg:block">
            <div className="overflow-hidden rounded-card border border-border bg-surface">
              {renderMentorBody(!mobileMentorOpen)}
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Floating Thumb-Zone AI Mentor Pill (< 1024px, sits cleanly above 56px mobile bottom nav) */}
      {!editing && activeSection && !mobileMentorOpen && (
        <button
          type="button"
          data-testid="mobile-mentor-pill"
          onClick={() => setMobileMentorOpen(true)}
          className="fixed bottom-[72px] right-4 z-30 inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-accent-hover md:bottom-5 lg:hidden"
        >
          <Bot className="h-4 w-4" aria-hidden="true" />
          <span>{hasFlow ? (hi ? 'फ़्लो मेंटर' : 'Flow Mentor') : hi ? 'AI ट्यूटर' : 'AI Tutor'}</span>
        </button>
      )}

      {/* Mobile Bottom Sheet AI Mentor Drawer (< 1024px) */}
      {mobileMentorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={hi ? 'AI मेंटर' : 'AI Mentor'}
          data-testid="mobile-mentor-sheet"
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/45 lg:hidden"
          onClick={e => {
            if (e.target === e.currentTarget) setMobileMentorOpen(false)
          }}
        >
          <div className="flex max-h-[78dvh] flex-col overflow-hidden rounded-t-[20px] border-t border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="truncate text-xs font-semibold text-ink-muted">
                {activeSection?.title ?? (hi ? 'AI मेंटर' : 'AI Mentor')}
              </span>
              <button
                type="button"
                aria-label={hi ? 'बंद करें' : 'Close AI Mentor'}
                onClick={() => setMobileMentorOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-control text-ink-muted hover:bg-surface-muted hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">{renderMentorBody(mobileMentorOpen)}</div>
          </div>
        </div>
      )}

      {/* Reset Renamed Sections Warning Dialog */}
      <dialog
        ref={warning}
        aria-labelledby="reset-title"
        aria-describedby="reset-description"
        className="m-auto w-[min(28rem,92vw)] rounded-card bg-surface p-5 text-ink backdrop:bg-black/40"
      >
        <h2 id="reset-title" className="text-xl font-semibold">
          {t.resetTitle}
        </h2>
        <p id="reset-description" className="mt-3">
          {t.resetBody}
        </p>
        <ul className="my-4 list-disc pl-5 [overflow-wrap:anywhere]">
          {affected.map(row => (
            <li key={row.id}>
              {plan.outline.find(old => old.id === row.id)?.title} → {row.title}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={secondary} onClick={() => warning.current?.close()}>
            {t.keepEditing}
          </button>
          <button type="button" className={primary} onClick={saveDraft}>
            {t.resetConfirm}
          </button>
        </div>
      </dialog>

      {/* Permanent Publish Confirmation Modal */}
      <dialog
        ref={publishDialog}
        aria-labelledby="publish-confirm-title"
        aria-describedby="publish-confirm-desc"
        data-testid="publish-confirm-dialog"
        className="m-auto w-[min(29rem,92vw)] rounded-card border border-border bg-surface p-6 text-ink backdrop:bg-black/45"
      >
        <h2 id="publish-confirm-title" className="font-display text-2xl font-medium text-ink">
          {hi ? 'क्या इस कोर्स को सभी के लिए प्रकाशित करें?' : 'Publish this course for everyone?'}
        </h2>
        <p id="publish-confirm-desc" className="mt-2.5 text-sm leading-relaxed text-ink-muted">
          {hi
            ? 'एक बार प्रकाशित होने के बाद यह कोर्स सभी विद्यार्थियों के लिए उपलब्ध हो जाएगा। इसके भाग स्थायी और रीड-ओनली हो जाएँगे ताकि अन्य विद्यार्थियों की प्रगति सुरक्षित रहे, और इसे वापस निजी नहीं किया जा सकेगा।'
            : 'Once published, anyone on Jigyasa can discover and take this course. Its sections become permanent and read-only so other learners never lose progress, and it cannot be made private again.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          <button type="button" className={secondary} onClick={() => publishDialog.current?.close()}>
            {hi ? 'रद्द करें' : 'Cancel'}
          </button>
          <button
            type="button"
            data-testid="publish-confirm-submit"
            className={primary}
            onClick={() => {
              publishDialog.current?.close()
              onPublishCourse?.()
            }}
          >
            {hi ? 'स्थायी रूप से प्रकाशित करें' : 'Publish permanently'}
          </button>
        </div>
      </dialog>
    </main>
  )
}
