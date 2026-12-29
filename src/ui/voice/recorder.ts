// Records one short question from the microphone. Nothing is stored on the device.
import { MAX_AUDIO_DURATION_SEC } from '../../learning/contracts/speech'

/** Stops a little early because recorders add up to a few hundred milliseconds. */
export const RECORDING_LIMIT_MS = MAX_AUDIO_DURATION_SEC * 1000 - 500
const MIN_RECORDING_MS = 400
const FORMATS = ['audio/webm;codecs=opus', 'audio/mp4']

export type RecordingError = 'unsupported' | 'blocked' | 'no_microphone' | 'too_short' | 'failed'
export type RecordingResult = { ok: true, audio: Blob } | { ok: false, error: RecordingError }

export interface Recording {
  /** Finishes early. The audio arrives through `result`. */
  stop: () => void
  /** Discards the audio and releases the microphone. `result` never resolves. */
  cancel: () => void
  result: Promise<RecordingResult>
}

/** Asks for the microphone. `cancelled` covers a learner who changes their mind while the browser asks. */
export async function startRecording(cancelled: () => boolean): Promise<Recording | RecordingError> {
  const mimeType = typeof MediaRecorder === 'undefined' ? undefined : FORMATS.find(type => MediaRecorder.isTypeSupported(type))
  if (!mimeType || !navigator.mediaDevices) return 'unsupported'

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    return name === 'NotAllowedError' ? 'blocked' : name === 'NotFoundError' ? 'no_microphone' : 'failed'
  }
  const release = () => stream.getTracks().forEach(track => track.stop())
  if (cancelled()) {
    release()
    return 'failed'
  }

  try {
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 })
    const parts: Blob[] = []
    const started = Date.now()
    let dropped = false
    const result = new Promise<RecordingResult>(resolve => {
      recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data) }
      recorder.onerror = () => { release(); if (!dropped) resolve({ ok: false, error: 'failed' }) }
      recorder.onstop = () => {
        clearTimeout(limit)
        release()
        if (dropped) return
        if (Date.now() - started < MIN_RECORDING_MS || !parts.length) return resolve({ ok: false, error: 'too_short' })
        resolve({ ok: true, audio: new Blob(parts, { type: mimeType }) })
      }
    })
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop() }
    const limit = setTimeout(stop, RECORDING_LIMIT_MS)
    recorder.start()
    return { stop, cancel: () => { dropped = true; stop() }, result }
  } catch {
    release()
    return 'failed'
  }
}
