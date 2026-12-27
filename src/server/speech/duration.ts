import type { DetectedAudioContainer } from '../../learning/contracts/speech.ts'

/**
 * Measures clip length from container timestamps, because MediaRecorder files often declare none.
 * Returns null when the file is truncated, empty or has no readable audio timing.
 */
export function measureDurationSec(
  bytes: Uint8Array,
  container: Exclude<DetectedAudioContainer, null>,
): number | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    const seconds = { wav: wavDuration, webm: webmDuration, mp4: mp4Duration }[container](view)
    return seconds !== null && Number.isFinite(seconds) && seconds > 0 ? seconds : null
  } catch (error) {
    // DataView throws RangeError when a header points past the end of the file.
    if (error instanceof RangeError) return null
    throw error
  }
}

const ascii = (view: DataView, at: number) =>
  String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3))

function wavDuration(view: DataView): number | null {
  if (view.getUint32(4, true) !== view.byteLength - 8) return null
  let alignment = 0
  let bytesPerSecond = 0
  for (let at = 12; at + 8 <= view.byteLength;) {
    const chunk = ascii(view, at)
    const size = view.getUint32(at + 4, true)
    at += 8
    if (at + size > view.byteLength) return null
    if (chunk === 'fmt ') {
      if (size < 16 || view.getUint16(at, true) !== 1) return null // PCM only
      const bits = view.getUint16(at + 14, true)
      if (![8, 16, 24, 32].includes(bits)) return null
      alignment = view.getUint16(at + 2, true) * bits / 8
      bytesPerSecond = view.getUint32(at + 4, true) * alignment
      if (alignment !== view.getUint16(at + 12, true) || bytesPerSecond !== view.getUint32(at + 8, true)) return null
    }
    if (chunk === 'data') return bytesPerSecond && size % alignment === 0 ? size / bytesPerSecond : null
    at += size + size % 2
  }
  return null
}

const EBML = {
  segment: 0x18538067, info: 0x1549a966, timestampScale: 0x2ad7b1, duration: 0x4489,
  cluster: 0x1f43b675, clusterTime: 0xe7, simpleBlock: 0xa3, blockGroup: 0xa0, block: 0xa1,
}
const EBML_PARENTS = new Set([EBML.segment, EBML.info, EBML.cluster, EBML.blockGroup])

function webmDuration(view: DataView): number | null {
  let at = 0
  // EBML variable-length number: leading zero bits give the byte length.
  const readVint = (keepMarker: boolean) => {
    const first = view.getUint8(at)
    const length = Math.clz32(first) - 23
    if (length > 8) throw new RangeError('Invalid EBML number')
    let value = keepMarker ? first : first & (0xff >> length)
    let unknown = (first | (0xff << (8 - length)) & 0xff) === 0xff
    for (let i = 1; i < length; i++) {
      const byte = view.getUint8(at + i)
      unknown &&= byte === 0xff
      value = value * 256 + byte
    }
    at += length
    return { value, unknown }
  }
  const readUint = (size: number) => {
    let value = 0
    for (let i = 0; i < size; i++) value = value * 256 + view.getUint8(at + i)
    return value
  }

  let scaleNs = 1_000_000
  let declared = 0
  let cluster = 0
  let last = -1
  let frame = 0
  while (at < view.byteLength) {
    const id = readVint(true).value
    const size = readVint(false)
    if (!size.unknown && at + size.value > view.byteLength) return null
    if (EBML_PARENTS.has(id)) continue // step inside; live recordings leave these sizes unknown
    if (size.unknown) return null
    if (id === EBML.timestampScale) scaleNs = readUint(size.value)
    if (id === EBML.duration && ![4, 8].includes(size.value)) return null
    if (id === EBML.duration) declared = size.value === 4 ? view.getFloat32(at) : view.getFloat64(at)
    if (id === EBML.clusterTime) cluster = readUint(size.value)
    if (id === EBML.simpleBlock || id === EBML.block) {
      const trackBytes = Math.clz32(view.getUint8(at)) - 23
      if (trackBytes > 8 || size.value <= trackBytes + 3) return null
      const time = cluster + view.getInt16(at + trackBytes)
      if (last >= 0 && time > last) frame = time - last
      last = Math.max(last, time)
    }
    at += size.value
  }
  if (last < 0) return null
  return Math.max(declared, last + frame) * scaleNs / 1e9
}

const MP4_PARENTS = new Set(['moov', 'trak', 'mdia', 'mvex', 'moof', 'traf'])

function mp4Duration(view: DataView): number | null {
  let movie = 0
  let tracks = 0
  let timescale = 0
  let defaultDuration = 0
  let fragmentDuration = 0
  let fragmentEnd = 0
  let longest = 0
  let hasMedia = false
  for (let at = 0; at < view.byteLength;) {
    let size = view.getUint32(at)
    const type = ascii(view, at + 4)
    let body = at + 8
    if (size === 1) {
      size = Number(view.getBigUint64(body))
      body += 8
    } else if (size === 0) size = view.byteLength - at
    if (size < body - at || at + size > view.byteLength) return null
    const available = at + size - body
    if (type === 'trak') tracks++
    if (type === 'mdat') hasMedia ||= at + size > body
    if (MP4_PARENTS.has(type)) {
      at = body
      continue
    }
    const wide = type === 'mvhd' || type === 'mdhd' || type === 'tfdt' ? view.getUint8(body) === 1 : false
    if (type === 'mvhd' || type === 'mdhd') {
      if (available < (wide ? 32 : 20)) return null
      const scale = view.getUint32(body + (wide ? 20 : 12))
      const units = wide ? Number(view.getBigUint64(body + 24)) : view.getUint32(body + 16)
      const unset = wide ? units >= 2 ** 63 : units === 0xffffffff
      if (scale && !unset) movie = Math.max(movie, units / scale)
      if (type === 'mdhd') timescale = scale
    }
    if (type === 'trex' && available < 16) return null
    if (type === 'tfdt' && available < (wide ? 12 : 8)) return null
    if (type === 'trex') defaultDuration = view.getUint32(body + 12)
    if (type === 'tfhd') {
      const flags = view.getUint32(body) & 0xffffff
      const offset = 8 + (flags & 0x1 ? 8 : 0) + (flags & 0x2 ? 4 : 0)
      if (available < offset + (flags & 0x8 ? 4 : 0)) return null
      fragmentDuration = flags & 0x8 ? view.getUint32(body + offset) : defaultDuration
    }
    if (type === 'tfdt') fragmentEnd = wide ? Number(view.getBigUint64(body + 4)) : view.getUint32(body + 4)
    if (type === 'trun') {
      const flags = view.getUint32(body) & 0xffffff
      const samples = view.getUint32(body + 4)
      const stride = [0x100, 0x200, 0x400, 0x800].filter(flag => flags & flag).length * 4
      const first = body + 8 + (flags & 0x1 ? 4 : 0) + (flags & 0x4 ? 4 : 0)
      if (first + samples * stride > at + size) return null
      if (flags & 0x100) {
        for (let i = 0; i < samples; i++) fragmentEnd += view.getUint32(first + i * stride)
      } else fragmentEnd += samples * fragmentDuration
      longest = Math.max(longest, fragmentEnd)
    }
    at += size
  }
  // One audio track only. Fragmented recordings leave the movie duration at zero.
  if (tracks !== 1 || !hasMedia) return null
  return Math.max(movie, timescale ? longest / timescale : 0)
}
