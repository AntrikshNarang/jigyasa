import type { Locale } from './contracts/common.ts'
import type { ExpandedSection, PlannedObjective } from './contracts/course.ts'
import { hasPhrase, knowsPrimer, sectionBudget } from './planner.ts'

type Card = [title: string, lesson: string, question: string, answer: string, distractor: string, hint: string, explanation: string]
type Topic = { terms: string[], en: Card[], hi: Card[] }

// Short, authored practice sets. Match only topics the set actually teaches.
const topics: Record<string, Topic> = {
  motion: {
    terms: ['physics', 'motion', 'constant speed', 'speed and distance', 'भौतिकी', 'गति', 'चाल'],
    en: [
      ['Speed', 'Speed measures distance travelled per unit of time.', 'Which unit measures speed?', 'm/s', 'm', 'Look for time as well as distance.', 'Metres per second tells you how far something travels each second.'],
      ['Distance at constant speed', 'At constant speed, multiply speed by elapsed time to find distance.', 'A cyclist travels at 4 m/s for 3 seconds. How far?', '12 m', '7 m', 'Count equal groups of four.', '4 × 3 = 12 metres.'],
      ['Travel time', 'Divide distance by constant speed to get travel time.', 'How long does 18 m take at 6 m/s?', '3 seconds', '108 seconds', 'How many groups of six fit?', '18 ÷ 6 = 3 seconds.'],
    ],
    hi: [
      ['चाल', 'चाल बताती है कि कोई चीज़ एक तय समय में कितनी दूर जाती है।', 'चाल किसमें मापते हैं?', 'm/s', 'm', 'दूरी और समय दोनों देखें।', 'm/s बताता है कि हर सेकंड कितने मीटर तय हुए।'],
      ['एकसमान चाल से दूरी', 'चाल एक जैसी रहे तो दूरी निकालने के लिए चाल को समय से गुणा करें।', 'साइकिल 4 m/s की चाल से 3 सेकंड चलती है। कितनी दूर जाएगी?', '12 m', '7 m', 'हर सेकंड की दूरी जोड़ें।', '4 × 3 = 12 मीटर।'],
      ['सफ़र का समय', 'चाल एक जैसी रहे तो दूरी को चाल से भाग दें।', '6 m/s की चाल से 18 m जाने में कितना समय लगेगा?', '3 सेकंड', '108 सेकंड', '18 में 6 कितनी बार आता है?', '18 ÷ 6 = 3 सेकंड।'],
    ],
  },
  chemistry: {
    terms: ['chemistry', 'chemical equations', 'balancing equations', 'रसायन विज्ञान', 'रासायनिक समीकरण'],
    en: [
      ['Atoms', 'A subscript counts atoms of the element just before it.', 'How many hydrogen atoms are in NH₃?', '3', '1', 'Look after H.', 'The subscript on H counts three hydrogen atoms.'],
      ['Counting molecules', 'A number in front multiplies every atom count in the formula.', 'How many oxygen atoms are in 2CO₂?', '4', '2', 'Count oxygen in both molecules.', 'Each molecule contributes two oxygen atoms, so the total is four.'],
      ['Balancing equations', 'Balance each element by changing coefficients while keeping formulas intact.', 'Is 2H₂ + O₂ → 2H₂O balanced?', 'Yes', 'No', 'Compare H and O separately.', 'Each side has four hydrogen and two oxygen atoms.'],
    ],
    hi: [
      ['परमाणु', 'किसी तत्व के ठीक बाद नीचे लिखा अंक उसके परमाणुओं की गिनती बताता है।', 'NH₃ में हाइड्रोजन के कितने परमाणु हैं?', '3', '1', 'H के बाद देखें।', 'H के बाद का अंक तीन परमाणु बताता है।'],
      ['अणुओं की गिनती', 'फ़ॉर्मूले के आगे का अंक हर तत्व के परमाणुओं की गिनती से गुणा होता है।', '2CO₂ में ऑक्सीजन के कितने परमाणु हैं?', '4', '2', 'दोनों अणुओं की ऑक्सीजन गिनें।', 'हर अणु में दो हैं, यानी कुल चार।'],
      ['समीकरण संतुलित करना', 'हर तत्व की गिनती बराबर करने के लिए फ़ॉर्मूले के आगे के अंक बदलें।', 'क्या 2H₂ + O₂ → 2H₂O संतुलित है?', 'हाँ', 'नहीं', 'H और O अलग-अलग गिनें।', 'दोनों तरफ़ हाइड्रोजन के चार और ऑक्सीजन के दो परमाणु हैं।'],
    ],
  },
  maths: {
    terms: ['math', 'maths', 'mathematics', 'fractions', 'गणित', 'भिन्न'],
    en: [
      ['Fractions', 'The bottom number counts equal parts in a whole.', 'A pie has six equal slices. What fraction is one slice?', '1/6', '6/1', 'Put the total below the line.', 'One of six equal parts is one sixth.'],
      ['Equivalent fractions', 'Multiply both numbers by the same positive integer to keep the same value.', 'Which fraction equals 2/5?', '6/15', '6/10', 'Use the same multiplier twice.', 'Multiplying both by three gives 6/15.'],
      ['Comparing fractions', 'With the same positive denominator, compare the top numbers.', 'Which is larger?', '5/8', '3/8', 'The pieces have equal size.', 'Five eighths is more than three eighths.'],
    ],
    hi: [
      ['भिन्न', 'नीचे का अंक बताता है कि पूरी चीज़ के कितने बराबर हिस्से हैं।', 'रोटी के छह बराबर टुकड़े किए। एक टुकड़ा कितना हिस्सा है?', '1/6', '6/1', 'कुल टुकड़ों की गिनती नीचे रखें।', 'छह में से एक टुकड़ा छठा हिस्सा है।'],
      ['बराबर भिन्न', 'ऊपर और नीचे एक ही धनात्मक पूर्ण संख्या से गुणा करें तो मान वही रहता है।', 'कौन सी भिन्न 2/5 के बराबर है?', '6/15', '6/10', 'दोनों को एक ही संख्या से गुणा करें।', 'दोनों को तीन से गुणा करने पर 6/15 मिलता है।'],
      ['भिन्नों की तुलना', 'नीचे एक ही धनात्मक संख्या हो तो ऊपर के अंक देखें।', 'कौन सी भिन्न बड़ी है?', '5/8', '3/8', 'हर टुकड़े का आकार बराबर है।', 'आठ में से पाँच टुकड़े तीन से ज़्यादा हैं।'],
    ],
  },
  biology: {
    terms: ['biology', 'cells', 'cell structure', 'जीव विज्ञान', 'जीवविज्ञान', 'कोशिका'],
    en: [
      ['Cell membrane', 'A cell membrane controls what enters and leaves the cell.', 'Which change directly affects entry of substances?', 'Damage to the outer membrane', 'Fewer ribosomes', 'Think about the boundary.', 'Substances cross the membrane to enter the cell.'],
      ['DNA storage', 'In a typical animal cell the nucleus holds most genetic material.', 'Which damage would directly affect most DNA in a typical animal cell?', 'A damaged nucleus', 'A torn cell membrane', 'Look for the genetic control centre.', 'Most DNA is stored in chromosomes inside the nucleus.'],
      ['Protein synthesis', 'Ribosomes join amino acids into protein chains.', 'What slows directly when ribosomes stop?', 'Making proteins', 'Copying DNA', 'What do amino acids form?', 'Protein chains are assembled on ribosomes.'],
    ],
    hi: [
      ['कोशिका की झिल्ली', 'झिल्ली तय करती है कि कौन सी चीज़ कोशिका के अंदर या बाहर जा सकती है।', 'किस बदलाव से चीज़ों के अंदर आने पर सीधा असर पड़ेगा?', 'बाहरी झिल्ली को नुकसान', 'कम राइबोसोम', 'कोशिका की सीमा के बारे में सोचें।', 'अंदर आने के लिए चीज़ों को झिल्ली पार करनी होती है।'],
      ['DNA कहाँ रहता है', 'जानवरों की आम कोशिका में ज़्यादातर आनुवंशिक जानकारी केंद्रक में होती है।', 'जानवर की आम कोशिका में किस नुकसान से ज़्यादातर DNA पर सीधा असर पड़ेगा?', 'केंद्रक को नुकसान', 'बाहरी झिल्ली को नुकसान', 'आनुवंशिक जानकारी कहाँ रहती है?', 'ज़्यादातर DNA केंद्रक के क्रोमोसोम में होता है।'],
      ['प्रोटीन बनना', 'राइबोसोम अमीनो एसिड को जोड़कर प्रोटीन की चेन बनाते हैं।', 'राइबोसोम रुकने पर किस काम पर सीधा असर पड़ेगा?', 'नए प्रोटीन बनना', 'DNA की कॉपी बनना', 'अमीनो एसिड से क्या बनता है?', 'प्रोटीन की चेन राइबोसोम पर बनती है।'],
    ],
  },
  computing: {
    terms: ['computing', 'http', 'http caching', 'caching', 'browser cache', 'कंप्यूटिंग', 'कैशिंग'],
    en: [
      ['HTTP', 'A browser requests a resource and a server replies.', 'When you open a link, which side asks for the page?', 'Your browser', 'The hosting server', 'Think about who needs the page.', 'The browser asks for the page. The server responds.'],
      ['Cache hits', 'A browser can reuse a fresh local copy when caching is allowed.', 'Can an empty cache supply a copy of a new image?', 'No', 'Yes', 'Is anything stored yet?', 'A first visit has no local copy to reuse.'],
      ['Cache freshness', 'max-age sets how many seconds a cached response stays fresh.', 'Is a response aged 50 seconds fresh with max-age=30?', 'No', 'Yes', 'Compare age and lifetime.', 'The response is older than its freshness lifetime.'],
    ],
    hi: [
      ['HTTP', 'ब्राउज़र कोई पेज माँगता है और सर्वर जवाब भेजता है।', 'लिंक खोलने पर पेज की पहली रिक्वेस्ट कौन भेजता है?', 'आपका ब्राउज़र', 'वेबसाइट का सर्वर', 'सोचें कि पेज किसे चाहिए।', 'ब्राउज़र पेज माँगता है और सर्वर जवाब देता है।'],
      ['कैश में कॉपी मिलना', 'कैश की अनुमति हो तो ब्राउज़र सेव की हुई ताज़ा कॉपी इस्तेमाल कर सकता है।', 'क्या खाली कैश से नई तस्वीर की कॉपी मिल सकती है?', 'नहीं', 'हाँ', 'क्या पहले कुछ सेव हुआ था?', 'खाली कैश में इस्तेमाल करने के लिए कोई कॉपी नहीं है।'],
      ['कैश की समय सीमा', 'max-age बताता है कि कैश में रखा जवाब कितने सेकंड तक ताज़ा रहेगा।', 'max-age=30 हो तो क्या 50 सेकंड पुराना जवाब ताज़ा है?', 'नहीं', 'हाँ', 'उम्र और समय सीमा की तुलना करें।', 'जवाब की उम्र समय सीमा से ज़्यादा है।'],
    ],
  },
  speaking: {
    terms: ['public speaking', 'public speech', 'पब्लिक स्पीकिंग', 'भाषण'],
    en: [
      ['Audience', 'Choose examples your listeners already understand.', 'For beginners, which opening assumes less prior knowledge?', 'An everyday example', 'Unexplained jargon', 'Think about unfamiliar words.', 'A familiar example needs less technical background.'],
      ['Purpose', 'Name the action you want listeners to take.', 'Which closing gives a specific next step?', 'Register by Friday', 'This matters', 'Look for an action and deadline.', 'Registration is a concrete action with a deadline.'],
      ['Rehearsal', 'Timed practice checks whether your speech fits the slot.', 'Your talk takes seven minutes for a five-minute slot. What addresses the limit?', 'Cut a repeated example', 'Add another story', 'You need a shorter talk.', 'Removing repetition frees up time.'],
    ],
    hi: [
      ['सुनने वाले', 'ऐसे उदाहरण चुनें जिन्हें सुनने वाले पहले से समझते हों।', 'नए लोगों को शुरुआत में क्या आसानी से समझ आएगा?', 'रोज़मर्रा का उदाहरण', 'बिना समझाए तकनीकी शब्द', 'सोचें कि कौन से शब्द जाने-पहचाने हैं।', 'पहचाना उदाहरण समझने के लिए कम जानकारी चाहिए।'],
      ['मकसद', 'साफ़ बताएँ कि आप लोगों से क्या करवाना चाहते हैं।', 'किस वाक्य में अगला कदम साफ़ है?', 'शुक्रवार तक रजिस्टर करें', 'यह ज़रूरी है', 'काम और समय सीमा देखें।', 'रजिस्टर करना काम है और शुक्रवार समय सीमा है।'],
      ['अभ्यास', 'बोलते समय घड़ी देखें ताकि पता चले कि बात तय समय में पूरी होती है या नहीं।', 'पाँच मिनट की जगह सात मिनट लगते हैं। समय कैसे घटाएँ?', 'दोहराया हुआ उदाहरण हटाएँ', 'एक और कहानी जोड़ें', 'बात छोटी करनी है।', 'दोहराव हटाने से समय बचता है।'],
    ],
  },
}

