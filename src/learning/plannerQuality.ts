import { computeIndiaTaxSlabs, TaxSlabInputSchema } from './skills/calculators.ts'
import type { ExpandedSection } from './contracts/course.ts'

// The provider writes directly in Hindi. Mask source goal and objective tokens,
// never let the provider construct object IDs, and restore before schema checks.
export function protectTerms(text: string) {
  const terms: string[] = []
  const masked = text.replace(/(?:[A-Za-z]\w*\s*=\s*[A-Za-z0-9+*/^².-]+|\d+(?:[.,]\d+)*(?:\s*(?:km\/h|m\/s²?|kg|km|cm|ms|Hz|°C|%|m\b|s\b))?|\b(?:[A-Z]{2,}[A-Z0-9]*|Python|JavaScript|Java|React|Node\.js|Server [AB]|Load balancer|health check|f\/\d+(?:\.\d+)?)\b|(?:[A-Z][a-z]?[₀-₉0-9]*){2,}\b|\b(?:m\/s²?|km\/h)\b)/gu,
    token => {
      if (!terms.includes(token)) terms.push(token)
      return '[[T' + terms.indexOf(token) + ']]'
    })
  function restore(values: string[]) {
    const combined = values.join(' ')
    if (/(?:[0-9]\[\[T|\]\][0-9]|\[\[T0[0-9])/.test(combined)) return null
    if (terms.some((_, i) => !combined.includes('[[T' + i + ']]'))) return null
    const result = values.map(value => value.replace(/\[\[T(\d+)\]\]/g, (key, i) => terms[Number(i)] ?? key))
    return result.some(value => /\[\[|\]\]/.test(value)) ? null : result
  }
  return { masked, terms, restore }
}

const normal = (s: string) => s.normalize('NFC').replace(/[०-९]/g, c => String(c.charCodeAt(0) - 2406))
  .replace(/(\d),(?=\d)/g, '$1').replace(/−/g, '-').toLowerCase()
const close = (a: number, b: number) => Number.isFinite(a) && Math.abs(a - b) < 1e-7

// Only recalculate unambiguous, single-operation expressions. Never evaluate model code.
function arithmetic(a: number, sign: string, b: number) {
  if (sign === '+') return a + b
  if (sign === '-') return a - b
  if (sign === '÷' || sign === '/') return a / b
  return a * b
}
export function invalidMath(text: string) {
  // Ignore "% of ..." natural-language phrases so "10% of 500 + 20 = 70" isn't misread as "500 + 20 = 70"
  const cleaned = normal(text)
    .replace(/\d+(?:\.\d+)?%\s+of\s+\d+(?:\.\d+)?/g, ' PCTEXPR ')
    .replace(/([+×*/÷-])\s+(?=\d)/g, '$1')
  const equations = cleaned.matchAll(
    /(?:^|[^\d.*/+×÷^²³-])(-?\d+(?:\.\d+)?)\s*([+×*÷/-])\s*(-?\d+(?:\.\d+)?)\s*=\s*(-?\d+(?:\.\d+)?)(?![\d.]\d|\d|\s*[+×*÷^²³/-])/g,
  )
  for (const [, a, op, b, result] of equations) {
    const expected = arithmetic(+a, op, +b)
    if (!Number.isFinite(expected)) return true
    if (op === '/' || op === '÷') {
      const decimals = result.includes('.') ? result.split('.')[1].length : 0
      const tolerance = decimals > 0 ? Math.max(1e-6, 0.55 * 10 ** -decimals) : 1e-6
      if (Math.abs(expected - +result) > tolerance) return true
    } else if (!close(expected, +result)) {
      return true
    }
  }
  return false
}

function distance(label: string) {
  const match = normal(label).trim().match(/^(\d+(?:\.\d+)?)\s*(m|metres?|meters?|मीटर|km|kilometres?|kilometers?|किमी|किलोमीटर)$/u)
  if (!match) return null
  return +match[1] * (/^[kक]/.test(match[2]) ? 1000 : 1)
}

export function invalidAnswer(section: ExpandedSection) {
  const { instruction, predictionQuestion, explanation, hints, options, correctOptionId } = section
  if ([instruction, explanation, predictionQuestion, ...hints].some(invalidMath)) return true
  const q = normal(predictionQuestion)
  const answer = options.find(item => item.id === correctOptionId)!
  const labels = options.map(item => normal(item.label).trim().replace(/[.!?।]+$/u, ''))
  if (new Set(labels).size !== labels.length) return true
  // Only use the tax calculator for the same regime and base-slab quantity it implements.
  if (section.visual?.skillId === 'slab' && /slab tax|before rebates|छूट से पहले/.test(q) && !/after|cess|surcharge|बाद/.test(q)) {
    const amounts = [...q.matchAll(/₹\s*(\d+(?:\.\d+)?)\s*(lakh|लाख)?/g)]
    if (amounts.length === 1 && !q.includes('%')) {
      const input = TaxSlabInputSchema.safeParse({ taxableIncomeInr: +amounts[0][1] * (amounts[0][2] ? 100000 : 1) })
      if (!input.success) return true
      const expected = computeIndiaTaxSlabs(input.data).totalSlabTaxInr
      const matches = options.filter(option => {
        const amount = normal(option.label).match(/^₹?\s*(\d+(?:\.\d+)?)\s*(lakh|लाख|rupees|रुपये)?$/)
        return amount && close(+amount[1] * (['lakh', 'लाख'].includes(amount[2]) ? 100000 : 1), expected)
      })
      if (matches.length !== 1 || matches[0].id !== correctOptionId) return true
    }
  }
  if (section.visual?.skillId === 'triangle' && /hypotenuse|कर्ण/.test(q)) {
    const legs = [...q.matchAll(/(\d+(?:\.\d+)?)\s*(cm|m|मीटर|सेमी)(?![\p{L}])/gu)]
    if (legs.length === 2 && legs[0][2] === legs[1][2] && !/round|approx|लगभग/.test(q)) {
      const expected = Math.hypot(+legs[0][1], +legs[1][1])
      const correct = options.filter(o => {
        const measured = normal(o.label).match(/^(\d+(?:\.\d+)?)\s*(cm|m|मीटर|सेमी)$/)
        return measured && measured[2] === legs[0][2] && close(+measured[1], expected)
      })
      if (correct.length !== 1 || correct[0].id !== correctOptionId) return true
    }
  }
  const speed = q.match(/(\d+(?:\.\d+)?)\s*(km\/h|m\/s)(?![a-z0-9])/)
  const time = q.match(/(\d+(?:\.\d+)?)\s*(seconds?\b|minutes?\b|hours?\b|s\b|h\b|सेकंड|मिनट|घंटे|घंटा)/u)
  if (speed && time && /how far|distance|कितनी दूर|दूरी/.test(q) && q.match(/\d+(?:\.\d+)?/g)?.length === 2) {
    const seconds = +time[1] * (/^(h|घ)/.test(time[2]) ? 3600 : /^(m|म)/.test(time[2]) ? 60 : 1)
    const metres = +speed[1] * seconds / (speed[2] === 'km/h' ? 3.6 : 1)
    const valid = options.filter(item => close(distance(item.label) ?? NaN, metres))
    if (valid.length !== 1 || valid[0].id !== correctOptionId) return true
  }
  const simple = q.match(/^(?:what is |calculate )?(-?\d+(?:\.\d+)?)\s*([+×*÷/-])\s*(-?\d+(?:\.\d+)?)\s*(?:क्या है)?[?।]?$/)
  if (simple) {
    const value = arithmetic(+simple[1], simple[2], +simple[3])
    const matching = options.filter(item => close(Number(normal(item.label)), value))
    if (matching.length !== 1 || matching[0].id !== answer.id) return true
  }
  return false
}

export function repeatsInputs(lesson: string, question: string) {
  // Addresses, versions and names such as “Server 1” are not arithmetic inputs.
  const values = (s: string) =>
    new Set(
      normal(s)
        .replace(/\b\d+(?:\.\d+){2,}\b/g, ' ')
        .replace(
          /(?<!\p{L})(?:server|node|client|router|computer|device|replica|step|सर्वर|नोड|क्लाइंट|राउटर|कंप्यूटर|डिवाइस|चरण)\s*\d+(?![\d.])/gu,
          ' ',
        )
        .match(/\d+(?:\.\d+)?/g),
    )
  const example = values(lesson)
  const inputs = values(question)
  // Exclude universal algebraic syntax constants (0, 1, 2 such as x^2 = 0) so math questions aren't falsely flagged.
  const nonTrivial = [...inputs].filter(n => n !== '0' && n !== '1' && n !== '2')
  return nonTrivial.length >= 2 && nonTrivial.every(n => example.has(n))
}
