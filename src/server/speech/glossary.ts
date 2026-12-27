import data from '../../content/glossary.json' with { type: 'json' }
import { GlossarySchema, type Glossary } from '../../learning/contracts/speech.ts'

const glossaries: readonly Glossary[] = [GlossarySchema.parse(data)]
const MAX_KEYTERMS = 10

export function glossaryForLesson(lessonId: string): Glossary | null {
  return glossaries.find(g => g.terms.some(term => term.lessonIds.includes(lessonId))) ?? null
}

/**
 * Picks a short recognition list. Focus terms (visible nodes, current objective) come first.
 * Only reviewed glossary terms are ever returned, so learner text cannot reach the provider here.
 */
export function selectKeyterms(glossary: Glossary, lessonId: string, focus: readonly string[] = []): string[] {
  const wanted = new Set(focus.map(term => term.trim().toLowerCase()))
  const terms = glossary.terms.filter(term => term.lessonIds.includes(lessonId)).map(term => term.canonical)
  const isFocus = (term: string) => wanted.has(term.toLowerCase())
  return [...new Set([...terms.filter(isFocus), ...terms])].slice(0, MAX_KEYTERMS)
}

/** Finds reviewed terms in a transcript. The transcript itself is never changed. */
export function findTerms(glossary: Glossary, transcript: string): string[] {
  return glossary.terms
    .filter(term => [term.canonical, ...term.variants].some(form => containsPhrase(transcript, form)))
    .map(term => term.canonical)
}

function containsPhrase(text: string, phrase: string) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // \b ignores Devanagari, so check for neighbouring letters, vowel signs and digits instead.
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${escaped}(?![\\p{L}\\p{M}\\p{N}])`, 'iu').test(text)
}
