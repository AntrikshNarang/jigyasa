'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, BookOpen, Bot, Layers, Shapes, Volume2, VolumeX } from 'lucide-react'
import type {
  ActionResult,
  AuthSession,
  CanvasIntent,
  LessonMode,
  Locale,
  NodeId,
  TraceEvent,
} from '../../learning/contracts/index.ts'
import { applyCanvasIntentWithScoring } from '../../learning/grading.ts'
import { createGraphScene } from '../../learning/simulation.ts'
import type { InteractiveFlow } from '../../learning/skills/runtime-schema.ts'
import { bilingualFailoverLessonFixture } from '../../fixtures/lesson.ts'
import { cn } from '../cn.ts'
import { writeGoal } from '../planner/storage.ts'
import { NetworkCanvas } from './network/NetworkCanvas.tsx'
import { SignInGate } from '../auth/SignInGate.tsx'
import { MentorPanel } from '../mentor/MentorPanel.tsx'
import { LiveAllowanceStrip } from '../usage/LiveAllowanceStrip.tsx'
import { visualSkillRegistry } from './registry.ts'
import { MiniAgentLab } from './sandbox/MiniAgentLab.tsx'
import { OpenCanvasSandbox } from './sandbox/OpenCanvasSandbox.tsx'
import { VisualSkillRenderer } from './SkillRenderer.tsx'
import type { SkillSubject } from './types.ts'
import { emitLearningToast } from './FeedbackToast.tsx'
import { isSoundEnabled, playSoundCue, setSoundEnabled } from './sound.ts'

type LabWorkspace = 'skills' | 'sandbox' | 'agent'
type SubjectFilter = 'all' | 'system-design' | 'maths' | 'physics' | 'chemistry' | 'biology' | 'finance'

const SUBJECT_FILTERS: readonly { id: SubjectFilter; en: string; hi: string; matches: readonly SkillSubject[] }[] = [
  { id: 'all', en: 'All', hi: 'सभी', matches: [] },
  { id: 'system-design', en: 'System Design', hi: 'सिस्टम डिज़ाइन', matches: ['system-design'] },
  { id: 'maths', en: 'Maths', hi: 'गणित', matches: ['maths', 'geometry'] },
  { id: 'physics', en: 'Physics', hi: 'भौतिकी', matches: ['physics'] },
  { id: 'chemistry', en: 'Chemistry', hi: 'रसायन', matches: ['chemistry'] },
  { id: 'biology', en: 'Biology', hi: 'जीव विज्ञान', matches: ['biology'] },
  { id: 'finance', en: 'Finance', hi: 'वित्त', matches: ['finance', 'taxation'] },
]

const MODES: readonly { id: LessonMode; labelEn: string; labelHi: string }[] = [
  { id: 'learn', labelEn: 'Learn', labelHi: 'सीखें (Learn)' },
  { id: 'draw', labelEn: 'Draw (Add B)', labelHi: 'बनाएँ (Draw)' },
  { id: 'test', labelEn: 'Test (Repair)', labelHi: 'जाँच (Test)' },
]

const MODE_INTENTS: Record<LessonMode, readonly CanvasIntent['type'][]> = {
  learn: ['sendRequest', 'setAvailability', 'checkHealth', 'reset'],
  draw: ['addNode', 'connectEdge', 'removeEdge', 'reverseEdge', 'sendRequest', 'checkHealth', 'reset'],
  test: ['connectEdge', 'removeEdge', 'reverseEdge', 'checkHealth', 'sendRequest', 'reset'],
}

