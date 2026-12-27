'use client'

import { useState } from 'react'
import type {
  ActionResult,
  CanvasIntent,
  LessonMode,
  Locale,
  TraceEvent,
} from '../../learning/contracts/index.ts'
import { applyCanvasIntentWithScoring } from '../../learning/grading.ts'
import { createGraphScene } from '../../learning/simulation.ts'
import { bilingualFailoverLessonFixture } from '../../fixtures/lesson.ts'
import { cn } from '../cn.ts'
import { NetworkCanvas } from './network/NetworkCanvas.tsx'
import { visualSkillRegistry } from './registry.ts'
import { VisualSkillRenderer } from './SkillRenderer.tsx'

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
  const [activeSkillId, setActiveSkillId] = useState<string>('network-failover')
  const [locale, setLocale] = useState<Locale>('en')
  const [mode, setMode] = useState<LessonMode>('draw')
  const [scene, setScene] = useState(() => createGraphScene('draw'))
  const [lastTrace, setLastTrace] = useState<TraceEvent | null>(null)
  const [lastRejection, setLastRejection] = useState<Extract<ActionResult, { ok: false }> | null>(null)

  function switchMode(nextMode: LessonMode) {
    setMode(nextMode)
    setScene(createGraphScene(nextMode, scene.revision + 1))
    setLastTrace(null)
    setLastRejection(null)
  }

  function handleIntent(intent: CanvasIntent) {
    const res = applyCanvasIntentWithScoring(scene, intent, { allowedIntents: MODE_INTENTS[mode] })
    if (!res.ok) {
      setLastRejection(res)
      return
    }
    setScene(res.scene)
    setLastTrace(res.trace)
    setLastRejection(null)
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-ink-muted">
            Jigyasa · Visual Skill Registry
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Interactive Visual Lab
          </h1>
        </div>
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
              aria-selected={activeSkillId === skill.id}
              onClick={() => setActiveSkillId(skill.id)}
              className={cn(
                'min-h-11 rounded-control border px-3.5 py-2 text-sm font-medium',
                activeSkillId === skill.id
                  ? 'border-accent bg-accent text-white'
                  : 'border-border bg-surface text-ink hover:bg-surface-muted',
              )}
            >
              {skill.title[locale]}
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
    </main>
  )
}
