import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ExpandedSection } from '../src/learning/contracts/course.ts'
import { CONTENT_LANGUAGES, formatContentLanguageLabel, toUiLocale } from '../src/learning/contracts/languages.ts'
import { buildOutline, isInContentLanguage } from '../src/learning/planner.ts'
import {
  applySectionTranslationOverlay,
  detectSourceSarvamCode,
} from '../src/server/sarvam/translate-course.ts'

describe('12-language support & Unicode script verification', () => {
  it('registers all 12 Indian/English content languages while keeping UI chrome strictly EN/HI', () => {
    expect(CONTENT_LANGUAGES).toHaveLength(12)
    expect(toUiLocale('hi')).toBe('hi')
    expect(toUiLocale('ta')).toBe('en')
    expect(toUiLocale('bn')).toBe('en')
    expect(toUiLocale('hinglish')).toBe('en')
    expect(formatContentLanguageLabel('ta')).toContain('தமிழ்')
  })

  it('validates all 10+ Indian scripts via isInContentLanguage and buildOutline', () => {
    expect(isInContentLanguage('DNS என்றால் என்ன மற்றும் அது எவ்வாறு செயல்படுகிறது', 'ta')).toBe(true)
    expect(isInContentLanguage('DNS resolution fundamentals in English only', 'ta')).toBe(false)
    expect(isInContentLanguage('ক্যাশিং কীভাবে কাজ করে এবং CDN কী', 'bn')).toBe(true)
    expect(isInContentLanguage('డిఎన్ఎస్ మరియు సిడిఎన్ ఎలా పనిచేస్తాయి', 'te')).toBe(true)
    expect(isInContentLanguage('क्वाड्रॅटिक समीकरणे कशी सोडवायची', 'mr')).toBe(true)
    expect(isInContentLanguage('બેઝ પ્રમેય અને સંભાવના મૂળભૂત બાબતો', 'gu')).toBe(true)
    expect(isInContentLanguage('ಬೈನರಿ ಸರ್ಚ್ ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ', 'kn')).toBe(true)
    expect(isInContentLanguage('ഡാറ്റാബേസ് ഇൻഡെക്സിംഗ് എങ്ങനെ പ്രവർത്തിക്കുന്നു', 'ml')).toBe(true)
    expect(isInContentLanguage('ਕੈਸ਼ਿੰਗ ਕਿਵੇਂ ਕੰਮ ਕਰਦੀ ਹੈ', 'pa')).toBe(true)
    expect(isInContentLanguage('ଡିଏନଏସ କିପରି କାମ କରେ', 'od')).toBe(true)

    const tamilOutline = buildOutline(
      [
        { title: 'DNS அடிப்படைகள்', optional: false, exerciseType: 'concept_check' },
        { title: 'TLS பாதுகாப்பு', optional: false, exerciseType: 'concept_check' },
        { title: 'CDN கேஷிங்', optional: false, exerciseType: 'prediction_mcq' },
      ],
      20,
      'en',
      '',
      { contentLanguage: 'ta' },
    )
    expect(tamilOutline).not.toBeNull()
    expect(tamilOutline?.length).toBe(3)
  })

  it('detects explicit Sarvam source language codes cleanly without emitting auto', () => {
    expect(detectSourceSarvamCode(['How DNS and TLS work together'])).toBe('en-IN')
    expect(detectSourceSarvamCode(['लोड बैलेंसिंग कैसे काम करता है'])).toBe('hi-IN')
    expect(detectSourceSarvamCode(['DNS என்றால் என்ன மற்றும் எப்படி வேலை செய்யும்'])).toBe('ta-IN')
    expect(detectSourceSarvamCode(['ক্যাশিং কীভাবে কাজ করে'])).toBe('bn-IN')
    expect(detectSourceSarvamCode(['द्विघात समीकरणे कशी सोडवायची'], 'mr')).toBe('mr-IN')
    expect(detectSourceSarvamCode(['Server A down ho gaya'], 'hinglish')).toBe('en-IN')
  })
})

