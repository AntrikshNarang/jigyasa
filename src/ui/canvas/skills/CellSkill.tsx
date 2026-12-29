'use client'

import { useState } from 'react'
import { CheckCircle2, HelpCircle, Microscope } from 'lucide-react'
import {
  CELL_ORGANELLES,
  CellInputSchema,
  type CellInput,
  type OrganelleId,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { emitLearningToast } from '../FeedbackToast.tsx'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

function CellSkillView({ initialInput, locale, onComplete }: VisualSkillProps<CellInput>) {
  const [selected, setSelected] = useState<OrganelleId | null>(initialInput?.selectedOrganelle ?? null)
  const [quizMode, setQuizMode] = useState(false)
  const [quizIndex, setQuizIndex] = useState(0)
  const [quizAnswer, setQuizAnswer] = useState<OrganelleId | null>(null)

  const current = selected ? CELL_ORGANELLES.find(o => o.id === selected) ?? null : null
  const quizTarget = CELL_ORGANELLES[quizIndex % CELL_ORGANELLES.length]
  const quizCorrect = quizAnswer === quizTarget.id

  function pickOrganelle(id: OrganelleId) {
    setSelected(id)
    if (quizMode) {
      setQuizAnswer(id)
      if (id === quizTarget.id) {
        playSoundCue('correct')
        emitLearningToast({
          tone: 'success',
          title: locale === 'hi' ? 'सही पहचाना! ✓' : 'Spot on! ✓',
          detail: `${quizTarget.name[locale]}: ${quizTarget.role[locale]}`,
        })
        onComplete?.({ passed: true, summary: `Identified ${quizTarget.name.en}` })
      } else {
        const clicked = CELL_ORGANELLES.find(o => o.id === id)
        playSoundCue('error')
        emitLearningToast({
          tone: 'hint',
          title: locale === 'hi' ? `यह ${clicked?.name.hi ?? ''} है` : `That’s the ${clicked?.name.en ?? ''}`,
          detail: clicked?.role[locale],
        })
      }
    } else {
      playSoundCue('tick')
    }
  }

  return (
    <section
      data-testid="skill-cell"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi' ? 'जीव विज्ञान · पशु कोशिका' : 'Biology · Animal cell (schematic)'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'कोशिकांगों पर क्लिक करके कार्य जानें या क्विज़ खेलें'
              : 'Click organelles to inspect structure & function, or test yourself'}
          </h2>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-pressed={!quizMode}
            onClick={() => {
              setQuizMode(false)
              setQuizAnswer(null)
            }}
            className={cn(
              'min-h-11 rounded-control px-3 py-1.5 text-sm font-medium',
              !quizMode ? 'bg-signal text-ink' : 'bg-node text-on-canvas',
            )}
          >
            {locale === 'hi' ? 'देखें (Explore)' : 'Explore'}
          </button>
          <button
            type="button"
            aria-pressed={quizMode}
            onClick={() => {
              setQuizMode(true)
              setSelected(null)
              setQuizAnswer(null)
            }}
            className={cn(
              'min-h-11 rounded-control px-3 py-1.5 text-sm font-medium',
              quizMode ? 'bg-signal text-ink' : 'bg-node text-on-canvas',
            )}
          >
            {locale === 'hi' ? 'क्विज़ (Find it)' : 'Quiz'}
          </button>
        </div>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        {/* Interactive clickable schematic cell */}
        <div className="rounded-control bg-canvas p-4">
          <svg
            viewBox="0 0 380 236"
            className="w-full"
            role="img"
            aria-label="Schematic animal cell diagram (not to scale)"
          >
            {/* Outer cell membrane */}
            <ellipse
              cx="190"
              cy="118"
              rx="145"
              ry="98"
              fill="#2e3b38"
              stroke={selected === 'membrane' ? 'var(--signal)' : 'var(--status-healthy)'}
              strokeWidth={selected === 'membrane' ? 7 : 4}
              className="cursor-pointer"
              onClick={() => pickOrganelle('membrane')}
            />
            {/* Nucleus */}
            <g className="cursor-pointer" onClick={() => pickOrganelle('nucleus')}>
              <circle
                cx="155"
                cy="118"
                r="48"
                fill={selected === 'nucleus' ? '#7047eb' : '#575bb7'}
                stroke={selected === 'nucleus' ? 'var(--signal)' : '#d6cdef'}
                strokeWidth={selected === 'nucleus' ? 4 : 2}
              />
              <circle cx="155" cy="118" r="38" fill="#d6cdef" opacity="0.25" />
              <circle cx="164" cy="113" r="15" fill="#9c88ff" />
            </g>
            {/* Mitochondrion */}
            <g
              transform="translate(256 92) scale(0.72)"
              className="cursor-pointer"
              onClick={() => pickOrganelle('mitochondrion')}
            >
              <rect
                x="-58"
                y="-28"
                width="116"
                height="56"
                rx="28"
                fill="#ffdfc6"
                stroke={selected === 'mitochondrion' ? 'var(--signal)' : '#d9643c'}
                strokeWidth={selected === 'mitochondrion' ? 6 : 4}
              />
              <path
                d="M-46 0 Q-36 -30 -24 0 T-2 0 T20 0 T42 0"
                fill="none"
                stroke="#d9643c"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </g>
            {/* Ribosome cluster */}
            <g
              transform="translate(245 162) scale(0.42)"
              className="cursor-pointer"
              onClick={() => pickOrganelle('ribosome')}
            >
              <path
                d="M-36 0 C-41 -45 28 -48 36 0 Z"
                fill={selected === 'ribosome' ? 'var(--signal)' : '#7fd6ae'}
              />
              <rect
                x="-32"
                y="6"
                width="64"
                height="22"
                rx="11"
                fill={selected === 'ribosome' ? 'var(--signal)' : '#7fd6ae'}
              />
            </g>
            <text x="190" y="230" textAnchor="middle" fill="var(--fg-on-canvas-muted)" fontSize="11">
              {locale === 'hi' ? 'प्रतीकात्मक आरेख · वास्तविक अनुपात नहीं' : 'Schematic diagram · not to scale'}
            </text>
          </svg>
        </div>

        {/* Accessible selector pills + explanation / quiz card */}
        <div className="space-y-4">
          {quizMode && (
            <div className="rounded-control border border-border bg-surface-selected p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {locale === 'hi' ? 'कार्य से पहचानें' : 'Find by function'}
              </p>
              <p className="mt-1 font-medium text-ink">{quizTarget.quizPrompt[locale]}</p>
              {quizAnswer && (
                <div role="status" className="mt-3 flex items-center justify-between gap-2 text-sm">
                  <span className={cn('inline-flex items-center gap-1.5 font-semibold', quizCorrect ? 'text-healthy' : 'text-offline')}>
                    {quizCorrect ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    )}
                    {quizCorrect
                      ? locale === 'hi'
                        ? 'सही पहचाना!'
                        : 'Spot on!'
                      : locale === 'hi'
                        ? 'एक और अंग आज़माएँ।'
                        : 'Try another organelle.'}
                  </span>
                  {quizCorrect && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuizIndex(i => i + 1)
                        setSelected(null)
                        setQuizAnswer(null)
                      }}
                      className="min-h-11 rounded-control bg-accent px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      {locale === 'hi' ? 'अगला सवाल' : 'Next question'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Organelle selector">
            {CELL_ORGANELLES.map(org => (
              <button
                key={org.id}
                type="button"
                aria-pressed={selected === org.id}
                onClick={() => pickOrganelle(org.id)}
                className={cn(
                  'min-h-11 rounded-control border px-3 py-2 text-left text-sm font-medium',
                  selected === org.id
                    ? 'border-accent bg-accent text-white'
                    : 'border-border bg-page text-ink hover:bg-surface-muted',
                )}
              >
                {org.name[locale]}
              </button>
            ))}
          </div>

          {!quizMode && (
            <div className="rounded-control border border-border bg-page p-4">
              {current ? (
                <>
                  <div className="flex items-center gap-2">
                    <Microscope className="h-4 w-4 text-mentor" aria-hidden="true" />
                    <h3 className="font-semibold text-ink">{current.name[locale]}</h3>
                  </div>
                  <p className="mt-1.5 text-sm text-ink-muted">{current.role[locale]}</p>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <Microscope className="h-4 w-4 text-mentor" aria-hidden="true" />
                    <h3 className="font-semibold text-ink">
                      {locale === 'hi' ? 'कोई कोशिकांग चुनें' : 'Select an organelle'}
                    </h3>
                  </div>
                  <p className="mt-1.5 text-sm text-ink-muted">
                    {locale === 'hi'
                      ? 'उसका कार्य देखने के लिए चित्र के किसी भी भाग या ऊपर दिए गए बटन पर क्लिक करें।'
                      : 'Click any part of the cell diagram or pick one of the buttons above to inspect its role.'}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export const cellVisualSkill: VisualSkillDefinition<CellInput> = {
  id: 'cell',
  version: 1,
  subject: 'biology',
  title: { en: 'Animal cell', hi: 'पशु कोशिका' },
  summary: {
    en: 'Inspect key animal cell organelles and match each structure to its function.',
    hi: 'पशु कोशिका के प्रमुख अंगों को देखें और उनके कार्यों से मिलान करें।',
  },
  inputSchema: CellInputSchema,
  defaultInput: { selectedOrganelle: null },
  Component: CellSkillView,
  accessibleSummary: (input, locale) => {
    const org = input.selectedOrganelle
      ? CELL_ORGANELLES.find(o => o.id === input.selectedOrganelle) ?? null
      : null
    if (!org) {
      return locale === 'hi'
        ? 'पशु कोशिका आरेख: माइटोकॉन्ड्रिया, केंद्रक, राइबोसोम और कोशिका झिल्ली।'
        : 'Animal cell diagram with Mitochondrion, Nucleus, Ribosome, and Cell Membrane.'
    }
    return `${org.name[locale]}: ${org.role[locale]}`
  },
}
