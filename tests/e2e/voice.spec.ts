import { expect, test, type Page } from '@playwright/test'
import { MAX_AUDIO_DURATION_SEC, validateAudioPayload } from '../../src/learning/contracts/speech'
import { measureDurationSec } from '../../src/server/speech/duration'

// A fake microphone and mocked replies keep these tests away from paid providers.
// The default headless shell can’t record, so use the full Chromium build.
test.use({
  channel: process.env.PLAYWRIGHT_CHANNEL ?? 'chromium',
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
})

const heard = 'Server A down ho gaya toh traffic kahan jayega?'
const caption = 'Server B takes the next request.'
const box = '#mentor-question-input'
const reply = { ok: true, transcript: heard, detectedLanguage: 'codemix', uncertain: false, matchedTerms: ['Server A'], durationSec: 2 }
type Reply = { status?: number, json: unknown, delay?: number }

/** A short silent clip, long enough to press Stop. */
function silence(seconds: number) {
  const wav = Buffer.alloc(44 + 8000 * seconds, 128)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 8000 * seconds, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34)
  wav.write('data', 36); wav.writeUInt32LE(8000 * seconds, 40)
  return wav.toString('base64')
}

async function openMentor(page: Page, options: { signedIn?: boolean, mic?: boolean, transcribe?: Reply, mentor?: Reply, speech?: Reply } = {}) {
  const { signedIn = true, mic = true } = options
  if (signedIn) await page.context().addCookies([{ name: 'jigyasa-dev-learner', value: '1', url: 'http://127.0.0.1:3150' }])
  if (mic) await page.context().grantPermissions(['microphone'], { origin: 'http://127.0.0.1:3150' })
  await page.addInitScript(() => {
    const spoken: string[] = []
    Object.assign(window, { spoken })
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [{ lang: 'en-IN', localService: true }, { lang: 'hi-IN', localService: true }],
      speak: (speech: { text: string }) => spoken.push(speech.text), cancel: () => {}, addEventListener: () => {}, removeEventListener: () => {},
    } })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} } })
  })
  const calls = { transcribe: [] as Buffer[], mentor: [] as { question: string, sceneRevision: number, sceneSummary: string }[], speech: 0, other: 0 }
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    const send = async (reply: Reply) => {
      await new Promise(resolve => setTimeout(resolve, reply.delay ?? 150))
      await route.fulfill({ status: reply.status ?? 200, json: reply.json }).catch(() => {})
    }
    if (path === '/api/speech/transcribe') {
      calls.transcribe.push(route.request().postDataBuffer()!)
      return send(options.transcribe ?? { json: reply })
    }
    if (path === '/api/mentor/turn') {
      const body = route.request().postDataJSON()
      calls.mentor.push(body)
      return send(options.mentor ?? { json: {
        ok: true, source: 'live', sceneRevision: body.sceneRevision, caption, blocks: [{ kind: 'explanation', text: 'The health check removes Server A.', referencedNode: null }],
        proposedAction: null, paidCalls: 1,
      } })
    }
    if (path === '/api/speech/synthesize') {
      calls.speech += 1
      return send(options.speech ?? { json: {
        ok: true, audio: { delivery: 'inline', audioBase64: silence(8), mimeType: 'audio/wav' }, cacheHit: false, scope: 'private', dictRevision: 'lb-dict-v1', paidCalls: 1,
      } })
    }
    calls.other += 1
    return route.fulfill({ status: 401, json: { ok: false } })
  })
  await page.goto('/lessons/lb-health')
  await page.getByTestId('lesson-tab-mentor').click()
  return calls
}
const state = (page: Page, name: string) => expect(page.getByTestId('voice-input')).toHaveAttribute('data-state', name)
const speak = (page: Page) => page.getByRole('button', { name: /^(Speak|बोलें)$/ })
const done = (page: Page) => page.getByRole('button', { name: /^(Done|हो गया)$/ })

async function askAloud(page: Page) {
  await speak(page).click()
  await state(page, 'listening')
  await page.waitForTimeout(700)
  await done(page).click()
  await expect(page.getByTestId('voice-review')).toBeVisible()
}