describe('Linked lazy translation overlay invariants & migration 0008 RLS', () => {
  it('merges translated prose without mutating IDs, answer keys, visual inputs, flow edges, or KaTeX', () => {
    const canonical: ExpandedSection = {
      objectiveId: 'section-1',
      locale: 'en',
      title: 'DNS resolution fundamentals',
      instruction: 'A browser sends a DNS query to a resolver.',
      activityId: 'concept-check',
      visual: { skillId: 'motion', input: { speed: 10, time: 3 } },
      flow: {
        nodes: [
          { id: 'browser', kind: 'client', label: 'Browser', detail: 'Sends query' },
          { id: 'dns', kind: 'service', label: 'DNS Resolver', detail: 'Returns IP' },
          { id: 'edge', kind: 'cache', label: 'CDN Edge', detail: 'Serves asset' },
        ],
        edges: [
          { from: 'browser', to: 'dns', label: 'lookup', animated: true },
          { from: 'browser', to: 'edge', label: 'https', animated: true },
        ],
        steps: [
          { activeNodeId: 'browser', caption: 'Browser asks DNS' },
          { activeNodeId: 'dns', caption: 'DNS returns edge IP' },
        ],
      },
      equationSteps: [
        { operationLabel: 'Compute latency', expressionLatex: 'T = 45 + 150 = 195\\text{ ms}', explanation: 'Sum hops.' },
        { operationLabel: 'Compare origin', expressionLatex: '195 < 420', explanation: 'Edge is faster.' },
      ],
      formatLabel: 'Lesson, interactive flow and question',
      predictionQuestion: 'Which server does the browser contact first?',
      options: [
        { id: 'option-1', label: 'Origin' },
        { id: 'option-2', label: '203.0.113.5' },
      ],
      correctOptionId: 'option-2',
      hints: ['Follow the DNS IP first.'],
      explanation: 'The browser connects to 203.0.113.5.',
    }

    const merged = applySectionTranslationOverlay(canonical, {
      title: 'DNS அடிப்படைகள்',
      instruction: 'உலாவி DNS வினவலை அனுப்புகிறது.',
      formatLabel: 'பாடம் மற்றும் கேள்வி',
      predictionQuestion: 'உலாவி முதலில் எந்த சர்வரைத் தொடர்பு கொள்ளும்?',
      optionLabels: [
        { id: 'option-1', label: 'மூல சர்வர்' },
        { id: 'option-2', label: '203.0.113.5' },
      ],
      hints: ['முதலில் DNS IP முகவரியைப் பார்க்கவும்.'],
      explanation: 'உலாவி 203.0.113.5 உடன் இணைகிறது.',
      flowNodes: [
        { id: 'browser', label: 'உலாவி', detail: 'வினவல் அனுப்பும்' },
        { id: 'dns', label: 'DNS', detail: 'IP வழங்கும்' },
        { id: 'edge', label: 'CDN எட்ஜ்', detail: 'கோப்பை வழங்கும்' },
      ],
      flowStepCaptions: ['உலாவி DNS-ஐ கேட்கிறது', 'DNS IP முகவரியை வழங்குகிறது'],
      equationStepsText: [
        { operationLabel: 'தாமதம் கணக்கிடு', explanation: 'மொத்த நேரம்.' },
        { operationLabel: 'ஒப்பிடு', explanation: 'எட்ஜ் வேகமானது.' },
      ],
    })

    // Prose is translated
    expect(merged.title).toBe('DNS அடிப்படைகள்')
    expect(merged.options[0].label).toBe('மூல சர்வர்')
    expect(merged.flow?.nodes[0].label).toBe('உலாவி')
    expect(merged.equationSteps?.[0].operationLabel).toBe('தாமதம் கணக்கிடு')

    // Structural invariants NEVER drift
    expect(merged.objectiveId).toBe('section-1')
    expect(merged.correctOptionId).toBe('option-2')
    expect(merged.options.map(o => o.id)).toEqual(['option-1', 'option-2'])
    expect(merged.visual).toEqual(canonical.visual)
    expect(merged.flow?.edges).toEqual(canonical.flow?.edges)
    expect(merged.flow?.nodes.map(n => [n.id, n.kind])).toEqual([
      ['browser', 'client'],
      ['dns', 'service'],
      ['edge', 'cache'],
    ])
    expect(merged.equationSteps?.map(s => s.expressionLatex)).toEqual([
      'T = 45 + 150 = 195\\text{ ms}',
      '195 < 420',
    ])
  })

  it('enforces FORCE RLS and server-only writes in migration 0008 + complete rollback', () => {
    const mig = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/202612290008_multilingual_courses_and_translations.sql'),
      'utf8',
    )
    const rb = readFileSync(
      resolve(process.cwd(), 'supabase/rollbacks/202612290008_rollback.sql'),
      'utf8',
    )
    expect(mig).toContain('alter table public.course_translations force row level security;')
    expect(mig).toContain('alter table public.course_section_translations force row level security;')
    expect(mig).toContain('create or replace function public.get_course_available_languages')
    expect(mig).toContain("'course_translate'")
    expect(mig).toContain("'section_translate'")
    expect(rb).toContain('drop table if exists public.course_section_translations;')
    expect(rb).toContain('drop table if exists public.course_translations;')
  })
})
