import { z } from 'zod'
import type { BilingualText } from '../contracts/index.ts'

// ============================================================================
// 1. Maths · Equivalent Fractions
// ============================================================================

export const FractionInputSchema = z.strictObject({
  numerator: z.number().int().min(1).max(11),
  denominator: z.number().int().min(2).max(12),
  splitFactor: z.number().int().min(2).max(6),
}).refine(v => v.numerator < v.denominator, 'Fraction must be proper (numerator < denominator)')

export type FractionInput = z.infer<typeof FractionInputSchema>

export function computeEquivalentFraction(input: FractionInput) {
  const valid = FractionInputSchema.parse(input)
  return {
    originalNumerator: valid.numerator,
    originalDenominator: valid.denominator,
    targetNumerator: valid.numerator * valid.splitFactor,
    targetDenominator: valid.denominator * valid.splitFactor,
    ratio: valid.numerator / valid.denominator,
  }
}

// ============================================================================
// 2. Geometry · Right Triangles
// ============================================================================

export const TriangleInputSchema = z.strictObject({
  base: z.number().min(1).max(30),
  height: z.number().min(1).max(30),
})
export type TriangleInput = z.infer<typeof TriangleInputSchema>

export function computeRightTriangle(input: TriangleInput) {
  const { base, height } = TriangleInputSchema.parse(input)
  const hypotenuse = Number(Math.hypot(base, height).toFixed(2))
  const isIntegerHypotenuse = Number.isInteger(Math.hypot(base, height))
  return { base, height, hypotenuse, isIntegerHypotenuse }
}

// ============================================================================
// 3. Physics · Uniform Motion
// ============================================================================

export const MotionInputSchema = z.strictObject({
  speed: z.number().min(1).max(120),
  unit: z.enum(['m/s', 'km/h']),
  durationSeconds: z.number().int().min(1).max(30),
})
export type MotionInput = z.infer<typeof MotionInputSchema>

export function computeMotion(input: MotionInput) {
  const { speed, unit, durationSeconds } = MotionInputSchema.parse(input)
  const speedMs = unit === 'km/h' ? Number((speed / 3.6).toFixed(2)) : speed
  const distanceMeters = Number((speedMs * durationSeconds).toFixed(2))
  const ticks = durationSeconds > 8 ? 6 : durationSeconds
  const points = Array.from({ length: ticks + 1 }, (_, i) => ({
    timeSec: Number(((durationSeconds * i) / ticks).toFixed(1)),
    distanceM: Number(((distanceMeters * i) / ticks).toFixed(1)),
  }))
  return { speed, unit, speedMs, durationSeconds, distanceMeters, points }
}

// ============================================================================
// 4. Biology · Animal Cell Organelles
// ============================================================================

export const OrganelleIdSchema = z.enum(['mitochondrion', 'nucleus', 'ribosome', 'membrane'])
export type OrganelleId = z.infer<typeof OrganelleIdSchema>

export const CellInputSchema = z.strictObject({
  selectedOrganelle: OrganelleIdSchema.nullable().optional(),
})
export type CellInput = z.infer<typeof CellInputSchema>

export interface CellOrganelleInfo {
  id: OrganelleId
  name: BilingualText
  role: BilingualText
  quizPrompt: BilingualText
  pointer: [number, number]
}

