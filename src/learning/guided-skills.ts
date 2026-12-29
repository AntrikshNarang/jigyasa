// Deterministic bilingual content & grading definitions for multi-domain interactive guided lessons
// (Maths: Visual Fractions, Physics: Speed & Motion) — zero paid calls to explore, build, or check!

import type { BilingualText } from './contracts/common.ts'
import { computeEquivalentFraction, computeMotion } from './skills/calculators.ts'

export type GuidedSkillKind = 'fractions' | 'motion'

export interface GuidedSkillOption {
  id: string
  label: BilingualText
}

export interface GuidedSkillPrediction {
  question: BilingualText
  options: readonly [GuidedSkillOption, GuidedSkillOption, GuidedSkillOption]
  correct: string
  explanation: BilingualText
}

export interface FractionStepConfig {
  kind: 'fractions'
  numerator: number
  denominator: number
  initialSplitFactor: number
  /** Step 1: explore splits; Step 2: shade target pieces to match; Step 3: compare & predict. */
  interaction: 'explore_splits' | 'shade_match' | 'compare_predict'
  initialGuess: number
  /** Fixed split factor for build/compare steps (locked so the challenge stays crisp). */
  lockedSplitFactor?: number
  /** Highlighted comparison fraction shown after prediction is graded (e.g. 10/12 vs 9/12). */
  revealGuess?: number
}

export interface MotionStepConfig {
  kind: 'motion'
  initialSpeed: number
  initialUnit: 'm/s' | 'km/h'
  initialDurationSeconds: number
  /** Step 1: run & explore; Step 2: build exact target distance in km/h; Step 3: predict distance. */
  interaction: 'explore_run' | 'hit_target' | 'predict_distance'
  targetDistanceMeters?: number
  lockUnit?: 'm/s' | 'km/h'
  /** Verification speed/time animated automatically once the learner submits a prediction. */
  verifyRun?: { speed: number; unit: 'm/s' | 'km/h'; durationSeconds: number }
}

export type GuidedStepConfig = FractionStepConfig | MotionStepConfig

export interface GuidedSkillStep {
  id: string
  mode: 'learn' | 'draw' | 'test'
  modeLabel: BilingualText
  title: BilingualText
  instruction: BilingualText
  explorePrompt?: BilingualText
  hint: BilingualText
  secondHint?: BilingualText
  config: GuidedStepConfig
  /** Present on predict steps (Step 1 & Step 3); Step 2 completes directly via hands-on build verification! */
  prediction?: GuidedSkillPrediction
}

export interface GuidedSkillLesson {
  id: 'fractions-visual' | 'motion-speed'
  revision: number
  courseId: string
  courseRevision: number
  kind: GuidedSkillKind
  estimatedMinutes: number
  title: BilingualText
  goal: BilingualText
  howItWorks: BilingualText
  summaryText: BilingualText
  steps: readonly GuidedSkillStep[]
}

