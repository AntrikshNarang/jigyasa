// Pure course planning rules. No network, storage or model access.
import type { Locale } from './contracts/common.ts'
import type { Course, CourseLanguage, ExpandedSection, PlannedObjective } from './contracts/course.ts'
import { getContentLanguage } from './contracts/languages.ts'

const MINUTES_PER_SECTION = 3
const MIN_SECTIONS = 3
const MAX_SECTIONS = 5
const MAX_OPTIONAL = 2

/** Reviewed search terms in English, Hindi and Hinglish. Prefer a missed match over a wrong one. */
const COURSE_TERMS: Readonly<Record<string, readonly string[]>> = {
  'system-design-lb': [
    'load balancing', 'load balancer', 'load balancers', 'loadbalancer', 'loadbalancing', 'failover', 'round robin',
    'लोड बैलेंसिंग', 'लोड बैलेंसर', 'लोड बैलेंसर्स', 'फेलओवर', 'राउंड रॉबिन',
  ],
}

/** Lower case words separated by single spaces. Keeps f/4, 2.5 and 50% whole and ignores the Hindi nukta. */
function words(text: string): string {
  const plain = text.normalize('NFD').replace(/\u093c/g, '').normalize('NFC').toLowerCase()
  return ` ${plain.replace(/[^\p{L}\p{M}\p{N}/.%]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim()} `
}

export const hasPhrase = (text: string, phrase: string) => words(phrase).trim() !== '' && words(text).includes(words(phrase))

export function matchReviewedCourse(goal: string, courses: readonly Course[], locale: Locale): Course | null {
  return courses.find(course => course.status === 'published' && course.languages.includes(locale) &&
    COURSE_TERMS[course.id]?.some(term => hasPhrase(goal, term))) ?? null
}

/** Every generated section has the same short shape, so the time comes from us rather than the model. */
export function sectionBudget(minutes: number): { maxSections: number, minutesEach: number } {
  return {
    maxSections: Math.min(MAX_SECTIONS, Math.max(MIN_SECTIONS, Math.floor(minutes / MINUTES_PER_SECTION))),
    minutesEach: Math.min(MINUTES_PER_SECTION, Math.max(1, Math.floor(minutes / MIN_SECTIONS))),
  }
}

export interface DraftObjective {
  title: string
  optional: boolean
  exerciseType: 'concept_check' | 'prediction_mcq'
}

/** The model sometimes fills a spare section with symbols, such as a row of ":)". */
const isReadable = (title: string) => {
  const letters = title.match(/[\p{L}\p{M}]/gu)?.length ?? 0
  return letters >= 3 && letters >= title.replace(/\s/g, '').length * 0.4
}

/** Turns model output into an outline that fits the budget, or null when it cannot be used. */
export function buildOutline(
  received: readonly DraftObjective[],
  minutes: number,
  locale: Locale,
  experience = '',
  options?: {
    allowHinglish?: boolean
    contentLanguage?: CourseLanguage
    trustModelOptional?: boolean
  },
): PlannedObjective[] | null {
  const { maxSections, minutesEach } = sectionBudget(minutes)
  const drafts = received.filter(draft => isReadable(draft.title))
  const titles = drafts.map(draft => draft.title.trim())
  if (drafts.length < MIN_SECTIONS || received.length > maxSections) return null
  if (new Set(titles.map(words)).size !== titles.length) return null
  const effectiveLang: CourseLanguage =
    options?.contentLanguage ?? (options?.allowHinglish ? 'hinglish' : locale)
  if (!isInContentLanguage(titles.join(' '), effectiveLang)) return null
  const scriptRe = getContentLanguage(effectiveLang).scriptRegex
  if (
    scriptRe &&
    titles.some(title => !scriptRe.test(title) && /[a-z]{3}/i.test(title))
  ) {
    return null
  }
  const known = options?.trustModelOptional
    ? drafts.map(() => false)
    : drafts.map(draft => knowsPrimer(draft.title, experience))
  const priorities = [...drafts.keys()].filter(i => known[i] || drafts[i].optional)
    .sort((a, b) => Number(known[b]) - Number(known[a])).slice(0, MAX_OPTIONAL)
  return drafts.map((draft, index) => ({
    id: `section-${index + 1}`,
    title: titles[index],
    estimatedMinutes: minutesEach,
    exerciseType: draft.exerciseType,
    skippable: priorities.includes(index),
    skipped: false,
    expanded: false,
  }))
}

