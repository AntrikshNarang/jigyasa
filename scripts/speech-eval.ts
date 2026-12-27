// Opt-in live check for consenting adult recordings. Keep the clips and manifest in the ignored voice-clips folder.
// node --env-file=.env scripts/speech-eval.ts --live voice-clips/manifest.json
// Manifest: [{ "id": "a-down", "file": "a-down.webm", "expectedTerms": ["Server A"], "negated": false, "consent": true }]
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { z } from 'zod'
import { createDevEvalPolicy } from '../src/server/policy/gateway.ts'
import { createSarvamTransport } from '../src/server/sarvam/transport.ts'
import { EVAL_CALLS_PER_CLIP, FULL_EVAL_CALLS_PER_CLIP, runSpeechEval } from '../src/server/speech/eval.ts'
import { privatePath } from './private-path.ts'

const MAX_CALLS = 18
const MAX_INR = 2.21 // 18 clips of 15 seconds
const [flag, path, option] = process.argv.slice(2)
const fullMatrix = option === '--full-matrix'
const callsPerClip = fullMatrix ? FULL_EVAL_CALLS_PER_CLIP : EVAL_CALLS_PER_CLIP
const ManifestSchema = z.array(z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,32}$/),
  file: z.string().min(1),
  expectedTerms: z.array(z.string()),
  negated: z.boolean(),
  consent: z.literal(true),
})).min(1).max(Math.floor(MAX_CALLS / callsPerClip))

if (flag !== '--live' || !path || (option && !fullMatrix)) throw Error('Usage: node --env-file=.env scripts/speech-eval.ts --live <manifest.json> [--full-matrix]')

const manifestPath = await privatePath(path)
const manifest = ManifestSchema.parse(JSON.parse(await readFile(manifestPath, 'utf8')))
const clips = await Promise.all(manifest.map(async ({ id, file, expectedTerms, negated }) => ({
  id, expectedTerms, negated, bytes: new Uint8Array(await readFile(await privatePath(resolve(dirname(manifestPath), file)))),
})))

const policy = createDevEvalPolicy({ maxCalls: MAX_CALLS, maxInr: MAX_INR })
console.table(await runSpeechEval(clips, { transport: createSarvamTransport(), policy, fullMatrix }))
console.log(policy.stats())