export const GUIDED_SKILL_LESSONS: readonly GuidedSkillLesson[] = [
  {
    id: 'fractions-visual',
    revision: 1,
    courseId: 'maths-fractions',
    courseRevision: 1,
    kind: 'fractions',
    estimatedMinutes: 8,
    title: {
      en: 'Equivalent fractions & visual comparison',
      hi: 'समतुल्य भिन्न और दृश्य तुलना',
    },
    goal: {
      en: 'Split visual bars to see why equivalent fractions cover the exact same length, build 2/3 in sixths, and compare 3/4 against twelfths.',
      hi: 'पट्टियों को छोटे टुकड़ों में बाँटकर देखें कि समतुल्य भिन्न बराबर लंबाई क्यों घेरते हैं, 2/3 को छठवें भागों में बनाएँ और 3/4 की तुलना करें।',
    },
    howItWorks: {
      en: 'Multiplying both the numerator and denominator by the same whole number cuts each shaded piece into smaller equal parts without changing the total shaded length.',
      hi: 'अंश और हर दोनों को एक ही संख्या से गुणा करने पर हर रंगा हिस्सा छोटे बराबर टुकड़ों में बँट जाता है, लेकिन कुल रंगी हुई लंबाई बिल्कुल नहीं बदलती।',
    },
    summaryText: {
      en: 'You split fraction bars, built an exact equivalent strip with zero gap, and compared unlike denominators visually.',
      hi: 'आपने भिन्न पट्टियाँ बाँटीं, बिना अंतर के समतुल्य भिन्न बनाया और अलग हर वाले भिन्नों की सटीक तुलना की।',
    },
    steps: [
      {
        id: 'explore-halves',
        mode: 'learn',
        modeLabel: { en: 'Explore', hi: 'खोजें' },
        title: {
          en: 'Split 1/2 into finer pieces',
          hi: '1/2 को छोटे टुकड़ों में बाँटें',
        },
        instruction: {
          en: 'Click ×2, ×3, or ×4 below the strip to cut each half into smaller pieces. Watch the dashed vertical guide line.',
          hi: 'पट्टी के नीचे ×2, ×3 या ×4 दबाकर हर आधे भाग को छोटे टुकड़ों में बाँटें। सीधी डैश रेखा पर ध्यान दें।',
        },
        explorePrompt: {
          en: 'Try slicing the bottom bar with ×2, ×3, or ×4, then predict what happens to the total shaded length.',
          hi: 'नीचे की पट्टी को ×2, ×3 या ×4 में बाँटकर देखें, फिर कुल रंगी लंबाई का अनुमान लगाएँ।',
        },
        hint: {
          en: 'Compare where the shaded color stops on the top bar (1/2) and the bottom bar against the dashed vertical line.',
          hi: 'ऊपर की पट्टी (1/2) और नीचे की पट्टी में रंगा हिस्सा डैश रेखा पर कहाँ रुकता है, तुलना करें।',
        },
        config: {
          kind: 'fractions',
          numerator: 1,
          denominator: 2,
          initialSplitFactor: 2,
          interaction: 'explore_splits',
          initialGuess: 2,
        },
        prediction: {
          question: {
            en: 'When you slice 1/2 with ×3 into sixths (3/6), what happens to the total shaded length?',
            hi: 'जब आप 1/2 को ×3 से छठवें हिस्सों (3/6) में बाँटते हैं, तो कुल रंगी हुई लंबाई का क्या होता है?',
          },
          options: [
            { id: 'same', label: { en: 'It stays the exact same length (1/2 = 3/6)', hi: 'लंबाई बिल्कुल वही रहती है (1/2 = 3/6)' } },
            { id: 'triple', label: { en: 'It becomes 3 times longer', hi: 'यह 3 गुना लंबी हो जाती है' } },
            { id: 'smaller', label: { en: 'It shrinks to one-third', hi: 'यह घटकर एक-तिहाई हो जाती है' } },
          ],
          correct: 'same',
          explanation: {
            en: 'Each piece is 3 times narrower, and you now have 3 times as many shaded pieces — so 3/6 reaches the exact same dashed guide line as 1/2.',
            hi: 'हर टुकड़ा 3 गुना छोटा हो जाता है और रंगे टुकड़ों की संख्या 3 गुना बढ़ जाती है — इसलिए 3/6 ठीक उसी डैश रेखा तक पहुँचता है जहाँ 1/2 रुकता है।',
          },
        },
      },
      {
        id: 'build-equivalent',
        mode: 'draw',
        modeLabel: { en: 'Build', hi: 'बनाएँ' },
        title: {
          en: 'Build 2/3 using sixths',
          hi: 'छठवें टुकड़ों से 2/3 बनाएँ',
        },
        instruction: {
          en: 'Tap pieces on the bottom 6-part bar (or use +1 / -1) until your shaded length aligns flush with 2/3, then press Check strip.',
          hi: 'नीचे की 6-टुकड़ों वाली पट्टी पर टैप करें (या +1 / -1 दबाएँ) जब तक रंगा हिस्सा 2/3 की सीध में न आ जाए, फिर “पट्टी जाँचें” दबाएँ।',
        },
        hint: {
          en: 'Each third was split into 2 sixths (×2). So 2 shaded thirds equal 2 × 2 = 4 sixths.',
          hi: 'हर एक-तिहाई को 2 टुकड़ों (×2) में बाँटा गया है। इसलिए 2 तिहाई के बराबर 2 × 2 = 4 छठवें टुकड़े होंगे।',
        },
        config: {
          kind: 'fractions',
          numerator: 2,
          denominator: 3,
          initialSplitFactor: 2,
          lockedSplitFactor: 2,
          interaction: 'shade_match',
          initialGuess: 1,
        },
      },
      {
        id: 'compare-fractions',
        mode: 'test',
        modeLabel: { en: 'Challenge', hi: 'चुनौती' },
        title: {
          en: 'Compare 3/4 using twelfths',
          hi: 'बारहवें हिस्सों से 3/4 की तुलना करें',
        },
        instruction: {
          en: 'Use the 12-piece bar to test how many twelfths match 3/4, then predict which option is strictly larger than 3/4.',
          hi: '12 टुकड़ों वाली पट्टी पर जाँचें कि कितने बारहवें हिस्से 3/4 के बराबर हैं, फिर अनुमान लगाएँ कौन-सा विकल्प 3/4 से बड़ा है।',
        },
        hint: {
          en: '4 × 3 = 12, so multiply the numerator by 3 as well: 3/4 = 9/12. Now compare 8/12, 9/12, and 10/12.',
          hi: '4 × 3 = 12, इसलिए अंश को भी 3 से गुणा करें: 3/4 = 9/12। अब 8/12, 9/12 और 10/12 की तुलना करें।',
        },
        config: {
          kind: 'fractions',
          numerator: 3,
          denominator: 4,
          initialSplitFactor: 3,
          lockedSplitFactor: 3,
          interaction: 'compare_predict',
          initialGuess: 6,
          revealGuess: 10,
        },
        prediction: {
          question: {
            en: 'Which fraction is strictly greater than 3/4?',
            hi: 'कौन-सा भिन्न 3/4 से ठीक बड़ा है?',
          },
          options: [
            { id: '8-12', label: { en: '8/12', hi: '8/12' } },
            { id: '9-12', label: { en: '9/12', hi: '9/12' } },
            { id: '10-12', label: { en: '10/12', hi: '10/12' } },
          ],
          correct: '10-12',
          explanation: {
            en: 'Converting to twelfths gives 3/4 = 9/12. That makes comparison effortless: 8/12 is 1 piece short, 9/12 is equal, and 10/12 goes 1 piece past 3/4.',
            hi: 'बारहवें हिस्सों में बदलने पर 3/4 = 9/12 बनता है। इसलिए 8/12 एक टुकड़ा कम है, 9/12 बराबर है, और 10/12 ठीक 1 टुकड़ा आगे निकलता है।',
          },
        },
      },
    ],
  },
  {
    id: 'motion-speed',
    revision: 1,
    courseId: 'physics-motion',
    courseRevision: 1,
    kind: 'motion',
    estimatedMinutes: 8,
    title: {
      en: 'Speed, unit conversion & motion',
      hi: 'चाल, इकाई रूपांतरण और गति',
    },
    goal: {
      en: 'Trace uniform motion on a live track, convert km/h into m/s to hit an exact 60 m target, and predict high-speed travel distance.',
      hi: 'लाइव ट्रैक पर एकसमान गति देखें, km/h को m/s में बदलकर ठीक 60 मीटर का लक्ष्य छुएँ, और तेज़ चाल की दूरी का अनुमान लगाएँ।',
    },
    howItWorks: {
      en: 'At constant speed, distance = speed × time (d = v × t). Because 1 km = 1000 m and 1 hour = 3600 s, divide km/h by 3.6 to get m/s.',
      hi: 'एकसमान चाल में दूरी = चाल × समय (d = v × t) होती है। चूँकि 1 किमी = 1000 मीटर और 1 घंटा = 3600 सेकंड, इसलिए km/h को 3.6 से भाग देने पर m/s मिलता है।',
    },
    summaryText: {
      en: 'You traced constant-speed distance dots, converted km/h to m/s to hit a live 60 m target, and predicted train distance accurately.',
      hi: 'आपने एकसमान गति के बिंदु देखे, km/h को m/s में बदलकर 60 मीटर का लक्ष्य पूरा किया और ट्रेन की दूरी का सही अनुमान लगाया।',
    },
    steps: [
      {
        id: 'explore-speed',
        mode: 'learn',
        modeLabel: { en: 'Explore', hi: 'खोजें' },
        title: {
          en: 'Watch distance grow every second',
          hi: 'हर सेकंड दूरी कैसे बढ़ती है देखें',
        },
        instruction: {
          en: 'Press Run car to watch each 1-second dot appear on the track. Try changing the Speed slider, then answer the prediction.',
          hi: '“कार चलाएँ” दबाकर देखें कि हर 1 सेकंड में बिंदु कहाँ बनता है। चाल का स्लाइडर बदलकर देखें और फिर अनुमान लगाएँ।',
        },
        hint: {
          en: 'In d = v × t, if time stays 5 s and speed doubles from 8 m/s to 16 m/s, distance doubles too (16 × 5).',
          hi: 'दूरी = चाल × समय में अगर समय 5 सेकंड रहे और चाल 8 m/s से दोगुनी होकर 16 m/s हो जाए, तो दूरी भी दोगुनी (16 × 5) हो जाती है।',
        },
        config: {
          kind: 'motion',
          initialSpeed: 8,
          initialUnit: 'm/s',
          initialDurationSeconds: 5,
          interaction: 'explore_run',
          verifyRun: { speed: 16, unit: 'm/s', durationSeconds: 5 },
        },
        prediction: {
          question: {
            en: 'At 8 m/s the car covers 40 m in 5 s. If speed doubles to 16 m/s for the same 5 s, how far does it go?',
            hi: '8 m/s पर कार 5 सेकंड में 40 मीटर चलती है। अगर चाल दोगुनी (16 m/s) हो जाए, तो उसी 5 सेकंड में वह कितनी दूर जाएगी?',
          },
          options: [
            { id: '40m', label: { en: '40 m', hi: '40 मीटर' } },
            { id: '80m', label: { en: '80 m', hi: '80 मीटर' } },
            { id: '21m', label: { en: '21 m', hi: '21 मीटर' } },
          ],
          correct: '80m',
          explanation: {
            en: 'Distance scales directly with speed: 16 m/s × 5 s = 80 m — exactly twice 40 m.',
            hi: 'दूरी चाल के सीधे अनुपात में बढ़ती है: 16 m/s × 5 s = 80 मीटर — यानी 40 मीटर का ठीक दोगुना।',
          },
        },
      },
      {
        id: 'build-target-run',
        mode: 'draw',
        modeLabel: { en: 'Build', hi: 'बनाएँ' },
        title: {
          en: 'Convert km/h to hit the 60 m flag',
          hi: 'km/h बदलकर 60 मीटर का झंडा छुएँ',
        },
        instruction: {
          en: 'Speed is shown in km/h. Adjust Speed (km/h) and Time (s) so the car lands exactly on the 60 m flag, then press Test run.',
          hi: 'चाल km/h में दी गई है। चाल (km/h) और समय (s) को ऐसे सेट करें कि कार ठीक 60 मीटर के झंडे पर रुके, फिर “परीक्षण चलाएँ” दबाएँ।',
        },
        hint: {
          en: 'Divide km/h by 3.6 to get m/s! For example: 36 km/h = 10 m/s, so 10 m/s × 6 s = 60 m (or 54 km/h × 4 s, or 72 km/h × 3 s).',
          hi: 'km/h को 3.6 से भाग दें तो m/s मिलता है! जैसे 36 km/h = 10 m/s, और 10 m/s × 6 s = 60 मीटर (या 54 km/h × 4 s)।',
        },
        config: {
          kind: 'motion',
          initialSpeed: 36,
          initialUnit: 'km/h',
          initialDurationSeconds: 3,
          lockUnit: 'km/h',
          targetDistanceMeters: 60,
          interaction: 'hit_target',
        },
      },
      {
        id: 'convert-predict',
        mode: 'test',
        modeLabel: { en: 'Challenge', hi: 'चुनौती' },
        title: {
          en: 'Predict a 72 km/h train run',
          hi: '72 km/h ट्रेन की दूरी का अनुमान लगाएँ',
        },
        instruction: {
          en: 'Inspect the 72 km/h speedometer (you can toggle m/s to check the conversion rule), then predict how far the train travels in 5 seconds.',
          hi: '72 km/h स्पीडोमीटर देखें (नियम समझने के लिए m/s स्विच देख सकते हैं), फिर अनुमान लगाएँ कि ट्रेन 5 सेकंड में कितने मीटर चलेगी।',
        },
        hint: {
          en: 'Never multiply km/h directly by seconds! First convert 72 km/h ÷ 3.6 = 20 m/s, then multiply by 5 s.',
          hi: 'km/h को सीधे सेकंड से गुणा न करें! पहले 72 km/h ÷ 3.6 = 20 m/s निकालें, फिर 5 सेकंड से गुणा करें।',
        },
        config: {
          kind: 'motion',
          initialSpeed: 72,
          initialUnit: 'km/h',
          initialDurationSeconds: 5,
          interaction: 'predict_distance',
          verifyRun: { speed: 72, unit: 'km/h', durationSeconds: 5 },
        },
        prediction: {
          question: {
            en: 'A train moves at a steady 72 km/h. How many meters does it travel in 5 seconds?',
            hi: 'एक ट्रेन लगातार 72 km/h की चाल से चलती है। वह 5 सेकंड में कितने मीटर दूरी तय करेगी?',
          },
          options: [
            { id: '360m', label: { en: '360 m', hi: '360 मीटर' } },
            { id: '100m', label: { en: '100 m', hi: '100 मीटर' } },
            { id: '36m', label: { en: '36 m', hi: '36 मीटर' } },
          ],
          correct: '100m',
          explanation: {
            en: 'First convert units: 72 km/h ÷ 3.6 = 20 m/s. Over 5 seconds, 20 m/s × 5 s = 100 m.',
            hi: 'पहले इकाई बदलें: 72 km/h ÷ 3.6 = 20 m/s। फिर 5 सेकंड में 20 m/s × 5 s = 100 मीटर।',
          },
        },
      },
    ],
  },
] as const