export function sampleTopic(goal: string) {
  return Object.keys(topics).find(id => topics[id].terms.some(term => hasPhrase(goal, term)))
}

export function topicOutline(goal: string, experience: string, minutes: number, locale: Locale): PlannedObjective[] | null {
  const topic = sampleTopic(goal)
  if (!topic) return null
  const { minutesEach } = sectionBudget(minutes)
  return topics[topic][locale].map(([title], i) => ({
    id: 'sample-' + topic + '-' + i, title, estimatedMinutes: minutesEach, exerciseType: 'concept_check',
    skippable: i === 0 || (i === 1 && knowsPrimer(title, experience)), skipped: false, expanded: false,
  }))
}

export function topicSection(goal: string, objectiveId: string, locale: Locale, title: string): ExpandedSection | null {
  const topic = sampleTopic(goal)
  if (!topic) return null
  const index = topics[topic][locale].findIndex((_, i) => objectiveId === 'sample-' + topic + '-' + i)
  if (index === -1) return null
  const [, instruction, predictionQuestion, answer, other, hint, explanation] = topics[topic][locale][index]
  const options = [answer, other].map((label, i) => ({ id: 'choice-' + i, label }))
  if ((index + topic.length) % 2) options.reverse()
  return { objectiveId, title, locale, instruction, predictionQuestion, explanation, activityId: 'concept-check',
    formatLabel: locale === 'hi' ? 'अभ्यास' : 'Practice', options, hints: [hint], correctOptionId: 'choice-0' }
}