export function LabDemo({
  initialSession = { status: 'guest' },
  signInAvailable = false,
}: {
  initialSession?: AuthSession
  signInAvailable?: boolean
} = {}) {
  const router = useRouter()
  const skills = useMemo(() => visualSkillRegistry.list(), [])
  const [workspace, setWorkspace] = useState<LabWorkspace>('skills')
  const [subjectFilter, setSubjectFilter] = useState<SubjectFilter>('all')
  const [activeSkillId, setActiveSkillId] = useState<string>('network-failover')
  const [locale, setLocale] = useState<Locale>('en')
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled())
  const [importedFlow, setImportedFlow] = useState<InteractiveFlow | null>(null)
  const [mode, setMode] = useState<LessonMode>('draw')
  const [scene, setScene] = useState(() => createGraphScene('draw'))
  const [lastTrace, setLastTrace] = useState<TraceEvent | null>(null)
  const [lastRejection, setLastRejection] = useState<Extract<ActionResult, { ok: false }> | null>(null)
  const [highlightedNode, setHighlightedNode] = useState<NodeId | null>(null)
  const [signInGate, setSignInGate] = useState<{ open: boolean; reason: string; returnTo: string; draft?: string }>({
    open: false,
    reason: '',
    returnTo: '/lab',
  })
  const hasRealSession = initialSession.status === 'authenticated'
  const [devSignedIn, setDevSignedIn] = useState(
    () =>
      !hasRealSession &&
      process.env.NODE_ENV !== 'production' &&
      (process.env.NEXT_PUBLIC_DEV_LIVE === '1' || process.env.NEXT_PUBLIC_DEV_MENTOR === '1'),
  )

  function syncLabUrl(nextWorkspace: LabWorkspace, nextSkillId: string) {
    try {
      const url = new URL(window.location.href)
      if (nextWorkspace === 'skills' && nextSkillId === 'network-failover') {
        url.searchParams.delete('tab')
        url.searchParams.delete('skill')
      } else {
        url.searchParams.set('tab', nextWorkspace)
        if (nextWorkspace === 'skills') {
          url.searchParams.set('skill', nextSkillId)
        } else {
          url.searchParams.delete('skill')
        }
      }
      const nextUrl = url.pathname + url.search
      if (nextUrl !== window.location.pathname + window.location.search) {
        window.history.replaceState(null, '', nextUrl)
      }
    } catch {
      // Ignore history restrictions
    }
  }

  function selectWorkspace(nextWorkspace: LabWorkspace) {
    setWorkspace(nextWorkspace)
    syncLabUrl(nextWorkspace, activeSkillId)
  }

  function selectSkill(skillId: string) {
    setActiveSkillId(skillId)
    syncLabUrl('skills', skillId)
    playSoundCue('tick')
  }

  const visibleSkills = useMemo(() => {
    if (subjectFilter === 'all') return skills
    const def = SUBJECT_FILTERS.find(f => f.id === subjectFilter)
    if (!def || def.matches.length === 0) return skills
    return skills.filter(s => def.matches.includes(s.subject))
  }, [skills, subjectFilter])

  const activeSkill = useMemo(
    () => skills.find(s => s.id === activeSkillId) ?? skills[0],
    [skills, activeSkillId],
  )

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search)
      const tab = params.get('tab')
      const skillParam = params.get('skill')
      if (skillParam && skills.some(s => s.id === skillParam)) {
        setActiveSkillId(skillParam)
      }
      if (tab === 'sandbox') setWorkspace('sandbox')
      else if (tab === 'agent') setWorkspace('agent')
      else if (tab === 'skills') setWorkspace('skills')

      const rawHandoff = sessionStorage.getItem('jigyasa.sandbox.handoff.v1')
      if (rawHandoff) {
        sessionStorage.removeItem('jigyasa.sandbox.handoff.v1')
        const parsed = JSON.parse(rawHandoff) as { flow?: InteractiveFlow }
        if (parsed?.flow && Array.isArray(parsed.flow.nodes) && parsed.flow.nodes.length >= 2) {
          setImportedFlow(parsed.flow)
          setWorkspace('sandbox')
        }
      }
    } catch {
      // Ignore storage or URL parse issues cleanly
    }
  }, [skills])

  const labSession: AuthSession = hasRealSession
    ? initialSession
    : devSignedIn
      ? {
          status: 'authenticated',
          userId: 'local-dev-mentor',
          displayName: 'Local Dev Learner',
          provider: 'google',
        }
      : initialSession

  function toggleSound() {
    const next = !soundOn
    setSoundEnabled(next)
    setSoundOn(next)
    if (next) playSoundCue('correct')
  }

  function switchMode(nextMode: LessonMode) {
    setMode(nextMode)
    setScene(createGraphScene(nextMode, scene.revision + 1))
    setLastTrace(null)
    setLastRejection(null)
    setHighlightedNode(null)
    playSoundCue('tick')
  }

  function handleIntent(intent: CanvasIntent) {
    const res = applyCanvasIntentWithScoring(scene, intent, { allowedIntents: MODE_INTENTS[mode] })
    if (!res.ok) {
      setLastRejection(res)
      playSoundCue('error')
      emitLearningToast({
        tone: 'hint',
        title: locale === 'hi' ? 'कनेक्शन दिशा जाँचें' : 'Check connection direction',
        detail: locale === 'hi' ? 'ट्रैफ़िक Client → Load balancer → Server की दिशा में जाता है।' : 'Traffic flows Client → Load balancer → Server.',
      })
      return
    }
    setScene(res.scene)
    setLastTrace(res.trace)
    setLastRejection(null)
    if (intent.type === 'reset') playSoundCue('reset')
    else if (res.repairScore?.passed) {
      playSoundCue('correct')
      emitLearningToast({
        tone: 'success',
        title: locale === 'hi' ? 'शानदार! 3/3 बैकअप जाँच पास ✓' : 'Great work! 3/3 failover checks passed ✓',
        detail: locale === 'hi' ? 'अब कोई भी एक सर्वर बंद होने पर ट्रैफ़िक सुरक्षित रहेगा।' : 'Your architecture now survives either Server A or Server B going offline.',
      })
    } else playSoundCue('connect')
  }

  return (
    <main className="mx-auto max-w-7xl space-y-3 px-4 py-3.5 sm:px-6 lg:px-8">
      {/* Compact Header + 2-Mode Studio Switcher + Utility Controls */}
      <div className="flex flex-col gap-2.5 border-b border-border pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-start lg:gap-5">
          <h1 className="font-display text-xl font-semibold tracking-[-0.025em] text-ink sm:text-[1.75rem]">
            {locale === 'hi' ? 'विज़ुअल लैब' : 'Visual Lab'}
          </h1>

          {/* Clean 2-Mode Switcher: Simulations | Canvas Studio */}
          <div
            role="group"
            aria-label="Lab workspace"
            className="inline-flex items-center gap-1 rounded-control border border-border bg-surface-muted p-1"
          >
            <button
              type="button"
              data-lab-workspace="skills"
              aria-pressed={workspace === 'skills'}
              onClick={() => selectWorkspace('skills')}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                workspace === 'skills'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
              {locale === 'hi' ? `सिम्युलेशन (${skills.length})` : `Simulations (${skills.length})`}
            </button>
            <button
              type="button"
              data-lab-workspace="sandbox"
              aria-pressed={workspace === 'sandbox' || workspace === 'agent'}
              onClick={() => selectWorkspace('sandbox')}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                workspace === 'sandbox' || workspace === 'agent'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              <Shapes className="h-4 w-4 shrink-0" aria-hidden="true" />
              {locale === 'hi' ? 'कैनवास स्टूडियो' : 'Canvas Studio'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            aria-pressed={soundOn}
            aria-label={soundOn ? (locale === 'hi' ? 'ध्वनि बंद करें' : 'Mute sound') : locale === 'hi' ? 'ध्वनि चालू करें' : 'Enable sound'}
            onClick={toggleSound}
            className={cn(
              'inline-flex min-h-11 items-center gap-1.5 rounded-control border px-2.5 py-1.5 text-xs font-medium sm:px-3 sm:text-sm',
              soundOn
                ? 'border-accent bg-surface-selected text-ink'
                : 'border-border bg-surface text-ink-muted hover:text-ink',
            )}
          >
            {soundOn ? (
              <Volume2 className="h-4 w-4 text-accent" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {soundOn ? (locale === 'hi' ? 'ध्वनि: चालू' : 'Sound: On') : locale === 'hi' ? 'ध्वनि: बंद' : 'Sound: Off'}
            </span>
          </button>

          <div
            role="group"
            aria-label="Lesson language"
            className="inline-flex items-center gap-1 rounded-control border border-border bg-surface p-1"
          >
            {(['en', 'hi'] as const).map(lang => (
              <button
                key={lang}
                type="button"
                aria-pressed={locale === lang}
                onClick={() => setLocale(lang)}
                className={cn(
                  'min-h-11 rounded-[8px] px-2.5 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm',
                  locale === lang
                    ? 'bg-accent text-white'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )}
              >
                {lang === 'en' ? 'English' : 'हिन्दी'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <LiveAllowanceStrip session={initialSession} locale={locale} />

      {workspace === 'skills' && (
        <>
          {/* Compact Subject Filter (single select on mobile, pill strip on md+) + Build Course Bridge */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-ink-muted md:hidden">
              <span className="sr-only">{locale === 'hi' ? 'विषय चुनें' : 'Filter by subject'}</span>
              <select
                value={subjectFilter}
                aria-label={locale === 'hi' ? 'विषय फ़िल्टर' : 'Filter by subject'}
                onChange={e => {
                  const next = e.target.value as SubjectFilter
                  setSubjectFilter(next)
                  const match = SUBJECT_FILTERS.find(f => f.id === next)
                  if (match && next !== 'all') {
                    const nextList = skills.filter(s => match.matches.includes(s.subject))
                    if (nextList.length > 0 && !nextList.some(s => s.id === activeSkillId)) {
                      selectSkill(nextList[0].id)
                    }
                  }
                }}
                className="min-h-11 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink"
              >
                {SUBJECT_FILTERS.map(filter => (
                  <option key={filter.id} value={filter.id}>
                    {locale === 'hi' ? filter.hi : filter.en}
                  </option>
                ))}
              </select>
            </label>

            <div
              role="group"
              aria-label={locale === 'hi' ? 'विषय फ़िल्टर' : 'Filter by subject'}
              className="hidden flex-wrap items-center gap-1.5 md:flex"
            >
              {SUBJECT_FILTERS.map(filter => (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={subjectFilter === filter.id}
                  onClick={() => {
                    setSubjectFilter(filter.id)
                    if (filter.id !== 'all') {
                      const nextList = skills.filter(s => filter.matches.includes(s.subject))
                      if (nextList.length > 0 && !nextList.some(s => s.id === activeSkillId)) {
                        selectSkill(nextList[0].id)
                      }
                    }
                  }}
                  className={cn(
                    'min-h-9 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    subjectFilter === filter.id
                      ? 'border-accent bg-surface-selected font-semibold text-ink'
                      : 'border-border bg-surface text-ink-muted hover:text-ink',
                  )}
                >
                  {locale === 'hi' ? filter.hi : filter.en}
                </button>
              ))}
            </div>

            {activeSkill && (
              <button
                type="button"
                data-testid="lab-build-course-btn"
                onClick={() => {
                  writeGoal({
                    goal: activeSkill.title[locale],
                    experience: '',
                    minutes: 20,
                    locale,
                    courseLanguage: locale,
                  })
                  router.push('/courses/plan?intent=goal')
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent hover:bg-surface-muted"
              >
                <BookOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>{locale === 'hi' ? 'कोर्स बनाएँ' : 'Build course'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Single-row horizontally scrollable plug-and-play skill strip */}
          {visibleSkills.length > 0 && (
            <div className="relative">
              <div
                role="tablist"
                aria-label="Visual skills"
                className="flex flex-nowrap items-center gap-2 overflow-x-auto pr-10 pb-1 [scrollbar-color:var(--border-subtle)_transparent] [scrollbar-width:thin]"
              >
                {visibleSkills.map(skill => (
                  <button
                    key={skill.id}
                    type="button"
                    role="tab"
                    data-skill-tab={skill.id}
                    aria-selected={activeSkillId === skill.id}
                    onClick={() => selectSkill(skill.id)}
                    className={cn(
                      'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-control border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm',
                      activeSkillId === skill.id
                        ? 'border-accent bg-accent text-white'
                        : 'border-border bg-surface text-ink hover:bg-surface-muted',
                    )}
                  >
                    <span>{skill.title[locale]}</span>
                  </button>
                ))}
              </div>
              {visibleSkills.length > 2 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-page to-transparent"
                />
              )}
            </div>
          )}

          {activeSkillId === 'network-failover' ? (
            <div className="space-y-3">
              <div role="group" aria-label="Simulator mode" className="flex flex-wrap items-center gap-2">
                {MODES.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={mode === m.id}
                    onClick={() => switchMode(m.id)}
                    className={cn(
                      'min-h-11 rounded-control border px-3.5 py-1.5 text-sm font-medium transition-colors',
                      mode === m.id
                        ? 'border-accent bg-surface-selected text-ink'
                        : 'border-border bg-surface text-ink-muted hover:text-ink',
                    )}
                  >
                    {locale === 'hi' ? m.labelHi : m.labelEn}
                  </button>
                ))}
                {process.env.NODE_ENV !== 'production' && !hasRealSession && (
                  <button
                    type="button"
                    data-testid="lab-dev-session-toggle"
                    aria-pressed={devSignedIn}
                    onClick={() => setDevSignedIn(v => !v)}
                    className={cn(
                      'min-h-11 rounded-control border px-3 py-1.5 text-xs font-medium transition-colors',
                      devSignedIn
                        ? 'border-mentor bg-surface-selected text-ink'
                        : 'border-border bg-surface text-ink-muted hover:text-ink',
                    )}
                    title="Local dev toggle to preview signed-in live mentor when JIGYASA_DEV_MENTOR=1"
                  >
                    {devSignedIn ? 'Mentor preview: Signed-In (Dev)' : 'Mentor preview: Guest'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setImportedFlow(null)
                    selectWorkspace('sandbox')
                    playSoundCue('tick')
                  }}
                  className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent hover:bg-surface-muted"
                >
                  {locale === 'hi'
                    ? 'Server C / कस्टम नोड्स के लिए सैंडबॉक्स खोलें'
                    : 'Add Server C / custom nodes in Sandbox'}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_410px]">
                <NetworkCanvas
                  scene={scene}
                  mode={mode}
                  locale={locale}
                  nodeLabels={bilingualFailoverLessonFixture.nodeLabels}
                  allowedIntents={MODE_INTENTS[mode]}
                  lastTrace={lastTrace}
                  lastRejection={lastRejection}
                  highlightedNode={highlightedNode}
                  onIntent={handleIntent}
                />

                <MentorPanel
                  lessonId="lb-health"
                  lessonRevision={1}
                  stepId={`lab-${mode}`}
                  mode={mode}
                  locale={locale}
                  scene={scene}
                  predictionPending={false}
                  session={labSession}
                  guidedPrompt={{
                    en: 'What if Server A fails?',
                    hi: 'अगर Server A बंद हो जाए?',
                  }}
                  onHighlightNode={setHighlightedNode}
                  onApplyProposal={proposal => {
                    if (proposal.type === 'setAvailability') {
                      handleIntent({
                        type: 'setAvailability',
                        sceneRevision: proposal.sceneRevision,
                        target: proposal.target,
                        online: proposal.online,
                      })
                    } else {
                      handleIntent({
                        type: 'checkHealth',
                        sceneRevision: proposal.sceneRevision,
                      })
                    }
                  }}
                  onSpeakCaption={payload => {
                    emitLearningToast({
                      tone: 'hint',
                      title: locale === 'hi' ? 'वॉइस कैप्शन तैयार' : 'Audio caption ready',
                      detail: payload.text,
                    })
                  }}
                  onRequireAuth={reason => {
                    if (signInAvailable) {
                      let savedDraft: string | undefined
                      try {
                        savedDraft = sessionStorage.getItem('jigyasa.mentor.draft.lb-health') ?? undefined
                      } catch {
                        savedDraft = undefined
                      }
                      setSignInGate({ open: true, reason, returnTo: '/lab', draft: savedDraft })
                    } else {
                      emitLearningToast({
                        tone: 'hint',
                        title: locale === 'hi' ? 'साइन इन आवश्यक' : 'Sign in required',
                        detail: reason,
                      })
                    }
                  }}
                />
              </div>
            </div>
          ) : (
            <VisualSkillRenderer skillId={activeSkillId} locale={locale} />
          )}
        </>
      )}

      {(workspace === 'sandbox' || workspace === 'agent') && (
        <div className="space-y-3">
          {/* Unified Canvas Studio sub-bar: Diagram Canvas | Prompt-to-Visual AI Generator */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface px-3 py-2">
            <div role="group" aria-label="Canvas Studio tool" className="inline-flex items-center gap-1">
              <button
                type="button"
                aria-pressed={workspace === 'sandbox'}
                onClick={() => selectWorkspace('sandbox')}
                className={cn(
                  'inline-flex min-h-10 items-center gap-1.5 rounded-control px-3 text-xs font-semibold transition-colors',
                  workspace === 'sandbox'
                    ? 'bg-surface-selected text-ink ring-1 ring-accent/40'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )}
              >
                <Shapes className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'hi' ? 'डायग्राम कैनवास + फ़्लो मेंटर' : 'Diagram Canvas + Flow Mentor'}
              </button>
              <button
                type="button"
                data-lab-workspace="agent"
                aria-pressed={workspace === 'agent'}
                onClick={() => selectWorkspace('agent')}
                className={cn(
                  'inline-flex min-h-10 items-center gap-1.5 rounded-control px-3 text-xs font-semibold transition-colors',
                  workspace === 'agent'
                    ? 'bg-surface-selected text-ink ring-1 ring-accent/40'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )}
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                {locale === 'hi' ? 'प्रॉम्प्ट से विज़ुअल बनाएँ (AI)' : 'Prompt-to-Visual AI'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {process.env.NODE_ENV !== 'production' && !hasRealSession && workspace === 'sandbox' && (
                <button
                  type="button"
                  data-testid="sandbox-dev-session-toggle"
                  aria-pressed={devSignedIn}
                  onClick={() => setDevSignedIn(v => !v)}
                  className={cn(
                    'min-h-10 rounded-control border px-3 py-1 text-xs font-medium transition-colors',
                    devSignedIn
                      ? 'border-mentor bg-surface-selected text-ink'
                      : 'border-border bg-page text-ink-muted hover:text-ink',
                  )}
                  title="Local dev toggle to preview signed-in live flow mentor when JIGYASA_DEV_MENTOR=1"
                >
                  {devSignedIn ? 'Flow Mentor preview: Signed-In (Dev)' : 'Flow Mentor preview: Guest'}
                </button>
              )}
              <button
                type="button"
                onClick={() => router.push('/courses/plan?intent=goal')}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-control border border-border bg-page px-3 text-xs font-semibold text-ink hover:border-accent hover:bg-surface-muted"
              >
                <BookOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <span>{locale === 'hi' ? 'पूरा कोर्स बनाएँ' : 'Turn into full course'}</span>
              </button>
            </div>
          </div>

          {workspace === 'sandbox' ? (
            <OpenCanvasSandbox
              locale={locale}
              importedFlow={importedFlow}
              session={labSession}
              onRequireAuth={reason => {
                if (signInAvailable) {
                  setSignInGate({ open: true, reason, returnTo: '/lab?tab=sandbox' })
                } else {
                  emitLearningToast({
                    tone: 'hint',
                    title: locale === 'hi' ? 'साइन इन आवश्यक' : 'Sign in required',
                    detail: reason,
                  })
                }
              }}
            />
          ) : (
            <MiniAgentLab
              locale={locale}
              onOpenInSandbox={flow => {
                setImportedFlow(flow)
                selectWorkspace('sandbox')
                playSoundCue('connect')
              }}
            />
          )}
        </div>
      )}

      <SignInGate
        open={signInGate.open}
        reason={signInGate.reason}
        returnTo={signInGate.returnTo}
        unsentDraftPreview={signInGate.draft}
        onCancel={() => setSignInGate(prev => ({ ...prev, open: false }))}
        onContinueFree={() => setSignInGate(prev => ({ ...prev, open: false }))}
      />
    </main>
  )
}