export const CELL_ORGANELLES: readonly CellOrganelleInfo[] = [
  {
    id: 'mitochondrion',
    name: { en: 'Mitochondrion', hi: 'माइटोकॉन्ड्रिया (Mitochondrion)' },
    role: {
      en: 'Produces most cellular ATP energy through aerobic respiration.',
      hi: 'एरोबिक श्वसन द्वारा कोशिका की अधिकांश ATP ऊर्जा बनाता है।',
    },
    quizPrompt: {
      en: 'Which organelle produces most ATP during aerobic respiration?',
      hi: 'एरोबिक श्वसन में अधिकांश ATP कौन सा अंग बनाता है?',
    },
    pointer: [253, 95],
  },
  {
    id: 'nucleus',
    name: { en: 'Nucleus', hi: 'केंद्रक (Nucleus)' },
    role: {
      en: 'Stores most cellular DNA and coordinates gene expression.',
      hi: 'कोशिका का अधिकांश DNA रखता है और जीन गतिविधि नियंत्रित करता है।',
    },
    quizPrompt: {
      en: 'Which organelle stores most of the cell’s DNA and chromosomes?',
      hi: 'कोशिका का अधिकांश DNA किस भाग में रहता है?',
    },
    pointer: [162, 116],
  },
  {
    id: 'ribosome',
    name: { en: 'Ribosome', hi: 'राइबोसोम (Ribosome)' },
    role: {
      en: 'Assembles amino acids into proteins from mRNA instructions.',
      hi: 'mRNA निर्देशों के अनुसार अमीनो एसिड से प्रोटीन बनाता है।',
    },
    quizPrompt: {
      en: 'Which structure assembles proteins inside an animal cell?',
      hi: 'पशु कोशिका में प्रोटीन बनाने वाली संरचना कौन सी है?',
    },
    pointer: [236, 161],
  },
  {
    id: 'membrane',
    name: { en: 'Cell membrane', hi: 'कोशिका झिल्ली (Cell membrane)' },
    role: {
      en: 'Selective outer barrier that controls what enters and leaves the cell.',
      hi: 'बाहरी चयनात्मक झिल्ली जो तय करती है कि कोशिका में क्या आएगा और जाएगा।',
    },
    quizPrompt: {
      en: 'Which outer barrier controls what enters and leaves the cell?',
      hi: 'कौन सी बाहरी झिल्ली कोशिका के अंदर-बाहर जाने वाले पदार्थों को नियंत्रित करती है?',
    },
    pointer: [311, 140],
  },
] as const

// ============================================================================
// 5. Finance · Compound Growth
// ============================================================================

export const GrowthInputSchema = z.strictObject({
  principalInr: z.number().min(1000).max(500000),
  annualRatePercent: z.number().min(1).max(25),
  years: z.number().int().min(1).max(10),
})
export type GrowthInput = z.infer<typeof GrowthInputSchema>

export function computeCompoundGrowth(input: GrowthInput) {
  const { principalInr, annualRatePercent, years } = GrowthInputSchema.parse(input)
  const rows = Array.from({ length: years + 1 }, (_, year) => {
    const compoundAmount = Math.round(100 * principalInr * (1 + annualRatePercent / 100) ** year) / 100
    const simpleAmount = Math.round(100 * (principalInr + (principalInr * annualRatePercent * year) / 100)) / 100
    return {
      year,
      compoundAmount,
      compoundInterest: Number((compoundAmount - principalInr).toFixed(2)),
      simpleAmount,
      simpleInterest: Number((simpleAmount - principalInr).toFixed(2)),
    }
  })
  const finalRow = rows[rows.length - 1]
  return {
    principalInr,
    annualRatePercent,
    years,
    rows,
    endingBalanceInr: finalRow.compoundAmount,
    totalCompoundInterestInr: finalRow.compoundInterest,
    totalSimpleInterestInr: finalRow.simpleInterest,
    extraFromCompoundingInr: Number((finalRow.compoundInterest - finalRow.simpleInterest).toFixed(2)),
  }
}

// ============================================================================
// 6. Taxation · India AY 2026-27 New Regime Marginal Slabs (Educational Only)
// ============================================================================

export const TaxSlabInputSchema = z.strictObject({
  taxableIncomeInr: z.number().min(100000).max(5000000),
})
export type TaxSlabInput = z.infer<typeof TaxSlabInputSchema>

const INDIA_AY26_27_RATES = [0, 5, 10, 15, 20, 25, 30] as const

export interface TaxBandRow {
  label: string
  rate: number
  portionInr: number
  taxInr: number
}

export function computeIndiaTaxSlabs(input: TaxSlabInput) {
  const { taxableIncomeInr } = TaxSlabInputSchema.parse(input)
  const bands: TaxBandRow[] = INDIA_AY26_27_RATES.map((rate, index) => {
    const lower = 400_000 * index
    const upper = index === 6 ? Infinity : 400_000 * (index + 1)
    const portionInr = Math.min(upper - lower, Math.max(0, taxableIncomeInr - lower))
    const label = index === 6 ? 'Over ₹24L' : `₹${index * 4}L–₹${(index + 1) * 4}L`
    return {
      label,
      rate,
      portionInr,
      taxInr: Math.round((portionInr * rate) / 100),
    }
  }).filter(b => b.portionInr > 0)

  const totalSlabTaxInr = bands.reduce((sum, b) => sum + b.taxInr, 0)
  const marginalRate = bands[bands.length - 1]?.rate ?? 0
  const effectiveRate = Number(((totalSlabTaxInr / taxableIncomeInr) * 100).toFixed(2))
  return { taxableIncomeInr, bands, totalSlabTaxInr, marginalRate, effectiveRate }
}