export function getGuidedSkillLesson(lessonId: string): GuidedSkillLesson | null {
  return GUIDED_SKILL_LESSONS.find(l => l.id === lessonId) ?? null
}

/** Deterministic grader for Fraction Build step (`shade_match`). */
export function gradeFractionBuild(
  numerator: number,
  denominator: number,
  splitFactor: number,
  shadedPieces: number,
): { passed: boolean; delta: number; targetNumerator: number; targetDenominator: number } {
  const res = computeEquivalentFraction({ numerator, denominator, splitFactor })
  const delta = shadedPieces - res.targetNumerator
  return {
    passed: delta === 0,
    delta,
    targetNumerator: res.targetNumerator,
    targetDenominator: res.targetDenominator,
  }
}

/** Deterministic grader for Motion Target Build step (`hit_target`). */
export function gradeMotionTarget(
  speed: number,
  unit: 'm/s' | 'km/h',
  durationSeconds: number,
  targetDistanceMeters: number,
): { passed: boolean; distanceMeters: number; speedMs: number; deltaMeters: number } {
  const res = computeMotion({ speed, unit, durationSeconds })
  const deltaMeters = Math.round((res.distanceMeters - targetDistanceMeters) * 10) / 10
  return {
    passed: Math.abs(deltaMeters) < 0.05,
    distanceMeters: res.distanceMeters,
    speedMs: res.speedMs,
    deltaMeters,
  }
}
