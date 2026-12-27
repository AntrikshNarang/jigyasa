import { z } from 'zod'
import { ShortIdSchema } from '../../../../learning/contracts/common'
import { MAX_AUDIO_BYTES, SpeechLanguageInputSchema } from '../../../../learning/contracts/speech'
import { createSarvamTransport } from '../../../../server/sarvam/transport'
import { readBody, speechReply } from '../../../../server/speech/http'
import { transcribe } from '../../../../server/speech/transcribe'

const FORM_OVERHEAD_BYTES = 16 * 1024
const FieldsSchema = z.strictObject({
  file: z.instanceof(Blob),
  language: SpeechLanguageInputSchema,
  lessonId: ShortIdSchema,
  idempotencyKey: ShortIdSchema,
  /** Optional visible node names or objective terms. Only reviewed glossary terms are used. */
  focus: z.array(ShortIdSchema).max(10),
})

export async function POST(request: Request) {
  const body = await readBody(request, MAX_AUDIO_BYTES + FORM_OVERHEAD_BYTES)
  if (!body) return speechReply({ ok: false, code: 'AUDIO_TOO_LARGE', fallback: 'typed_input' })
  const form = await new Response(body, { headers: { 'content-type': request.headers.get('content-type') ?? '' } })
    .formData().catch(() => null)
  const fields = FieldsSchema.safeParse(form && {
    file: form.get('file'),
    language: form.get('language'),
    lessonId: form.get('lessonId'),
    idempotencyKey: form.get('idempotencyKey'),
    focus: form.getAll('focus'),
  })
  if (!fields.success) return speechReply({ ok: false, code: 'UNAVAILABLE', fallback: 'typed_input' }, 400)
  const { file, ...input } = fields.data
  return speechReply(await transcribe(
    { ...input, bytes: new Uint8Array(await file.arrayBuffer()) },
    { transport: createSarvamTransport() },
  ))
}
