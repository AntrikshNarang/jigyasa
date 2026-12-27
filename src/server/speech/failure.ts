import { SarvamTransportError } from '../sarvam/transport.ts'

/** Records what failed without transcripts, scripts, audio or identity. */
export function reportFailure(operation: string, error: unknown) {
  const reason = error instanceof SarvamTransportError
    ? [error.code, error.status].filter(Boolean).join(' ')
    : error instanceof Error ? error.name : 'UnknownError'
  console.error(`speech ${operation} failed: ${reason}`)
}
