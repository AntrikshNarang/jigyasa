import { z } from 'zod'
import type { Locale } from './common.ts'

export const CONTENT_LANGUAGE_CODES = [
  'en',
  'hi',
  'hinglish',
  'bn',
  'gu',
  'kn',
  'ml',
  'mr',
  'od',
  'pa',
  'ta',
  'te',
] as const

export const ContentLanguageSchema = z.enum(CONTENT_LANGUAGE_CODES)
export type ContentLanguage = z.infer<typeof ContentLanguageSchema>

export const SARVAM_SPEECH_LANGUAGE_CODES = [
  'en-IN',
  'hi-IN',
  'bn-IN',
  'gu-IN',
  'kn-IN',
  'ml-IN',
  'mr-IN',
  'od-IN',
  'pa-IN',
  'ta-IN',
  'te-IN',
] as const

export type SarvamSpeechLanguageCode = (typeof SARVAM_SPEECH_LANGUAGE_CODES)[number]

export interface ContentLanguageMeta {
  code: ContentLanguage
  nativeLabel: string
  englishLabel: string
  /** HTML `lang` BCP-47 attribute (uses `or-IN` for Odia per BCP-47). */
  bcp47: string
  /** Sarvam Bulbul/Saaras/Mayura API language code (uses `od-IN` for Odia). */
  sarvamCode: SarvamSpeechLanguageCode
  /** Unicode script regex for non-Latin Indian languages (`null` for Latin en/hinglish). */
  scriptRegex: RegExp | null
  scriptName: string
  /** Optional Google Font family lazy-loaded ONLY when rendering content in this script. */
  googleFontFamily: string | null
}

export const CONTENT_LANGUAGES: readonly ContentLanguageMeta[] = [
  {
    code: 'en',
    nativeLabel: 'English',
    englishLabel: 'English',
    bcp47: 'en',
    sarvamCode: 'en-IN',
    scriptRegex: null,
    scriptName: 'Latin',
    googleFontFamily: null,
  },
  {
    code: 'hi',
    nativeLabel: 'हिन्दी',
    englishLabel: 'Hindi',
    bcp47: 'hi',
    sarvamCode: 'hi-IN',
    scriptRegex: /\p{Script=Devanagari}/u,
    scriptName: 'Devanagari',
    googleFontFamily: null, // Self-hosted Noto Sans Devanagari in globals.css
  },
  {
    code: 'hinglish',
    nativeLabel: 'Hinglish',
    englishLabel: 'Hinglish',
    bcp47: 'en-IN',
    sarvamCode: 'hi-IN',
    scriptRegex: null,
    scriptName: 'Roman Hinglish',
    googleFontFamily: null,
  },
  {
    code: 'bn',
    nativeLabel: 'বাংলা',
    englishLabel: 'Bengali',
    bcp47: 'bn-IN',
    sarvamCode: 'bn-IN',
    scriptRegex: /\p{Script=Bengali}/u,
    scriptName: 'Bengali',
    googleFontFamily: 'Noto+Sans+Bengali:wght@400;500;600;700',
  },
  {
    code: 'gu',
    nativeLabel: 'ગુજરાતી',
    englishLabel: 'Gujarati',
    bcp47: 'gu-IN',
    sarvamCode: 'gu-IN',
    scriptRegex: /\p{Script=Gujarati}/u,
    scriptName: 'Gujarati',
    googleFontFamily: 'Noto+Sans+Gujarati:wght@400;500;600;700',
  },
  {
    code: 'kn',
    nativeLabel: 'ಕನ್ನಡ',
    englishLabel: 'Kannada',
    bcp47: 'kn-IN',
    sarvamCode: 'kn-IN',
    scriptRegex: /\p{Script=Kannada}/u,
    scriptName: 'Kannada',
    googleFontFamily: 'Noto+Sans+Kannada:wght@400;500;600;700',
  },
  {
    code: 'ml',
    nativeLabel: 'മലയാളം',
    englishLabel: 'Malayalam',
    bcp47: 'ml-IN',
    sarvamCode: 'ml-IN',
    scriptRegex: /\p{Script=Malayalam}/u,
    scriptName: 'Malayalam',
    googleFontFamily: 'Noto+Sans+Malayalam:wght@400;500;600;700',
  },
  {
    code: 'mr',
    nativeLabel: 'मराठी',
    englishLabel: 'Marathi',
    bcp47: 'mr-IN',
    sarvamCode: 'mr-IN',
    scriptRegex: /\p{Script=Devanagari}/u,
    scriptName: 'Devanagari',
    googleFontFamily: null, // Shares self-hosted Devanagari font
  },
  {
    code: 'od',
    nativeLabel: 'ଓଡ଼ିଆ',
    englishLabel: 'Odia',
    bcp47: 'or-IN',
    sarvamCode: 'od-IN',
    scriptRegex: /\p{Script=Oriya}/u,
    scriptName: 'Oriya',
    googleFontFamily: 'Noto+Sans+Oriya:wght@400;500;600;700',
  },
  {
    code: 'pa',
    nativeLabel: 'ਪੰਜਾਬੀ',
    englishLabel: 'Punjabi',
    bcp47: 'pa-IN',
    sarvamCode: 'pa-IN',
    scriptRegex: /\p{Script=Gurmukhi}/u,
    scriptName: 'Gurmukhi',
    googleFontFamily: 'Noto+Sans+Gurmukhi:wght@400;500;600;700',
  },
  {
    code: 'ta',
    nativeLabel: 'தமிழ்',
    englishLabel: 'Tamil',
    bcp47: 'ta-IN',
    sarvamCode: 'ta-IN',
    scriptRegex: /\p{Script=Tamil}/u,
    scriptName: 'Tamil',
    googleFontFamily: 'Noto+Sans+Tamil:wght@400;500;600;700',
  },
  {
    code: 'te',
    nativeLabel: 'తెలుగు',
    englishLabel: 'Telugu',
    bcp47: 'te-IN',
    sarvamCode: 'te-IN',
    scriptRegex: /\p{Script=Telugu}/u,
    scriptName: 'Telugu',
    googleFontFamily: 'Noto+Sans+Telugu:wght@400;500;600;700',
  },
] as const

const BY_CODE = new Map<ContentLanguage, ContentLanguageMeta>(
  CONTENT_LANGUAGES.map(item => [item.code, item]),
)

export function isContentLanguage(value: unknown): value is ContentLanguage {
  return typeof value === 'string' && BY_CODE.has(value as ContentLanguage)
}

export function getContentLanguage(code: ContentLanguage | undefined | null): ContentLanguageMeta {
  return (code && BY_CODE.get(code)) || CONTENT_LANGUAGES[0]
}

/** UI chrome stays strictly English or Hindi (`Locale`), decoupled from the 12 content languages. */
export function toUiLocale(code: ContentLanguage | undefined | null): Locale {
  return code === 'hi' ? 'hi' : 'en'
}

export function formatContentLanguageLabel(code: ContentLanguage | undefined | null): string {
  const meta = getContentLanguage(code)
  if (meta.code === 'en' || meta.code === 'hinglish') return meta.nativeLabel
  if (meta.code === 'hi') return meta.nativeLabel
  return `${meta.nativeLabel} (${meta.englishLabel})`
}
