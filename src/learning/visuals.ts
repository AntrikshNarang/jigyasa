// Picks the interactive visual and reviewed facts for a section. Done in code, not by the model:
// in live checks, a model that saw every topic's facts wrote a lesson about the wrong one.
import { hasPhrase } from './planner.ts'
import { computeCompoundGrowth, computeIndiaTaxSlabs, MOLECULES } from './skills/calculators.ts'

// Figures come from the calculators that draw the visuals, so a lesson cannot disagree with its chart.
// Amounts are written in full because the model misreads short forms such as ₹10L.
const inr = (amount: number) => `₹${amount.toLocaleString('en-IN')}`
const growth = computeCompoundGrowth({ principalInr: 10_000, annualRatePercent: 10, years: 3 })
const SLAB_INR = 400_000
const slabs = computeIndiaTaxSlabs({ taxableIncomeInr: 3_000_000 }).bands.map(({ rate }, index, all) =>
  index === all.length - 1 ? `above ${inr(index * SLAB_INR)} at ${rate}%` : `${inr(index * SLAB_INR)} to ${inr((index + 1) * SLAB_INR)} at ${rate}%`)
const tax = computeIndiaTaxSlabs({ taxableIncomeInr: 1_000_000 })

interface CourseVisual {
  /** Reviewed phrases that name this topic. Prefer a missed match over a wrong one. */
  terms: readonly string[]
  /** What the model must follow when it teaches this topic. */
  facts: string
}

/** Keep the IDs equal to the visual skill registry. A test checks this. */
export const COURSE_VISUALS: Readonly<Record<string, CourseVisual>> = {
  'network-failover': {
    terms: ['load balancing', 'load balancer', 'load balancers', 'failover', 'round robin', 'health check', 'health checks',
      'लोड बैलेंसिंग', 'लोड बैलेंसर', 'फेलओवर', 'हेल्थ चेक'],
    facts: 'A load balancer sends requests in turn only to servers its last health check found healthy. If a server fails after that check, requests can still reach it and fail until the next check removes it.',
  },
  fraction: {
    terms: ['fraction', 'fractions', 'समतुल्य भिन्न', 'भिन्नों', 'भिन्न संख्या'],
    facts: 'Multiplying the top and bottom of a fraction by the same whole number gives an equal fraction.',
  },
  triangle: {
    terms: ['right triangle', 'right triangles', 'hypotenuse', 'pythagoras', 'pythagorean', 'समकोण त्रिभुज', 'पाइथागोरस'],
    facts: 'In a right triangle, hypotenuse² = base² + height².',
  },
  motion: {
    terms: ['speed distance', 'speed and distance', 'distance and time', 'distance from speed', 'constant speed', 'uniform motion',
      'चाल दूरी', 'चाल से दूरी', 'चाल और दूरी', 'दूरी और समय', 'एकसमान चाल'],
    facts: 'At constant speed, distance = speed × time. To change km/h to m/s, divide by 3.6.',
  },
  cell: {
    terms: ['cell biology', 'cell structure', 'parts of a cell', 'cell membrane', 'nucleus and', 'mitochondria', 'mitochondrion', 'ribosome', 'ribosomes', 'organelles',
      'कोशिका', 'कोशिकांग', 'माइटोकॉन्ड्रिया', 'राइबोसोम'],
    facts: 'The nucleus holds DNA. Mitochondria release usable energy as ATP. Ribosomes build proteins. The membrane controls what enters and leaves.',
  },
  growth: {
    terms: ['compound interest', 'simple interest', 'compounding', 'compound growth', 'चक्रवृद्धि', 'साधारण ब्याज', 'कंपाउंडिंग'],
    facts: `Compound interest each year = rate × balance at the start of that year. Simple interest each year = rate × the original amount. ₹10,000 at 10% compounded yearly becomes ${growth.rows.slice(1).map(row => inr(row.compoundAmount)).join(', then ')}.`,
  },
  slab: {
    terms: ['tax slab', 'tax slabs', 'income tax in india', 'income tax works in india', 'indian income tax', 'india income tax',
      'आयकर', 'इनकम टैक्स', 'टैक्स स्लैब', 'कर स्लैब'],
    facts: `India's new-regime slabs for AY 2026-27 are ${slabs.join('; ')}. Each rate applies only to the income inside its slab, never to the whole income. Taxable income of ${inr(tax.taxableIncomeInr)} gives ${tax.bands.map(band => inr(band.taxInr)).join(' + ')} = ${inr(tax.totalSlabTaxInr)}. This leaves out rebates and other charges, and the lesson must say so. Write amounts with Indian commas, as here.`,
  },
  balance: {
    terms: ['chemical equation', 'chemical equations', 'रासायनिक समीकरण', 'रासायनिक समीकरणों'],
    facts: 'A balanced equation has the same number of each kind of atom on both sides. Change only the numbers in front of formulas, never the formulas.',
  },
  molecule: {
    terms: MOLECULES.flatMap(item => item.aliases),
    facts: MOLECULES.map(item => `${item.name.en} is ${item.formula}: ${item.groupHint.en}.`).join(' '),
  },
}

export function unrelatedVisual(id: string, text: string) {
  const exclusions: Record<string, string[]> = {
    'network-failover': ['medical', 'fitness', 'annual health check', 'health checkup', 'doctor', 'डॉक्टर', 'मेडिकल'],
    cell: ['excel', 'spreadsheet', 'battery', 'बैटरी'],
    growth: ['loan', 'loans', 'emi', 'debt', 'inflation', 'लोन', 'कर्ज़'],
    slab: ['uk', 'us', 'usa', 'canada', 'old regime', 'deductions', 'छूट', 'पुरानी व्यवस्था'],
    motion: ['internet', 'download', 'network speed', 'इंटरनेट'],
    fraction: ['adding fractions', 'subtracting fractions', 'partial fractions'],
  }
  return exclusions[id]?.some(phrase => hasPhrase(text, phrase)) ?? false
}
function find(text: string) {
  const matches = Object.keys(COURSE_VISUALS).filter(id => !unrelatedVisual(id, text) &&
    COURSE_VISUALS[id].terms.some(term => hasPhrase(text, term)))
  return matches.length === 1 ? matches[0] : null
}

/** The title decides the visual. The wider goal can still supply facts. */
export function topicSupport(title: string, goal: string): { visualId: string | null, facts: string | null } {
  const visualId = find(title)
  const topic = visualId ?? find(goal)
  return { visualId, facts: topic && COURSE_VISUALS[topic].facts }
}