for (const width of [360, 1440]) for (const locale of ['en', 'hi']) {
  test(`spoken question is reviewed, answered and replayed at ${width}px in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 })
    const calls = await openMentor(page, process.env.EVIDENCE ? { transcribe: { delay: 1500, json: reply } } : {})
    const shot = (name: string) => page.screenshot({ path: `docs/evidence/issue-11/${name}-${locale}-${width}.png` })
    if (locale === 'hi') await page.getByLabel('Lesson language').selectOption('hi')
    await speak(page).click()
    await state(page, 'listening')
    if (process.env.EVIDENCE) await shot('listening')
    await page.waitForTimeout(700)
    await done(page).click()
    if (process.env.EVIDENCE) {
      await state(page, 'transcribing')
      await shot('transcribing')
    }
    await expect(page.locator(box)).toHaveValue(heard)
    await expect(page.locator(box)).toBeFocused()
    await expect(page.getByTestId('voice-review')).toContainText('Hinglish')
    if (process.env.EVIDENCE) await shot('review')
    expect(calls.mentor).toHaveLength(0)

    // Changing language keeps the text and costs nothing.
    const other = locale === 'hi' ? 'en' : 'hi'
    await page.locator(box).fill('Server A down, ab kya?')
    await page.getByLabel('Lesson language').selectOption(other)
    await expect(page.locator(box)).toHaveValue('Server A down, ab kya?')
    await page.getByLabel('Lesson language').selectOption(locale)
    expect([calls.transcribe.length, calls.mentor.length, calls.speech]).toEqual([1, 0, 0])

    await page.locator(box).press('Enter')
    await expect(page.getByTestId('mentor-reply')).toContainText(caption)
    expect(calls.mentor.map(c => c.question)).toEqual(['Server A down, ab kya?'])
    expect(calls.mentor[0].sceneSummary).toContain('Load balancer eligible list: Server A, Server B.')
    expect(calls.speech).toBe(0)
    await expect(page.locator(box)).toHaveValue('')

    const listen = page.getByRole('button', { name: /Listen to mentor caption|मेंटर जवाब सुनें/ })
    const stop = page.getByRole('button', { name: /Stop reading|सुनना रोकें/ })
    await listen.click()
    await expect(page.getByTestId('read-aloud-status')).toContainText(/Speaking · AI voice|बोला जा रहा है · AI आवाज़/)
    if (process.env.EVIDENCE) await shot('speaking')
    await stop.click()
    await expect(listen).toBeVisible()
    await listen.click()
    await expect(stop).toBeVisible()
    await stop.click()
    expect(calls.speech).toBe(1)

    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    for (const control of await page.locator('[data-testid=voice-input] :is(button, select), [data-testid=mentor-panel] form button').all()) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    }
  })
}

test('guests make no paid calls and can still hear guided replies', async ({ page }) => {
  const calls = await openMentor(page, { signedIn: false })
  await page.locator(box).fill('My question')
  await speak(page).click()
  await expect(page.getByText('Sign in to ask by voice.')).toBeVisible()
  await expect(page.locator(box)).toHaveValue('My question')
  await page.locator('[data-guided-chip]').first().click()
  await page.getByRole('button', { name: 'Listen to mentor caption' }).click()
  await expect(page.getByTestId('read-aloud-status')).toHaveText('Speaking · Device voice')
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken.length)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Stop reading' }).click()
  expect([calls.transcribe.length, calls.mentor.length, calls.speech, calls.other]).toEqual([0, 0, 0, 0])
})

test('cancel works at every stage and late replies are ignored', async ({ page }) => {
  const calls = await openMentor(page, {
    transcribe: { delay: 1200, json: { ok: true, transcript: heard, detectedLanguage: 'hi-IN', uncertain: false, matchedTerms: [], durationSec: 1 } },
    mentor: { delay: 1200, json: { ok: true, source: 'live', sceneRevision: 0, caption, blocks: [{ kind: 'hint', text: 'Late hint' }], proposedAction: null, paidCalls: 1 } },
  })
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  await page.locator(box).fill('Typed first')
  await speak(page).click()
  await state(page, 'listening')
  await cancel.click()
  await state(page, 'idle')
  await expect(speak(page)).toBeFocused()
  expect(calls.transcribe).toHaveLength(0)

  await speak(page).click()
  await state(page, 'listening')
  await page.waitForTimeout(600)
  await done(page).click()
  await state(page, 'transcribing')
  await cancel.click()
  await page.waitForTimeout(1500)
  await expect(page.locator(box)).toHaveValue('Typed first')

  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(page.getByTestId('mentor-pending-turn')).toBeVisible()
  await cancel.click()
  await page.waitForTimeout(1500)
  await expect(page.getByTestId('mentor-reply')).toHaveCount(0)
  await expect(page.locator(box)).toHaveValue('Typed first')

  // Recording stops when the learner leaves the mentor tab.
  await speak(page).click()
  await state(page, 'listening')
  await page.getByTestId('lesson-tab-task').click()
  await state(page, 'idle')
  expect(calls.transcribe).toHaveLength(1)
})

test('discarding a transcript restores what was typed', async ({ page }) => {
  await openMentor(page)
  await page.locator(box).fill('Typed first')
  await askAloud(page)
  await expect(page.locator(box)).toHaveValue(`Typed first ${heard}`)
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect(page.locator(box)).toHaveValue('Typed first')
})

for (const width of [360, 1440]) for (const locale of ['en', 'hi']) {
  test(`a blocked microphone keeps the draft and offers typing at ${width}px in ${locale}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 })
    await openMentor(page, { mic: false })
    if (locale === 'hi') await page.getByLabel('Lesson language').selectOption('hi')
    await page.locator(box).fill('Typed first')
    await speak(page).click()
    await expect(page.getByText(locale === 'hi' ? 'माइक्रोफ़ोन बंद है।' : 'The microphone is blocked.')).toBeVisible()
    if (process.env.EVIDENCE) await page.screenshot({ path: `docs/evidence/issue-11/blocked-${locale}-${width}.png` })
    await expect(page.locator(box)).toHaveValue('Typed first')
    await expect(speak(page)).toBeEnabled()
  })
}

