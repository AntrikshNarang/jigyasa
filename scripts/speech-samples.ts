// Opt-in live voice comparison. Writes clips for a listening review to the ignored voice-clips folder.
// node --env-file=.env scripts/speech-samples.ts --live voice-clips
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createDevEvalPolicy } from '../src/server/policy/gateway.ts'
import { createSarvamTransport } from '../src/server/sarvam/transport.ts'
import { createSynthesizer } from '../src/server/speech/synthesize.ts'
import { privatePath } from './private-path.ts'

const VOICES = ['simran_en_customer', 'simran_en_edtech', 'ritu_hi_edtech']
const SCRIPTS = [
  { locale: 'hi-IN', text: 'Server A बंद है, इसलिए अगली request Server B पर जाएगी।' },
  { locale: 'en-IN', text: 'Server A is down, so the next request goes to Server B.' },
] as const
const MAX_INR = 0.79

const [flag, folder] = process.argv.slice(2)
if (flag !== '--live' || !folder) throw Error('Usage: node --env-file=.env scripts/speech-samples.ts --live <output-folder>')
const output = await privatePath(folder)

const policy = createDevEvalPolicy({ maxCalls: VOICES.length * SCRIPTS.length, maxInr: MAX_INR })
const transport = createSarvamTransport()
const rows = []
for (const voice of VOICES) {
  const synthesize = createSynthesizer({ transport, policy, voice, published: [] })
  for (const { locale, text } of SCRIPTS) {
    const say = (attempt: string) => synthesize({
      text, locale, lessonId: 'lb-health', scriptRevision: 'sample-v1', idempotencyKey: `${voice}:${locale}:${attempt}`,
    })
    const started = Date.now()
    const first = await say('first')
    const ms = Date.now() - started
    if (!first.ok || first.audio.delivery !== 'inline') {
      rows.push({ voice, locale, result: first.ok ? 'no audio' : first.code, ms, replayCalls: null })
      continue
    }
    await writeFile(join(output, `${voice}-${locale}.wav`), Buffer.from(first.audio.audioBase64, 'base64'))
    const replay = await say('replay')
    rows.push({ voice, locale, result: 'saved', ms, characters: [...text].length, cacheHit: replay.ok && replay.cacheHit, replayCalls: replay.ok ? replay.paidCalls : null })
  }
}
console.table(rows)
console.log(policy.stats())