// ============================================================================
// 7. Chemistry · Chemical Equation Balancing (3-species reactions)
// ============================================================================

export const ReactionIdSchema = z.enum(['water', 'ammonia', 'iron-oxide', 'aluminium-chloride'])
export type ReactionId = z.infer<typeof ReactionIdSchema>

export const BalanceInputSchema = z.strictObject({
  reactionId: ReactionIdSchema,
})
export type BalanceInput = z.infer<typeof BalanceInputSchema>

export interface ReactionDefinition {
  id: ReactionId
  species: readonly [string, string, string]
  name: BilingualText
}

export const REACTIONS: readonly ReactionDefinition[] = [
  { id: 'water', species: ['H2', 'O2', 'H2O'], name: { en: 'Water synthesis', hi: 'जल निर्माण (H₂O)' } },
  { id: 'ammonia', species: ['N2', 'H2', 'NH3'], name: { en: 'Ammonia (Haber)', hi: 'अमोनिया (NH₃)' } },
  { id: 'iron-oxide', species: ['Fe', 'O2', 'Fe2O3'], name: { en: 'Iron(III) oxide', hi: 'आयरन ऑक्साइड (Fe₂O₃)' } },
  { id: 'aluminium-chloride', species: ['Al', 'Cl2', 'AlCl3'], name: { en: 'Aluminium chloride', hi: 'एल्युमीनियम क्लोराइड (AlCl₃)' } },
] as const

export function parseFormulaAtoms(formula: string): Record<string, number> {
  const matches = Array.from(formula.matchAll(/([A-Z][a-z]?)([0-9]*)/g))
  if (!matches.length || matches.map(m => m[0]).join('') !== formula) {
    throw new Error(`Unsupported chemical formula: ${formula}`)
  }
  const counts: Record<string, number> = {}
  for (const [, el, n] of matches) {
    counts[el] = (counts[el] ?? 0) + Number(n || 1)
  }
  return counts
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a)
  let y = Math.abs(b)
  while (y !== 0) {
    const t = y
    y = x % y
    x = t
  }
  return x
}

export function solveThreeSpeciesReaction(
  species: readonly [string, string, string],
): [number, number, number] {
  const parsed = species.map(parseFormulaAtoms)
  const elements = [...new Set(parsed.flatMap(Object.keys))]
  for (let a = 1; a <= 10; a++) {
    for (let b = 1; b <= 10; b++) {
      for (let c = 1; c <= 10; c++) {
        if (elements.every(el => a * (parsed[0][el] ?? 0) + b * (parsed[1][el] ?? 0) === c * (parsed[2][el] ?? 0))) {
          return [a, b, c]
        }
      }
    }
  }
  throw new Error(`No small integer solution for ${species.join(', ')}`)
}

export function evaluateBalanceAttempt(
  reactionId: ReactionId,
  coeffs: readonly [number, number, number],
) {
  const rxn = REACTIONS.find(r => r.id === reactionId) ?? REACTIONS[0]
  const parsed = rxn.species.map(parseFormulaAtoms)
  const elements = [...new Set(parsed.flatMap(Object.keys))]
  const [a, b, c] = coeffs

  const elementCounts = elements.map(element => {
    const left = a * (parsed[0][element] ?? 0) + b * (parsed[1][element] ?? 0)
    const right = c * (parsed[2][element] ?? 0)
    return { element, left, right, equal: left === right }
  })

  const balanced = elementCounts.every(e => e.equal)
  const commonFactor = gcd(gcd(a, b), c)
  const isSmallestWholeNumbers = balanced && commonFactor === 1
  const firstUnbalanced = elementCounts.find(e => !e.equal)?.element ?? null

  return {
    reaction: rxn,
    coeffs,
    elementCounts,
    balanced,
    isSmallestWholeNumbers,
    commonFactor,
    firstUnbalanced,
    solution: solveThreeSpeciesReaction(rxn.species),
  }
}