test('limits and voice failures explain themselves and keep the draft', async ({ page }) => {
  const calls = await openMentor(page, {
    transcribe: { status: 429, json: { ok: false, code: 'QUOTA_EXCEEDED', fallback: 'typed_input' } },
    speech: { status: 429, json: { ok: false, code: 'VOICE_PAUSED_AT_80_CAP', fallback: 'device_voice' } },
  })
  await page.locator(box).fill('Typed first')
  await speak(page).click()
  await state(page, 'listening')
  await page.waitForTimeout(600)
  await done(page).click()
  await expect(page.getByText('You’ve reached the voice limit for now.')).toBeVisible()
  await expect(page.locator(box)).toHaveValue('Typed first')
  await page.locator('[data-guided-chip]').first().click()
  const listen = page.getByRole('button', { name: 'Listen to mentor caption' })
  await listen.click()
  await expect(page.getByTestId('read-aloud-status')).toContainText('Listen will use your device’s voice')
  await listen.click()
  await expect(page.getByTestId('read-aloud-status')).toHaveText('Speaking · Device voice')
  expect(calls.speech).toBe(1)
})

test('recording stops by itself inside the server’s 15 second limit', async ({ page }) => {
  test.setTimeout(60_000)
  const calls = await openMentor(page)
  await speak(page).click()
  await state(page, 'listening')
  await expect(page.locator(box)).toHaveValue(heard, { timeout: 25_000 })
  const body = calls.transcribe[0]
  const start = body.indexOf(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  const audio = new Uint8Array(body.subarray(start, body.indexOf(Buffer.from('\r\n--'), start)))
  expect(validateAudioPayload(audio)).toEqual({ ok: true, container: 'webm' })
  const seconds = measureDurationSec(audio, 'webm')!
  expect(seconds).toBeGreaterThan(13)
  expect(seconds).toBeLessThanOrEqual(MAX_AUDIO_DURATION_SEC)
})
