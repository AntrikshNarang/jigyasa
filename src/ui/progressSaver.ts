// Saves progress to the learner's account. Sends pending work when the page closes, retries failures and reports them.
export type SaveStatus = 'saved' | 'failed' | 'conflict'

export interface ProgressSaver {
  /** Queues fields to save. Newer values replace older ones that have not been sent yet. */
  save: (fields: Record<string, unknown>) => void
  /** Sends anything queued now. Resolves when the attempt finishes. */
  flush: () => Promise<void>
  /** Sends anything queued, then stops listening and reporting. */
  close: () => void
}

const RETRY_MS = [2_000, 6_000, 15_000]
// Browsers reject larger requests that must outlive the page.
const KEEPALIVE_MAX_BYTES = 60_000
const open = new Set<ProgressSaver>()

/** Lets sign-out wait for unsaved work while the session is still valid. */
export async function flushAllProgress(maxWaitMs = 2_500): Promise<void> {
  await Promise.race([
    Promise.all([...open].map(saver => saver.flush())),
    new Promise(resolve => setTimeout(resolve, maxWaitMs)),
  ])
}

export function createProgressSaver({ url, method, delayMs, onStatus }: {
  url: string
  method: 'PUT' | 'PATCH'
  delayMs: number
  onStatus: (status: SaveStatus) => void
}): ProgressSaver {
  let queued: Record<string, unknown> | null = null
  let sending: Promise<void> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let failures = 0
  let closed = false
  const report = (status: SaveStatus) => { if (!closed) onStatus(status) }

  function schedule(ms: number) {
    clearTimeout(timer)
    timer = setTimeout(() => void flush(), ms)
  }

  async function send() {
    const fields = queued!
    queued = null
    const body = JSON.stringify(fields)
    let status = 0
    try {
      const response = await fetch(url, {
        method, body, headers: { 'content-type': 'application/json' },
        keepalive: new TextEncoder().encode(body).byteLength <= KEEPALIVE_MAX_BYTES,
      })
      status = response.status
    } catch {
      // Offline or interrupted. Handled as a failure below.
    }
    if (status >= 200 && status < 300) {
      failures = 0
      return report('saved')
    }
    if (status === 409) return report('conflict')
    // Keep the fields that failed, unless something newer is already waiting.
    queued = { ...fields, ...(queued as Record<string, unknown> | null) }
    report('failed')
    const canRetry = status === 0 || status === 429 || status >= 500
    if (canRetry && failures < RETRY_MS.length) schedule(RETRY_MS[failures++])
  }

  // One request at a time, so an older save can never land after a newer one.
  async function flush(): Promise<void> {
    clearTimeout(timer)
    if (sending) {
      await sending
      if (failures === 0 && queued) return flush()
      return
    }
    if (!queued) return
    sending = send()
    try {
      await sending
    } finally {
      sending = null
    }
  }

  // The page may not live long enough to wait for a request that is already running.
  const leaving = () => {
    clearTimeout(timer)
    if (queued) void send()
  }
  const online = () => { failures = 0; void flush() }
  window.addEventListener('pagehide', leaving)
  window.addEventListener('online', online)

  const saver: ProgressSaver = {
    save(fields) {
      queued = { ...queued, ...fields }
      failures = 0
      schedule(delayMs)
    },
    flush,
    close() {
      window.removeEventListener('pagehide', leaving)
      window.removeEventListener('online', online)
      open.delete(saver)
      closed = true
      void flush()
    },
  }
  open.add(saver)
  return saver
}
