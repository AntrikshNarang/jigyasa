'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Eye, EyeOff, Info, RotateCcw, Search } from 'lucide-react'
import {
  MOLECULES,
  MoleculeInputSchema,
  resolveMoleculeAlias,
  type MoleculeId,
  type MoleculeInput,
} from '../../../learning/skills/calculators.ts'
import { cn } from '../../cn.ts'
import { playSoundCue } from '../sound.ts'
import type { VisualSkillDefinition, VisualSkillProps } from '../types.ts'

type CarbonDisplayMode = 'all' | 'terminal' | 'default'

const ATOM_INVENTORY: Record<MoleculeId, { C: number; H: number; O: number }> = {
  ethanol: { C: 2, H: 6, O: 1 },
  benzene: { C: 6, H: 6, O: 0 },
  'acetic-acid': { C: 2, H: 4, O: 2 },
  acetone: { C: 3, H: 6, O: 1 },
  methanol: { C: 1, H: 4, O: 1 },
  propane: { C: 3, H: 8, O: 0 },
}

function MoleculeSkillView({ initialInput, locale }: VisualSkillProps<MoleculeInput>) {
  const [moleculeId, setMoleculeId] = useState<MoleculeId>(
    initialInput?.moleculeId ?? 'acetic-acid',
  )
  const [carbonMode, setCarbonMode] = useState<CarbonDisplayMode>('all')
  const [query, setQuery] = useState('')
  const [lookupMessage, setLookupMessage] = useState<string | null>(null)
  const [showHints, setShowHints] = useState(true)
  const [rendered, setRendered] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const molecule = MOLECULES.find(m => m.id === moleculeId) ?? MOLECULES[0]
  const counts = ATOM_INVENTORY[molecule.id]

  useEffect(() => {
    let cancelled = false
    setRendered(false)
    setRenderError(null)

    async function drawMolecule() {
      const svgEl = svgRef.current
      if (!svgEl) return
      try {
        const mod = await import('smiles-drawer')
        const SmilesDrawer = mod.default
        if (cancelled || !svgRef.current) return

        svgRef.current.innerHTML = ''
        // `showCarbons: 'all'` explicitly labels every C / CH3 / CH2 for beginners;
        // `compactDrawing: false` keeps C=O and O-H bonds crisp (e.g. acetic acid).
        const drawer = new SmilesDrawer.SvgDrawer({
          width: 460,
          height: 220,
          padding: 16,
          bondThickness: 1.5,
          explicitHydrogens: true,
          compactDrawing: false,
          showCarbons: carbonMode,
          terminalCarbons: carbonMode === 'terminal' || carbonMode === 'all',
        })

        await new Promise<void>((resolve, reject) => {
          SmilesDrawer.parse(
            molecule.smiles,
            tree => {
              if (cancelled || !svgRef.current) {
                resolve()
                return
              }
              drawer.draw(tree, svgRef.current, 'light', null, false)
              setRendered(true)
              resolve()
            },
            err => reject(err),
          )
        })
      } catch (err) {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Unable to render structure')
        }
      }
    }

    void drawMolecule()
    return () => {
      cancelled = true
    }
  }, [molecule.smiles, carbonMode])

  function handleLookup(e: FormEvent) {
    e.preventDefault()
    const match = resolveMoleculeAlias(query)
    if (!match) {
      playSoundCue('error')
      setLookupMessage(
        locale === 'hi'
          ? `"${query}" समीक्षित कक्षा सूची में नहीं मिला — ऊपर से कोई यौगिक चुनें।`
          : `"${query}" is not in the reviewed classroom catalog yet — pick a compound above.`,
      )
      return
    }
    playSoundCue('correct')
    setMoleculeId(match.id)
    setLookupMessage(
      locale === 'hi'
        ? `${match.name.hi} (${match.formula}) चुना गया।`
        : `Matched ${match.name.en} (${match.formula}).`,
    )
  }

  return (
    <section
      data-testid="skill-molecule"
      className="overflow-hidden rounded-card border border-border bg-surface text-ink shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-bar px-4 py-3 text-on-canvas">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-highlight">
            {locale === 'hi' ? 'रसायन विज्ञान · 2D आणविक संरचना' : 'Chemistry · 2D molecular bonds'}
          </span>
          <h2 className="text-base font-semibold text-on-canvas">
            {locale === 'hi'
              ? 'कार्बन (C) लेबल चालू/बंद करके बंध और क्रियात्मक समूह समझें'
              : 'Toggle Carbon (C) labels vs skeletal exam notation and inspect bonds'}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            setMoleculeId('acetic-acid')
            setCarbonMode('all')
            setQuery('')
            setLookupMessage(null)
            setShowHints(true)
            playSoundCue('reset')
          }}
          className="inline-flex min-h-11 items-center gap-1 rounded-control px-3 py-1.5 text-sm text-on-canvas hover:bg-node"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {locale === 'hi' ? 'रीसेट' : 'Reset'}
        </button>
      </div>

      <div className="grid gap-6 p-5 lg:grid-cols-2">
        {/* Controls & Alias Lookup */}
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? '1. समीक्षित यौगिक चुनें' : '1. Pick a reviewed compound'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {MOLECULES.map(m => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={moleculeId === m.id}
                  onClick={() => {
                    setMoleculeId(m.id)
                    setLookupMessage(null)
                    playSoundCue('tick')
                  }}
                  className={cn(
                    'min-h-11 rounded-control border px-3 py-2 text-sm font-medium',
                    moleculeId === m.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-border bg-page text-ink hover:bg-surface-muted',
                  )}
                >
                  {m.name[locale]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              {locale === 'hi' ? '2. कार्बन (C) लेबल मोड चुनें' : '2. Carbon (C) label visibility'}
            </p>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Carbon display mode">
              {(
                [
                  { id: 'all', en: 'Show all Carbons (Beginner)', hi: 'सभी कार्बन दिखाएँ (सरल)' },
                  { id: 'terminal', en: 'End Carbons (CH₃)', hi: 'सिरे के कार्बन' },
                  { id: 'default', en: 'Skeletal (Exam view)', hi: 'कंकाल रूप (परीक्षा)' },
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={carbonMode === opt.id}
                  onClick={() => {
                    setCarbonMode(opt.id)
                    playSoundCue('tick')
                  }}
                  className={cn(
                    'min-h-11 rounded-control border px-3 py-1.5 text-xs font-semibold',
                    carbonMode === opt.id
                      ? 'border-accent bg-surface-selected text-ink'
                      : 'border-border bg-page text-ink-muted hover:text-ink',
                  )}
                >
                  {locale === 'hi' ? opt.hi : opt.en}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleLookup} className="rounded-control border border-border bg-page p-4">
            <label htmlFor="molecule-alias-input" className="block text-sm font-medium text-ink">
              {locale === 'hi'
                ? '3. सामान्य या IUPAC नाम से खोजें (जैसे ethanoic acid, propanone)'
                : '3. Search by common or IUPAC alias (e.g. ethanoic acid, propanone)'}
            </label>
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                id="molecule-alias-input"
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={locale === 'hi' ? 'उदा. ethanoic acid' : 'e.g. ethanoic acid'}
                className="min-h-11 flex-1 rounded-control border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
              <button
                type="submit"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                {locale === 'hi' ? 'खोजें' : 'Lookup'}
              </button>
            </div>
            {lookupMessage && (
              <p role="status" data-testid="molecule-lookup-status" className="mt-2 text-xs font-medium text-ink">
                {lookupMessage}
              </p>
            )}
          </form>

          <button
            type="button"
            aria-pressed={showHints}
            onClick={() => setShowHints(v => !v)}
            className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-page px-3.5 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
          >
            {showHints ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
            {showHints
              ? locale === 'hi'
                ? 'SMILES और समूह संकेत छिपाएँ'
                : 'Hide SMILES & functional group hint'
              : locale === 'hi'
                ? 'SMILES और समूह संकेत दिखाएँ'
                : 'Show SMILES & functional group hint'}
          </button>

          {showHints && (
            <div className="rounded-control border border-border bg-surface-selected p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong data-testid="molecule-name" className="text-ink">
                  {molecule.name[locale]} · <span className="font-mono">{molecule.formula}</span>
                </strong>
                <span className="rounded bg-surface px-2 py-0.5 font-mono text-xs text-ink-muted">
                  SMILES: {molecule.smiles}
                </span>
              </div>
              <p className="mt-2 text-ink-muted">{molecule.groupHint[locale]}</p>
            </div>
          )}
        </div>

        {/* Visual Stage: Crisp light molecular canvas + Atom Inventory + Reading Key */}
        <div className="flex flex-col justify-between gap-3 rounded-control bg-canvas p-4 text-on-canvas">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-canvas-muted">
            <span>{locale === 'hi' ? '2D संरचनात्मक आरेख' : '2D structural depiction'}</span>
            <div className="flex items-center gap-1.5 font-mono">
              <span className="rounded bg-node px-2 py-0.5 text-highlight">C: {counts.C}</span>
              <span className="rounded bg-node px-2 py-0.5 text-on-canvas">H: {counts.H}</span>
              {counts.O > 0 && (
                <span className="rounded bg-node px-2 py-0.5 text-offline">O: {counts.O}</span>
              )}
            </div>
          </div>

          <div className="flex min-h-[244px] items-center justify-center rounded-control bg-white p-3">
            {renderError ? (
              <p className="text-sm text-offline">{renderError}</p>
            ) : (
              <svg
                ref={svgRef}
                data-testid="molecule-svg"
                data-smiles-rendered={rendered ? 'true' : 'false'}
                viewBox="0 0 460 220"
                className="h-[220px] w-full max-w-[460px]"
                role="img"
                aria-label={`${molecule.name.en} (${molecule.formula}) 2D molecular structure`}
              />
            )}
          </div>

          <div className="flex items-start gap-2 rounded-control border border-node bg-node/50 p-2.5 text-xs text-on-canvas-muted">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-highlight" aria-hidden="true" />
            <span>
              {carbonMode === 'default'
                ? locale === 'hi'
                  ? 'कंकाल नियम: हर बिना लेबल वाला कोना या सिरा 1 कार्बन (C) परमाणु होता है, जिसमें 4 बंध पूरे करने के लिए हाइड्रोजन (H) छिपे होते हैं।'
                  : 'Skeletal reading key: every unlabeled bend or line endpoint represents 1 Carbon (C) atom with implicit Hydrogens (H) filling 4 bonds.'
                : locale === 'hi'
                  ? 'सरल मोड चालू है: सभी कार्बन (C/CH₃/CH₂) सीधे दिखाए गए हैं। परीक्षा अभ्यास के लिए "कंकाल रूप" पर स्विच करें!'
                  : 'Beginner labels active: Carbon atoms (C / CH₃ / CH₂) are printed directly. Switch to "Skeletal (Exam view)" to practice reading shorthand!'}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

export const moleculeVisualSkill: VisualSkillDefinition<MoleculeInput> = {
  id: 'molecule',
  version: 1,
  subject: 'chemistry',
  title: { en: 'Molecular bonds', hi: 'आणविक संरचना' },
  summary: {
    en: 'Explore 2D structures with Beginner Carbon labels, skeletal key & alias lookup.',
    hi: 'कार्बन लेबल, कंकाल नियम और नाम खोज के साथ 2D आणविक संरचनाएँ देखें।',
  },
  inputSchema: MoleculeInputSchema,
  defaultInput: { moleculeId: 'acetic-acid' },
  Component: MoleculeSkillView,
  accessibleSummary: (input, locale) => {
    const m = MOLECULES.find(item => item.id === input.moleculeId) ?? MOLECULES[0]
    return locale === 'hi'
      ? `${m.name.hi} (${m.formula}): ${m.groupHint.hi}`
      : `${m.name.en} (${m.formula}): ${m.groupHint.en}`
  },
}
