'use client'

import { useEffect, useState } from 'react'
import { ArrowRight, Bot, Layers, Shapes, Volume2, VolumeX } from 'lucide-react'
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
import { NetworkCanvas } from './network/NetworkCanvas.tsx'
import { MentorPanel } from '../mentor/MentorPanel.tsx'
import { visualSkillRegistry } from './registry.ts'
import { MiniAgentLab } from './sandbox/MiniAgentLab.tsx'
import { OpenCanvasSandbox } from './sandbox/OpenCanvasSandbox.tsx'
import { VisualSkillRenderer } from './SkillRenderer.tsx'
import { emitLearningToast, LearningFeedbackToast } from './FeedbackToast.tsx'
import { isSoundEnabled, playSoundCue, setSoundEnabled } from './sound.ts'

type LabWorkspace = 'skills' | 'sandbox' | 'agent'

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

export function LabDemo() {
  const skills = visualSkillRegistry.list()
  const [workspace, setWorkspace] = useState<LabWorkspace>('skills')
  const [activeSkillId, setActiveSkillId] = useState<string>('network-failover')
  const [locale, setLocale] = useState<Locale>('en')
  const [soundOn, setSoundOn] = useState(() => isSoundEnabled())
  const [importedFlow, setImportedFlow] = useState<InteractiveFlow | null>(null)
  const [mode, setMode] = useState<LessonMode>('draw')
  const [scene, setScene] = useState(() => createGraphScene('draw'))
  const [lastTrace, setLastTrace] = useState<TraceEvent | null>(null)
  const [lastRejection, setLastRejection] = useState<Extract<ActionResult, { ok: false }> | null>(null)
  const [highlightedNode, setHighlightedNode] = useState<NodeId | null>(null)
  const [devSignedIn, setDevSignedIn] = useState(
    () =>
      process.env.NODE_ENV !== 'production' &&
      (process.env.NEXT_PUBLIC_DEV_LIVE === '1' || process.env.NEXT_PUBLIC_DEV_MENTOR === '1'),
  )

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search)
      const tab = params.get('tab')
      if (tab === 'sandbox') setWorkspace('sandbox')
      else if (tab === 'agent') setWorkspace('agent')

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
  }, [])

  const labSession: AuthSession = devSignedIn
    ? {
        status: 'authenticated',
        userId: 'local-dev-mentor',
        displayName: 'Local Dev Learner',
        provider: 'google',
      }
    : { status: 'guest' }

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
      {/* Compact Header + Workspace Switcher + Utility Controls */}
      <div className="flex flex-col gap-2.5 border-b border-border pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-start lg:gap-5">
          <h1 className="font-display text-2xl font-semibold tracking-[-0.025em] text-ink sm:text-[1.75rem]">
            {locale === 'hi' ? 'इंटरैक्टिव विज़ुअल लैब' : 'Interactive Visual Lab'}
          </h1>

          {/* Top-level Lab Workspace Switcher */}
          <div
            role="group"
            aria-label="Lab workspace"
            className="inline-flex flex-wrap items-center gap-1 rounded-control border border-border bg-surface-muted p-1"
          >
            <button
              type="button"
              data-lab-workspace="skills"
              aria-pressed={workspace === 'skills'}
              onClick={() => setWorkspace('skills')}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                workspace === 'skills'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
              {locale === 'hi' ? `विज़ुअल कौशल (${skills.length})` : `Visual Skills (${skills.length})`}
            </button>
            <button
              type="button"
              data-lab-workspace="sandbox"
              aria-pressed={workspace === 'sandbox'}
              onClick={() => setWorkspace('sandbox')}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                workspace === 'sandbox'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              <Shapes className="h-4 w-4 shrink-0" aria-hidden="true" />
              {locale === 'hi' ? 'ओपन सैंडबॉक्स' : 'Open Sandbox'}
            </button>
            <button
              type="button"
              data-lab-workspace="agent"
              aria-pressed={workspace === 'agent'}
              onClick={() => setWorkspace('agent')}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                workspace === 'agent'
                  ? 'bg-accent text-white'
                  : 'text-ink-muted hover:bg-surface hover:text-ink',
              )}
            >
              <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />
              {locale === 'hi' ? 'लाइव मिनी एजेंट' : 'Live Mini Agent'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={soundOn}
            onClick={toggleSound}
            className={cn(
              'inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 py-1.5 text-xs font-medium sm:text-sm',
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
            {soundOn ? (locale === 'hi' ? 'ध्वनि: चालू' : 'Sound: On') : locale === 'hi' ? 'ध्वनि: बंद' : 'Sound: Off'}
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
                  'min-h-11 rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm',
                  locale === lang
                    ? 'bg-accent text-white'
                    : 'text-ink-muted hover:bg-surface-muted hover:text-ink',
                )}
              >
                {lang === 'en' ? 'English' : 'हिन्दी (Hindi)'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {workspace === 'skills' && (
        <>
          {/* Single-row horizontally scrollable plug-and-play skill strip */}
          {skills.length > 1 && (
            <div className="relative">
              <div
                role="tablist"
                aria-label="Visual skills"
                className="flex flex-nowrap items-center gap-2 overflow-x-auto pr-10 pb-1 [scrollbar-color:var(--border-subtle)_transparent] [scrollbar-width:thin]"
              >
                {skills.map(skill => (
                  <button
                    key={skill.id}
                    type="button"
                    role="tab"
                    data-skill-tab={skill.id}
                    aria-selected={activeSkillId === skill.id}
                    onClick={() => {
                      setActiveSkillId(skill.id)
                      playSoundCue('tick')
                    }}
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
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-page to-transparent"
              />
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
                {process.env.NODE_ENV !== 'production' && (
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
                    setWorkspace('sandbox')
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
                      title: locale === 'hi' ? 'वॉइस कैप्शन तैयार' : 'Caption queued for voice (#11)',
                      detail: payload.text,
                    })
                  }}
                  onRequireAuth={reason => {
                    emitLearningToast({
                      tone: 'hint',
                      title: locale === 'hi' ? 'साइन इन आवश्यक (#10)' : 'Sign-In-at-Intent (#10)',
                      detail: reason,
                    })
                  }}
                />
              </div>
            </div>
          ) : (
            <VisualSkillRenderer skillId={activeSkillId} locale={locale} />
          )}
        </>
      )}

      {workspace === 'sandbox' && (
        <div className="space-y-3">
          {process.env.NODE_ENV !== 'production' && (
            <div className="flex justify-end">
              <button
                type="button"
                data-testid="sandbox-dev-session-toggle"
                aria-pressed={devSignedIn}
                onClick={() => setDevSignedIn(v => !v)}
                className={cn(
                  'min-h-11 rounded-control border px-3 py-1.5 text-xs font-medium transition-colors',
                  devSignedIn
                    ? 'border-mentor bg-surface-selected text-ink'
                    : 'border-border bg-surface text-ink-muted hover:text-ink',
                )}
                title="Local dev toggle to preview signed-in live flow mentor when JIGYASA_DEV_MENTOR=1"
              >
                {devSignedIn ? 'Flow Mentor preview: Signed-In (Dev)' : 'Flow Mentor preview: Guest'}
              </button>
            </div>
          )}
          <OpenCanvasSandbox
            locale={locale}
            importedFlow={importedFlow}
            session={labSession}
            onRequireAuth={reason => {
              emitLearningToast({
                tone: 'hint',
                title: locale === 'hi' ? 'साइन इन आवश्यक (#10)' : 'Sign-In-at-Intent (#10)',
                detail: reason,
              })
            }}
          />
        </div>
      )}

      {workspace === 'agent' && (
        <MiniAgentLab
          locale={locale}
          onOpenInSandbox={flow => {
            setImportedFlow(flow)
            setWorkspace('sandbox')
            playSoundCue('connect')
          }}
        />
      )}

      <LearningFeedbackToast />
    </main>
  )
}
