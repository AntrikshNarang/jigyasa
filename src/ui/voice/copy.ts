import { CONTENT_LANGUAGES, type SarvamSpeechLanguageCode } from '../../learning/contracts/languages'
import type { RecordingError } from './recorder'

type Problem = RecordingError | 'silent' | 'limit' | 'signed_out' | 'paused' | 'unavailable'

export interface SpokenLanguageOption {
  code: SarvamSpeechLanguageCode
  label: string
}

/** All 11 Sarvam Saaras v4 / Bulbul v4 Flash Indian languages (deduplicating Hinglish which shares hi-IN + Auto codemix). */
export const SPOKEN_LANGUAGE_OPTIONS: readonly SpokenLanguageOption[] = CONTENT_LANGUAGES
  .filter(lang => lang.code !== 'hinglish')
  .map(lang => ({
    code: lang.sarvamCode,
    label:
      lang.code === 'en'
        ? 'English'
        : lang.code === 'hi'
          ? 'हिन्दी (Hindi)'
          : `${lang.nativeLabel} (${lang.englishLabel})`,
  }))

export function formatDetectedSpeechLanguage(code: string | null | undefined): string {
  if (!code || code === 'unknown') return ''
  if (code === 'codemix') return 'Hinglish'
  const match = CONTENT_LANGUAGES.find(lang => lang.code !== 'hinglish' && lang.sarvamCode === code)
  return match ? match.nativeLabel : code
}

/** Picks the right Sarvam TTS language code for a reply by checking non-Latin Indian scripts first. */
export function detectTtsLanguageForText(
  text: string,
  fallback: SarvamSpeechLanguageCode = 'en-IN',
): SarvamSpeechLanguageCode {
  // If fallback is Marathi (shares Devanagari with Hindi), keep mr-IN when text contains Devanagari.
  if (fallback === 'mr-IN' && /\p{Script=Devanagari}/u.test(text)) return 'mr-IN'
  for (const lang of CONTENT_LANGUAGES) {
    if (lang.scriptRegex && lang.code !== 'mr' && lang.scriptRegex.test(text)) {
      return lang.sarvamCode
    }
  }
  return fallback
}

const en = {
  speak: 'Speak',
  finish: 'Done',
  cancel: 'Cancel',
  spokenLanguage: 'Language you’ll speak',
  auto: 'Auto',
  permission: 'Allow the microphone in your browser…',
  listening: 'Listening',
  transcribing: 'Transcribing…',
  signIn: 'Sign in to ask by voice. Typing and guided examples still work.',
  readWith: 'Read replies with',
  aiVoice: 'AI voice',
  deviceVoice: 'Device voice',
  loadingVoice: 'Preparing the AI voice…',
  speaking: 'Speaking',
  switchedVoice: 'The AI voice isn’t available right now. Listen will use your device’s voice.',
  noVoice: 'No matching voice on this device. You can still read the reply.',
  problems: {
    unsupported: 'This browser can’t record audio. Type your question instead.',
    blocked: 'The microphone is blocked. Allow it in your browser settings, or type your question.',
    no_microphone: 'No microphone found. Connect one, or type your question.',
    too_short: 'That was too short. Try again, or type your question.',
    failed: 'Recording didn’t work. Try again, or type your question.',
    silent: 'No speech was heard. Try again, or type your question.',
    limit: 'You’ve reached the voice limit for now. You can still type a question.',
    signed_out: 'Your session has ended. Sign in again to use voice.',
    paused: 'Voice questions are paused right now. You can still type a question.',
    unavailable: 'We couldn’t turn that into text. Try again, or type your question.',
  } satisfies Record<Problem, string>,
}

const hi: typeof en = {
  speak: 'बोलें',
  finish: 'हो गया',
  cancel: 'रद्द करें',
  spokenLanguage: 'आप किस भाषा में बोलेंगे',
  auto: 'अपने-आप',
  permission: 'ब्राउज़र में माइक्रोफ़ोन की अनुमति दें…',
  listening: 'सुन रहे हैं',
  transcribing: 'लिखा जा रहा है…',
  signIn: 'बोलकर पूछने के लिए साइन इन करें। लिखकर पूछना और गाइडेड उदाहरण चलते रहेंगे।',
  readWith: 'जवाब किस आवाज़ में सुनें',
  aiVoice: 'AI आवाज़',
  deviceVoice: 'डिवाइस की आवाज़',
  loadingVoice: 'AI आवाज़ तैयार हो रही है…',
  speaking: 'बोला जा रहा है',
  switchedVoice: 'AI आवाज़ अभी उपलब्ध नहीं है। “सुनें” दबाने पर आपके डिवाइस की आवाज़ चलेगी।',
  noVoice: 'इस डिवाइस पर इस भाषा की आवाज़ नहीं है। आप जवाब पढ़ सकते हैं।',
  problems: {
    unsupported: 'इस ब्राउज़र में रिकॉर्डिंग नहीं हो सकती। अपना सवाल लिखकर पूछें।',
    blocked: 'माइक्रोफ़ोन बंद है। ब्राउज़र सेटिंग में अनुमति दें या सवाल लिखें।',
    no_microphone: 'माइक्रोफ़ोन नहीं मिला। माइक्रोफ़ोन जोड़ें या सवाल लिखें।',
    too_short: 'रिकॉर्डिंग बहुत छोटी थी। फिर से बोलें या सवाल लिखें।',
    failed: 'रिकॉर्डिंग नहीं हो पाई। फिर से कोशिश करें या सवाल लिखें।',
    silent: 'कोई आवाज़ सुनाई नहीं दी। फिर से बोलें या सवाल लिखें।',
    limit: 'अभी के लिए बोलकर पूछने की सीमा पूरी हो गई है। आप सवाल लिख सकते हैं।',
    signed_out: 'आपका सेशन खत्म हो गया है। बोलकर पूछने के लिए फिर से साइन इन करें।',
    paused: 'बोलकर पूछना अभी बंद है। आप सवाल लिख सकते हैं।',
    unavailable: 'आपकी बात लिखी नहीं जा सकी। फिर से बोलें या सवाल लिखें।',
  },
}

export const VOICE_COPY = { en, hi }
export type VoiceProblem = Problem
