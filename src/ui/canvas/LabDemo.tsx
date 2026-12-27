'use client'

import { useState } from 'react'
import { Bot, Layers, Shapes, Volume2, VolumeX } from 'lucide-react'
import type {
  ActionResult,
  CanvasIntent,
  LessonMode,
  Locale,
  TraceEvent,
} from '../../learning/contracts/index.ts'
import { applyCanvasIntentWithScoring } from '../../learning/grading.ts'
import { createGraphScene } from '../../learning/simulation.ts'
import type { InteractiveFlow } from '../../learning/skills/runtime-schema.ts'
import { bilingualFailoverLessonFixture } from '../../fixtures/lesson.ts'
import { cn } from '../cn.ts'
import { NetworkCanvas } from './network/NetworkCanvas.tsx'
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
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-ink-muted">
            Jigyasa · Visual Skill Registry ({skills.length}{' '}
            {locale === 'hi' ? 'इंटरैक्टिव कौशल' : 'interactive skills'})
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {locale === 'hi' ? 'इंटरैक्टिव विज़ुअल लैब' : 'Interactive Visual Lab'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={soundOn}
            onClick={toggleSound}
            className={cn(
              'inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 py-2 text-sm font-medium',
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

          <div role="group" aria-label="Lesson language" className="flex items-center gap-2">
            {(['en', 'hi'] as const).map(lang => (
              <button
                key={lang}
                type="button"
                aria-pressed={locale === lang}
                onClick={() => setLocale(lang)}
                className={cn(
                  'min-h-11 rounded-control border px-3.5 py-2 text-sm font-medium',
                  locale === lang
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-surface text-ink hover:bg-surface-muted',
                )}
              >
                {lang === 'en' ? 'English' : 'हिन्दी (Hindi)'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Top-level Lab Workspace Switcher */}
      <div
        role="group"
        aria-label="Lab workspace"
        className="flex flex-wrap gap-2 border-b border-border pb-3"
      >
        <button
          type="button"
          data-lab-workspace="skills"
          aria-pressed={workspace === 'skills'}
          onClick={() => setWorkspace('skills')}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 rounded-control border px-4 py-2 text-sm font-semibold',
            workspace === 'skills'
              ? 'border-accent bg-accent text-white'
              : 'border-border bg-surface text-ink hover:bg-surface-muted',
          )}
        >
          <Layers className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? `विज़ुअल कौशल (${skills.length})` : `Visual Skills (${skills.length})`}
        </button>
        <button
          type="button"
          data-lab-workspace="sandbox"
          aria-pressed={workspace === 'sandbox'}
          onClick={() => setWorkspace('sandbox')}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 rounded-control border px-4 py-2 text-sm font-semibold',
            workspace === 'sandbox'
              ? 'border-accent bg-accent text-white'
              : 'border-border bg-surface text-ink hover:bg-surface-muted',
          )}
        >
          <Shapes className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'ओपन सैंडबॉक्स (Eraser शैली)' : 'Open Sandbox (Eraser-style)'}
        </button>
        <button
          type="button"
          data-lab-workspace="agent"
          aria-pressed={workspace === 'agent'}
          onClick={() => setWorkspace('agent')}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 rounded-control border px-4 py-2 text-sm font-semibold',
            workspace === 'agent'
              ? 'border-accent bg-accent text-white'
              : 'border-border bg-surface text-ink hover:bg-surface-muted',
          )}
        >
          <Bot className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'लाइव मिनी एजेंट (Sarvam-105B)' : 'Live Mini Agent (Sarvam-105B)'}
        </button>
      </div>

      {workspace === 'skills' && (
        <>
          {/* Dynamic plug-and-play skill selector */}
          {skills.length > 1 && (
            <div
              role="tablist"
              aria-label="Visual skills"
              className="flex flex-wrap gap-2"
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
                    'inline-flex min-h-11 items-center gap-2 rounded-control border px-3 py-2 text-sm font-medium',
                    activeSkillId === skill.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-surface text-ink hover:bg-surface-muted',
                  )}
                >
                  <span>{skill.title[locale]}</span>
                </button>
              ))}
            </div>
          )}

          {activeSkillId === 'network-failover' ? (
            <div className="space-y-4">
              <div role="group" aria-label="Simulator mode" className="flex flex-wrap gap-2">
                {MODES.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={mode === m.id}
                    onClick={() => switchMode(m.id)}
                    className={cn(
                      'min-h-11 rounded-control border px-3.5 py-2 text-sm font-medium',
                      mode === m.id
                        ? 'border-accent bg-surface-selected text-ink'
                        : 'border-border bg-surface text-ink-muted hover:text-ink',
                    )}
                  >
                    {locale === 'hi' ? m.labelHi : m.labelEn}
                  </button>
                ))}
              </div>

              <NetworkCanvas
                scene={scene}
                mode={mode}
                locale={locale}
                nodeLabels={bilingualFailoverLessonFixture.nodeLabels}
                allowedIntents={MODE_INTENTS[mode]}
                lastTrace={lastTrace}
                lastRejection={lastRejection}
                onIntent={handleIntent}
              />
            </div>
          ) : (
            <VisualSkillRenderer skillId={activeSkillId} locale={locale} />
          )}
        </>
      )}

      {workspace === 'sandbox' && (
        <OpenCanvasSandbox locale={locale} importedFlow={importedFlow} />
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