// Prefer explicit topic overlap over treating every objective mentioning HTTP as a refresher.
export function knowsPrimer(title: string, experience: string) {
  if (!experience || /(?:don't|do not|not familiar|never|नहीं|beginner|new to)/i.test(experience)) return false
  const stop = new Set('quick basics basic introduction introductory intro to of the a an and review refresher overview understanding what is how works and recap परिचय क्या है की के का और समझें दोहराएँ शुरुआती जानकारी'.split(' '))
  const topics = words(title).trim().split(' ').filter(word => !stop.has(word))
  return topics.length > 0 && topics.every(topic => hasPhrase(experience, topic))
}

export const activeObjectives = (outline: readonly PlannedObjective[]) => outline.filter(item => !item.skipped)
export const totalMinutes = (outline: readonly PlannedObjective[]) =>
  activeObjectives(outline).reduce((sum, item) => sum + item.estimatedMinutes, 0)

const change = (outline: readonly PlannedObjective[], id: string, update: (item: PlannedObjective) => PlannedObjective) =>
  outline.map(item => item.id === id ? update(item) : item)

export function renameObjective(outline: readonly PlannedObjective[], id: string, title: string): PlannedObjective[] {
  const next = title.trim()
  return change(outline, id, item => next && next.length <= 256 ? { ...item, title: next } : item)
}

export function moveObjective(outline: readonly PlannedObjective[], id: string, by: -1 | 1): PlannedObjective[] {
  const from = outline.findIndex(item => item.id === id)
  const to = from + by
  const next = [...outline]
  if (from < 0 || to < 0 || to >= outline.length) return next
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

export function setSkipped(outline: readonly PlannedObjective[], id: string, skipped: boolean): PlannedObjective[] {
  return change(outline, id, item => item.skippable ? { ...item, skipped } : item)
}

/** Script-aware check for all 12 supported content languages. */
export function isInContentLanguage(
  text: string,
  lang: CourseLanguage,
  minNativeShare?: number,
): boolean {
  const letters = text.match(/\p{L}/gu) ?? []
  if (!letters.length) return false
  const meta = getContentLanguage(lang)
  if (!meta.scriptRegex) {
    // English or Roman Hinglish: reject non-Latin Indic script bleed.
    const nonLatinCount = letters.filter(ch => !/\p{Script=Latin}/u.test(ch)).length
    const nonLatinShare = nonLatinCount / letters.length
    if (lang === 'hinglish') return letters.length >= 3 && nonLatinShare < 0.05
    return nonLatinShare < 0.05
  }
  const nativeShare = letters.filter(ch => meta.scriptRegex!.test(ch)).length / letters.length
  const threshold = minNativeShare ?? (lang === 'hi' ? 0.5 : 0.35)
  return nativeShare >= threshold
}

/** A first filter only. Fluent review still decides whether the writing is good. */
export function isInLanguage(
  text: string,
  locale: Locale,
  allowHinglish = false,
  minDevanagariShare = 0.5,
): boolean {
  if (allowHinglish) return isInContentLanguage(text, 'hinglish')
  return isInContentLanguage(text, locale, locale === 'hi' ? minDevanagariShare : undefined)
}

/** Finds numeric rate typos such as "5 m/u", without flagging algebraic ratios like "m/n" or "km/L". */
export function hasBrokenUnit(text: string): boolean {
  const known = new Set([
    's', 's2', 's²', 'sec', 'second', 'min', 'minute', 'h', 'hr', 'hour', 'ms', 'day',
    'l', 'litre', 'liter', 'kwh', 'yr', 'year', 'kg', 'g', 'mol', 'cm', 'm', 'km',
  ])
  return [...text.matchAll(/\d\s*(?:km|cm|mm|m|mi|ft)\s*\/\s*([\p{L}\p{N}²]+)/gu)].some(
    ([, unit]) => !known.has(unit.toLowerCase()),
  )
}

const COMMON = new Set(('the and for that this with from its are was will into than then when what which because only more ' +
  'has have not you your can does है हैं और का की के को में से पर यह वह तो भी कि एक होता होती होते').split(' '))
const keywords = (text: string) => [...new Set(words(text).trim().split(' ').filter(word => word.length > 2 && !COMMON.has(word)))]

/** Whether the lesson text gives away the answer before the learner commits to one. */
export function leaksAnswer(section: Pick<ExpandedSection, 'instruction' | 'predictionQuestion' | 'options' | 'correctOptionId'>): boolean {
  const correct = section.options.find(option => option.id === section.correctOptionId)
  if (!correct) return true
  const wrong = section.options.filter(option => option !== correct)
  // A lesson that compares TCP with UDP has to name both. Naming only the answer, or stating its number, gives it away.
  const isAmount = /^[₹$]?\s*[\d.,]+(?:\s*\S+)?$/u.test(correct.label.trim())
  if (hasPhrase(section.instruction, correct.label) &&
    (isAmount || !wrong.some(option => hasPhrase(section.instruction, option.label)))) return true
  // A question may name its choices, as in “Which is wider, f/4 or f/8?”
  if (hasPhrase(section.predictionQuestion, correct.label) &&
    !wrong.some(option => hasPhrase(section.predictionQuestion, option.label))) return true
  // Catch a sentence that states a longer answer in a different word order.
  const answer = keywords(correct.label)
  if (answer.length < 4) return false
  return section.instruction.split(/[.!?।]+\s/).some(sentence => {
    const said = new Set(keywords(sentence))
    const covers = (label: string) => keywords(label).every(word => said.has(word))
    return covers(correct.label) && !wrong.some(option => covers(option.label))
  })
}

const numbers = (text: string) => (text.replace(/(\d),(?=\d)/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).filter(value => Number(value) >= 10)

/** Catches a question that repeats the lesson's worked example, such as “₹121” answered by “121 rupees”. */
export function repeatsExample(section: Pick<ExpandedSection, 'instruction' | 'options' | 'correctOptionId'>): boolean {
  const correct = section.options.find(option => option.id === section.correctOptionId)
  const wrong = new Set(section.options.filter(option => option !== correct).flatMap(option => numbers(option.label)))
  const telling = numbers(correct?.label ?? '').filter(value => !wrong.has(value))
  const said = new Set(numbers(section.instruction))
  return telling.length > 0 && telling.every(value => said.has(value))
}

export function hintGivesAnswer(hint: string, answer: string) {
  if (hasPhrase(hint, answer)) return true
  const numeric = answer.trim().match(/^(?:₹|[$])?([0-9,.]+)(?:\s*[\p{L}\p{M}%/]+)?$/u)
  return !!numeric && hasPhrase(hint.replace(/,/g, ''), numeric[1].replace(/,/g, ''))
}

/** Splits text at sentence ends so each part fits one narration request. */
export function speechParts(text: string, limit: number): string[] {
  const parts: string[] = []
  for (const sentence of text.trim().split(/(?<=[.!?।])\s+/)) {
    // A single sentence over the limit is split between words.
    for (const piece of sentence.length > limit ? sentence.split(/\s+/) : [sentence]) {
      const joined = parts.length ? `${parts.at(-1)} ${piece}` : piece
      if (parts.length && joined.length <= limit) parts[parts.length - 1] = joined
      else if (piece) parts.push(piece.slice(0, limit))
    }
  }
  return parts
}