// ============================================================================
// 8. Chemistry · 2D Molecular Bonds (Reviewed Alias Table)
// ============================================================================

export const MoleculeIdSchema = z.enum([
  'ethanol',
  'benzene',
  'acetic-acid',
  'acetone',
  'methanol',
  'propane',
])
export type MoleculeId = z.infer<typeof MoleculeIdSchema>

export const MoleculeInputSchema = z.strictObject({
  moleculeId: MoleculeIdSchema,
})
export type MoleculeInput = z.infer<typeof MoleculeInputSchema>

export interface MoleculeDefinition {
  id: MoleculeId
  name: BilingualText
  formula: string
  smiles: string
  aliases: readonly string[]
  groupHint: BilingualText
}

export const MOLECULES: readonly MoleculeDefinition[] = [
  {
    id: 'ethanol',
    name: { en: 'Ethanol', hi: 'एथेनॉल (Ethanol)' },
    formula: 'C₂H₅OH',
    smiles: 'CCO',
    aliases: ['ethanol', 'ethyl alcohol', 'एथेनॉल'],
    groupHint: { en: 'Two carbon chain with an –OH (hydroxyl) group', hi: 'दो कार्बन शृंखला और –OH (हाइड्रॉक्सिल) समूह' },
  },
  {
    id: 'benzene',
    name: { en: 'Benzene', hi: 'बेंजीन (Benzene)' },
    formula: 'C₆H₆',
    smiles: 'c1ccccc1',
    aliases: ['benzene', 'बेंजीन'],
    groupHint: { en: 'Six-carbon aromatic ring with alternating double bonds', hi: 'छह कार्बन का एरोमैटिक वलय (ring)' },
  },
  {
    id: 'acetic-acid',
    name: { en: 'Acetic acid', hi: 'एसिटिक अम्ल (Acetic acid)' },
    formula: 'CH₃COOH',
    smiles: 'CC(=O)O',
    aliases: ['acetic acid', 'ethanoic acid', 'vinegar acid', 'एसिटिक अम्ल', 'एथेनोइक अम्ल'],
    groupHint: { en: 'Carboxyl group (–COOH) showing both C=O and O–H bonds', hi: 'कार्बॉक्सिल समूह (–COOH) जिसमें C=O और O–H दोनों बंध दिखते हैं' },
  },
  {
    id: 'acetone',
    name: { en: 'Acetone', hi: 'एसीटोन (Acetone)' },
    formula: 'CH₃COCH₃',
    smiles: 'CC(=O)C',
    aliases: ['acetone', 'propanone', 'एसीटोन'],
    groupHint: { en: 'Central carbonyl group (C=O) flanked by two methyl carbons', hi: 'बीच में कार्बोनिल समूह (C=O) और दोनों ओर मिथाइल कार्बन' },
  },
  {
    id: 'methanol',
    name: { en: 'Methanol', hi: 'मेथेनॉल (Methanol)' },
    formula: 'CH₃OH',
    smiles: 'CO',
    aliases: ['methanol', 'methyl alcohol', 'मेथेनॉल'],
    groupHint: { en: 'Simplest alcohol: one carbon bonded to an –OH group', hi: 'सबसे सरल अल्कोहल: एक कार्बन और –OH समूह' },
  },
  {
    id: 'propane',
    name: { en: 'Propane', hi: 'प्रोपेन (Propane)' },
    formula: 'C₃H₈',
    smiles: 'CCC',
    aliases: ['propane', 'प्रोपेन'],
    groupHint: { en: 'Three-carbon saturated alkane with single bonds only', hi: 'तीन कार्बन का संतृप्त एल्केन (केवल एकल बंध)' },
  },
] as const

export function resolveMoleculeAlias(query: string): MoleculeDefinition | null {
  const norm = query.trim().toLowerCase()
  if (!norm) return null
  const exact = MOLECULES.find(
    m =>
      m.id === norm ||
      m.smiles.toLowerCase() === norm ||
      m.aliases.some(a => a.toLowerCase() === norm),
  )
  if (exact) return exact
  if (norm.length < 3) return null
  return MOLECULES.find(m => m.aliases.some(a => a.toLowerCase().includes(norm))) ?? null
}
