import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'

const objectives = ['Quick light refresher', 'How lenses focus', 'Aperture and brightness'].map((title, index) => ({
  id: `section-${index + 1}`, title, estimatedMinutes: 3, exerciseType: 'concept_check',
  skippable: index === 0, skipped: false, expanded: false,
}))
const plan = { ok: true, source: 'generated', matchedCourseId: null, outline: objectives, totalMinutes: 9, paidCalls: 1 }
const section = (objectiveId: string, title: string) => ({
  ok: true, source: 'generated', paidCalls: 1,
  section: {
    objectiveId, locale: 'en', title, instruction: 'A smaller f-number means a wider opening.', activityId: 'concept-check',
    formatLabel: 'Short lesson and one question', predictionQuestion: 'You go from f/8 to f/4. What happens?',
    options: [{ id: 'a', label: 'Darker' }, { id: 'b', label: 'Brighter' }, { id: 'c', label: 'No change' }],
    correctOptionId: 'b', hints: ['Which opening is wider?', 'A wider opening lets in more light.'], explanation: 'f/4 lets in more light.',
  },
})

/** Shows signed-in screens and answers planner requests here, so nothing can reach a provider. */
async function signIn(page: Page, failures = 0) {
  await page.context().addCookies([{ name: 'jigyasa-dev-learner', value: '1', url: 'http://127.0.0.1:3150' }])
  const calls: { path: string, body: Record<string, string> }[] = []
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    const body = route.request().postDataJSON()
    calls.push({ path, body })
    await new Promise(resolve => setTimeout(resolve, 150))
    if (path.endsWith('/plan')) return route.fulfill({ json: plan })
    if (failures-- > 0) return route.fulfill({ status: 503, json: { ok: false, code: 'UNAVAILABLE', fallbackCourseId: 'system-design-lb' } })
    return route.fulfill({ json: section(body.objectiveId, body.objectiveTitle) })
  })
  return calls
}

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
const shot = async (page: Page, name: string, width: number) => {
  // The sticky header would otherwise appear partway down a full-page image.
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: `docs/evidence/issue-9/${name}-${width}.png`, fullPage: true })
}

for (const width of [360, 1440]) {
  test(`learner creates, edits and studies a plan at ${width}px`, async ({ page }) => {
    const calls = await signIn(page, 1)
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    await page.getByLabel('Learning goal').fill('I want to understand how cameras work')
    await page.getByRole('button', { name: 'Create learning plan' }).click()
    await expect(page.getByRole('heading', { name: 'Shape your plan' })).toBeVisible()
    await page.getByLabel(/What do you already know/).fill('I use auto mode')
    await page.getByLabel('Language').selectOption('hi')
    await page.getByRole('combobox', { name: 'भाषा' }).selectOption('en')
    await noOverflow(page)
    await shot(page, 'details', width)
    expect(calls).toHaveLength(0)

    await page.getByRole('button', { name: 'Create my plan' }).dblclick()
    await expect(page.getByRole('heading', { name: 'Your learning plan' })).toBeFocused()
    expect(calls.map(call => call.path)).toEqual(['/api/courses/plan'])
    expect(calls[0].body.experience).toBe('I use auto mode')
    await expect(page.getByText('3 sections, about 9 min')).toBeVisible()
    await noOverflow(page)
    await shot(page, 'outline', width)

    await page.getByRole('button', { name: 'Edit plan' }).click()
    await page.getByLabel('Skip this, I already know it').check()
    await expect(page.getByText('2 sections, about 6 min')).toBeVisible()
    const down = page.getByRole('button', { name: 'Move How lenses focus down' })
    await down.press('Enter')
    await expect(page.getByRole('button', { name: 'Move How lenses focus up' })).toBeFocused()
    await page.getByLabel('Section 2 name').fill('Aperture basics')
    await noOverflow(page)
    await shot(page, 'edit', width)
    await page.getByRole('button', { name: 'Done' }).click()
    expect(calls).toHaveLength(1)

    await page.getByRole('button', { name: 'Start learning' }).click()
    await expect(page.getByText('We couldn’t prepare this section.', { exact: false })).toBeVisible()
    await expect(page.getByText('How lenses focus')).toBeVisible()
    await shot(page, 'failed', width)
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('radio')).toHaveCount(3)
    expect(calls.slice(1).map(call => call.body.objectiveTitle)).toEqual(['Aperture basics', 'Aperture basics'])

    const check = page.getByRole('button', { name: 'Check answer' })
    await expect(check).toBeDisabled()
    await page.getByRole('radio', { name: 'Darker' }).check()
    await check.click()
    await expect(page.getByText('Not quite.', { exact: false })).toBeVisible()
    await expect(page.getByText('f/4 lets in more light.')).toHaveCount(0)
    await page.getByRole('button', { name: 'Show hint' }).click()
    await expect(page.getByText('Which opening is wider?')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('radio', { name: 'Darker' })).toBeChecked()
    await page.getByRole('radio', { name: 'Brighter' }).check()
    await check.click()
    await expect(page.getByText('f/4 lets in more light.')).toBeVisible()
    await noOverflow(page)
    await shot(page, 'section', width)
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('jigyasa.plan.v1')!))
    expect(stored.progress['section-3']).toMatchObject({ firstAttempt: 'a', lastAttempt: 'b' })
    expect(calls).toHaveLength(3)

    await page.getByRole('button', { name: 'Next section' }).click()
    await expect(page.getByRole('radio')).toHaveCount(3)
    expect(calls.at(-1)?.body.objectiveId).toBe('section-2')
    await page.getByRole('radio', { name: 'Brighter' }).check()
    await check.click()
    await page.getByRole('button', { name: 'Finish plan' }).click()
    await expect(page.getByText('You’ve finished this plan.')).toBeVisible()
    expect(calls).toHaveLength(4)
  })

  test(`guest gets free choices and no requests at ${width}px`, async ({ page }) => {
    const paid: string[] = []
    page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) paid.push(request.url()) })
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/courses/plan')
    await page.getByRole('button', { name: 'Create my plan' }).click()
    await expect(page.getByText('Enter a topic or skill.')).toBeVisible()
    await page.getByLabel('What you want to learn').fill('कैमरा कैसे काम करता है?')
    await page.getByLabel('Language').selectOption('hi')
    await page.getByRole('button', { name: 'मेरा प्लान बनाएँ' }).click()
    await expect(page.getByRole('heading', { name: 'अभी आपका प्लान नहीं बन सकता' })).toBeFocused()
    await expect(page.getByText('कैमरा कैसे काम करता है?')).toBeVisible()
    await noOverflow(page)
    await shot(page, 'guest-hi', width)
    await page.getByRole('button', { name: 'पर्सनल फ़ाइनेंस का नमूना' }).click()
    await expect(page.getByRole('heading', { name: 'नमूना प्लान' })).toBeVisible()
    await page.getByRole('button', { name: /जल्दी शुरू करना क्यों ज़रूरी है/ }).click()
    const visual = page.getByRole('region', { name: 'ख़ुद करके देखें' })
    await expect(visual.getByTestId('growth-ending')).toHaveText('₹14,693.28')
    await visual.getByRole('slider').nth(2).fill('10')
    await expect(visual.getByTestId('growth-ending')).toHaveText('₹21,589.25')
    await page.getByRole('radio', { name: 'दोगुने से ज़्यादा होगा' }).check()
    await page.getByRole('button', { name: 'जवाब जाँचें' }).click()
    await expect(page.getByText('सही जवाब')).toBeVisible()
    await noOverflow(page)
    await shot(page, 'sample-hi', width)

    await page.goto('/')
    await page.getByLabel('Learning goal').fill('How do load balancers work?')
    await page.getByLabel('Preferred language').selectOption('en')
    await page.getByRole('button', { name: 'Create learning plan' }).click()
    await expect(page.getByRole('heading', { name: 'We already have a course for this' })).toBeVisible()
    await noOverflow(page)
    await shot(page, 'match', width)
    await page.getByRole('button', { name: 'Open course' }).click()
    await expect(page).toHaveURL(/\/lessons\/lb-health$/)
    expect(paid).toEqual([])
  })
}

test('refreshing the homepage clears the goal and shows a new example', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  const goal = page.getByLabel('Learning goal')
  await expect(goal).toHaveAttribute('placeholder', /like .+…/)
  await goal.fill('How do AI chips work?')
  await page.getByRole('button', { name: 'Create learning plan' }).click()
  await expect(page.getByLabel('What you want to learn')).toHaveValue('How do AI chips work?')
  await page.getByRole('link', { name: 'Back to home' }).click()
  await expect(goal).toHaveValue('How do AI chips work?')

  const seen = new Set<string | null>()
  for (let visit = 0; visit < 3; visit++) {
    await page.reload()
    await expect(goal).toHaveAttribute('placeholder', /like .+…/)
    await expect(goal).toHaveValue('')
    seen.add(await goal.getAttribute('placeholder'))
  }
  expect(seen.size).toBe(3)
  await noOverflow(page)

  // Clearing the box does not delete the goal the planner is using.
  await page.goto('/courses/plan')
  await expect(page.getByLabel('What you want to learn')).toHaveValue('How do AI chips work?')
})

test('text typed before the page finishes loading is kept', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/_next/static/**/*.js*', async route => { await held; await route.continue() })
  await page.goto('/', { waitUntil: 'commit' })
  const goal = page.getByLabel('Learning goal')
  await goal.fill('How do AI chips work?')
  await expect(page.getByRole('button', { name: 'Create learning plan' })).toBeDisabled()
  release()
  await page.getByRole('button', { name: 'Create learning plan' }).click()
  await expect(page.getByLabel('What you want to learn')).toHaveValue('How do AI chips work?')
})

/** Finds numbers cut off inside a visual, which page overflow checks cannot see. */
const clipped = (page: Page) => page.locator('.course-visual strong').evaluateAll(items => items.filter(item => {
  const panel = item.closest('.bg-canvas, .bg-page')
  return panel && item.getBoundingClientRect().right > panel.getBoundingClientRect().right
}).length)

for (const width of [360, 1440]) test(`every sample section opens its interactive visual at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/courses/plan')
  await page.getByLabel('What you want to learn').fill('How do AI chips work?')
  await page.getByRole('button', { name: 'Create my plan' }).click()
  await page.getByRole('button', { name: 'Personal finance sample' }).click()
  await page.getByRole('button', { name: 'Start learning' }).click()
  const sections: [string, string, string, string][] = [
    ['In the last year', 'growth-ending', '₹13,310', 'sample-growth'],
    ['It more than doubles', 'growth-ending', '₹14,693.28', ''],
    ['₹1 lakh', 'tax-total', '₹1,40,000', 'sample-tax'],
    ['Plan B', 'growth-ending', '₹14,049.28', ''],
  ]
  for (const [answer, output, value, picture] of sections) {
    await expect(page.getByTestId(output)).toHaveText(value)
    await noOverflow(page)
    expect(await clipped(page)).toBe(0)
    await page.getByRole('radio', { name: answer, exact: true }).check()
    await page.getByRole('button', { name: 'Check answer' }).click()
    await expect(page.getByText('That’s right')).toBeVisible()
    if (picture) await shot(page, picture, width)
    await page.getByRole('button', { name: /Next section|Finish plan/ }).click()
  }
  await expect(page.getByText('You’ve finished this plan.')).toBeVisible()
})

/** A valid, silent WAV of the given length. */
function silence(seconds: number) {
  const size = seconds * 8000
  const wav = Buffer.alloc(44 + size, 128)
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + size, 4); wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34)
  wav.write('data', 36); wav.writeUInt32LE(size, 40)
  return wav.toString('base64')
}

async function openSection(page: Page) {
  await signIn(page)
  await page.goto('/courses/plan')
  await page.getByLabel('What you want to learn').fill('How cameras work')
  await page.getByRole('button', { name: 'Create my plan' }).click()
  await page.getByRole('button', { name: 'Start learning' }).click()
  await expect(page.getByRole('radio')).toHaveCount(3)
}

test('the AI voice can be stopped and replays without a second request', async ({ page }) => {
  let requests = 0
  await openSection(page)
  await page.route('**/api/speech/synthesize', route => {
    requests++
    return route.fulfill({ json: {
      ok: true, audio: { delivery: 'inline', audioBase64: silence(2), mimeType: 'audio/wav' },
      cacheHit: false, scope: 'private', dictRevision: 'none', paidCalls: 1,
    } })
  })
  const listen = page.getByRole('button', { name: 'Listen' })
  expect(requests).toBe(0)
  await listen.click()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(listen).toBeVisible()
  await listen.click()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  await expect(listen).toBeVisible()
  await expect(page.getByText('AI voice', { exact: true })).toBeVisible()
  expect(requests).toBe(1)
})

test('a failed AI voice offers the device voice and never blocks the lesson', async ({ page }) => {
  await page.addInitScript(() => {
    const voice = { localService: true, lang: 'en-IN', name: 'Test', default: true, voiceURI: 'test' }
    const spoken: string[] = []
    Object.assign(window, { spoken, SpeechSynthesisUtterance: class { constructor(public text: string) {} } })
    Object.defineProperty(window, 'speechSynthesis', { value: {
      getVoices: () => [voice], cancel() {}, addEventListener() {}, removeEventListener() {},
      speak: (speech: { text: string, onend?: () => void }) => { spoken.push(speech.text); setTimeout(() => speech.onend?.(), 300) },
    } })
  })
  await openSection(page)
  await page.route('**/api/speech/synthesize', route => route.fulfill({
    status: 503, json: { ok: false, code: 'UNAVAILABLE', fallback: 'device_voice' } }))
  await page.getByRole('button', { name: 'Listen' }).click()
  await expect(page.getByText('Listen will use your device’s voice.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Listen' }).click()
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Listen' })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { spoken: string[] }).spoken)).toEqual(['A smaller f-number means a wider opening.'])
  await expect(page.getByRole('radio')).toHaveCount(3)
})

for (const width of [360, 1440]) test(`every handwritten lesson works in both languages at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/courses/plan/lessons')
  const { lessons } = JSON.parse(readFileSync('src/content/visual-lessons.json', 'utf8'))
  for (const locale of ['en', 'hi'] as const) {
    await page.getByLabel('Language').selectOption(locale)
    for (const lesson of lessons) {
      const card = page.locator(`[data-lesson="${lesson.visualId}"]`)
      await expect(card.locator('.course-visual > section')).toBeVisible()
      await card.getByRole('radio', { name: lesson[locale].options[lesson.correctOption - 1], exact: true }).check()
      await card.getByRole('button', { name: locale === 'hi' ? 'जवाब जाँचें' : 'Check answer' }).click()
      await expect(card.getByText(lesson[locale].explanation)).toBeVisible()
    }
    await noOverflow(page)
    expect(await clipped(page)).toBe(0)
    for (const id of ['molecule', 'balance']) {
      await page.locator(`[data-lesson="${id}"]`).screenshot({ path: `docs/evidence/issue-9/lesson-${id}-${locale}-${width}.png` })
    }
  }
})

test('a visual topic still uses the personalised expansion request', async ({ page }) => {
  const calls = await signIn(page)
  await page.route('**/api/courses/plan', route => route.fulfill({ json: {
    ...plan, outline: objectives.map((item, index) => index === 0 ? { ...item, title: 'Learning compound interest' } : item) } }))
  await page.goto('/courses/plan')
  await page.getByLabel('What you want to learn').fill('Personal finance')
  await page.getByRole('button', { name: 'Create my plan' }).click()
  await page.getByRole('button', { name: 'Start learning' }).click()
  await expect(page.getByRole('radio', { name: 'Brighter' })).toBeVisible()
  expect(calls[0].body).toMatchObject({ goal: 'Personal finance', objectiveTitle: 'Learning compound interest' })
})

for (const width of [360, 1440]) test(`offline physics keeps progress after a reorder at ${width}px`, async ({ page }) => {
  const requests: string[] = []
  await page.route('**/api/**', route => {
    requests.push(route.request().url())
    return route.abort()
  })
  await page.setViewportSize({ width, height: 800 })
  await page.goto('/courses/plan')
  await page.getByLabel('What you want to learn').fill('Physics')
  await page.getByRole('button', { name: 'Create my plan' }).click()
  await expect(page.getByText(/Offline sample for this topic/)).toBeVisible()
  await page.getByRole('button', { name: 'Start learning' }).press('Enter')
  await page.getByRole('radio', { name: 'm/s', exact: true }).check()
  await page.getByRole('button', { name: 'Check answer' }).click()
  await expect(page.getByText('1 of 3 completed')).toBeVisible()
  await page.getByRole('button', { name: 'Edit plan' }).click()
  await page.getByRole('button', { name: 'Move Speed down', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Done' }).click()
  await page.reload()
  await expect(page.getByText('1 of 3 completed')).toBeVisible()
  await noOverflow(page)
  expect(requests).toEqual([])
})

test('unmatched goal and existing progress survive a separate sample and reload', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const requests: string[] = []
  await page.route('**/api/**', route => {
    requests.push(route.request().url())
    return route.abort()
  })
  await page.goto('/courses/plan')
  const input = page.getByLabel('What you want to learn')
  await input.fill('Physics')
  await button('Create my plan').click()
  await button('Start learning').click()
  await page.getByRole('radio', { name: 'm/s', exact: true }).check()
  await button('Check answer').click()
  await button('Change goal or time').click()
  await input.fill('Astrophysics')
  await page.getByLabel(/What do you already know/).fill('Orbital mechanics')
  await button('Create my plan').click()
  await expect(page.getByText('Free examples separate from your goal')).toBeVisible()
  await button('Biology').click()
  await expect(page.getByRole('heading', { name: 'Sample plan' })).toBeVisible()
  await button('Back to details').click()
  await expect(input).toHaveValue('Astrophysics')
  await page.reload()
  await expect(input).toHaveValue('Astrophysics')
  await expect(page.getByLabel(/What do you already know/)).toHaveValue('Orbital mechanics')
  await button('Back to your current plan').click()
  await expect(page.getByText('1 of 3 completed')).toBeVisible()
  expect(requests).toEqual([])
})

test('confirmed rename resets just the changed lesson and waits until reopened', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const calls = await signIn(page)
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/courses/plan')
  await page.getByLabel('What you want to learn').fill('Photography')
  await button('Create my plan').click()
  await button('Start learning').click()
  for (let i = 0; i < 2; i++) {
    await page.getByRole('radio', { name: 'Brighter' }).check()
    await button('Check answer').click()
    if (i === 0) await button('Next section').click()
  }
  await expect(page.getByText('2 of 3 completed')).toBeVisible()
  await button('Edit plan').click()
  await page.getByLabel('Section 1 name').fill('Shutter speed')
  await button('Done').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Quick light refresher → Shutter speed')
  await expect(dialog).not.toContainText('How lenses focus')
  await noOverflow(page)
  await page.keyboard.press('Escape')
  await button('Cancel edits').click()
  await expect(page.getByText('2 of 3 completed')).toBeVisible()
  await button('Edit plan').click()
  await page.getByLabel('Section 1 name').fill('Shutter speed')
  await button('Done').click()
  await button('Save and reset').click()
  await expect(page.getByText('1 of 3 completed')).toBeVisible()
  await page.reload()
  await expect(page.getByText('1 of 3 completed')).toBeVisible()
  await page.getByRole('button', { name: /How lenses focus/ }).click()
  await expect(page.getByRole('radio', { name: 'Brighter' })).toBeChecked()
  expect(calls).toHaveLength(3)
  await page.getByRole('button', { name: /Shutter speed/ }).click()
  await expect(page.getByRole('radio', { name: 'Brighter' })).not.toBeChecked()
  expect(calls).toHaveLength(4)
  expect(calls[3].body.objectiveTitle).toBe('Shutter speed')
})

test('a late response cannot replace a renamed section', async ({ page }) => {
  await signIn(page)
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/courses/expand', async route => {
    const { objectiveId, objectiveTitle } = route.request().postDataJSON()
    if (objectiveTitle === objectives[0].title) await held
    await route.fulfill({ json: section(objectiveId, objectiveTitle) })
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/courses/plan')
  await page.getByLabel('What you want to learn').fill('Photography')
  await button('Create my plan').click()
  const request = page.waitForRequest('**/api/courses/expand')
  await button('Start learning').click()
  await request
  await button('Edit plan').click()
  await page.getByLabel('Section 1 name').fill('Exposure')
  await button('Done').click()
  await button('Save and reset').click()
  await button('Start learning').click()
  await expect(page.getByRole('radio')).toHaveCount(3)
  const response = page.waitForResponse('**/api/courses/expand')
  release()
  await (await response).finished()
  await expect(page.getByRole('radio')).toHaveCount(3)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('jigyasa.plan.v1')!).sections['section-1'].title)).toBe('Exposure')
})

/** Use only actual keystrokes. Check the target isn't hidden behind the sticky header. */
async function tabTo(page: Page, target: import('@playwright/test').Locator, reverse = false) {
  await expect(target).toBeVisible()
  for (let i = 0; i < 35; i++) {
    if (await target.evaluate(el => el === document.activeElement)) {
      await expect(target).toHaveCSS('outline-style', 'solid')
      await expect(target).toBeInViewport()
      await expect.poll(() => target.evaluate(el => {
        const box = el.getBoundingClientRect()
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        return !!hit && el.contains(hit) && parseFloat(getComputedStyle(el).outlineWidth) >= 2
      }), { message: 'Focus must be visible on ' + target }).toBe(true)
      return
    }
    await page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab')
  }
  throw Error('Keyboard could not reach ' + target)
}

for (const width of [360, 1440]) {
  test(`keyboard-only course entry, editing, retry and completion at ${width}px`, async ({ page }) => {
    test.setTimeout(60000)
    const calls = await signIn(page, 1)
    const enter = async (name: string) => {
      await tabTo(page, page.getByRole('button', { name, exact: true }))
      await page.keyboard.press('Enter')
    }
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/courses/system-design-lb')
    await tabTo(page, page.getByRole('link', { name: /Set a learning goal/ }))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Shape your plan' })).toBeVisible()
    await tabTo(page, page.getByLabel('What you want to learn'))
    await page.keyboard.type('How cameras work')
    await tabTo(page, page.getByLabel(/What do you already know/))
    await page.keyboard.type('Basic optics')
    await tabTo(page, page.getByLabel('Language'))
    await tabTo(page, page.getByLabel('Time you have'))
    expect(calls).toHaveLength(0)
    await enter('Create my plan')
    await enter('Edit plan')
    await tabTo(page, page.getByLabel('Skip this, I already know it'))
    await page.keyboard.press('Space')
    await expect(page.getByText('2 sections, about 6 min')).toBeVisible()
    await enter('Move How lenses focus down')
    await expect(page.getByRole('button', { name: 'Move How lenses focus up' })).toBeFocused()
    await tabTo(page, page.getByLabel('Section 2 name'), true)
    await page.keyboard.press('End')
    await page.keyboard.type(' basics')
    await enter('Done')
    await enter('Start learning')
    await enter('Try again')
    for (const next of ['Next section', 'Finish plan']) {
      await tabTo(page, page.getByRole('radio', { name: 'Darker' }))
      await page.keyboard.press('Space')
      await enter('Check answer')
      await enter('Show hint')
      await enter('Show another hint')
      await expect(page.getByText('A wider opening lets in more light.', { exact: false })).toBeFocused()
      await tabTo(page, page.getByRole('radio', { name: 'Darker' }), true)
      await page.keyboard.press('ArrowDown')
      await expect(page.getByRole('radio', { name: 'Brighter' })).toBeChecked()
      await enter('Check answer')
      await enter(next)
    }
    await expect(page.getByText('You’ve finished this plan.')).toBeVisible()
    await noOverflow(page)
    expect(calls.map(call => call.path)).toEqual(['/api/courses/plan', ...Array(3).fill('/api/courses/expand')])
  })

  test(`denied expansion offers a keyboard-accessible reviewed lesson at ${width}px`, async ({ page }) => {
    const calls = await signIn(page)
    const code = width === 360 ? 'AUTH_REQUIRED' : 'QUOTA_EXCEEDED'
    let expansions = 0
    await page.route('**/api/courses/expand', route => {
      expansions++
      return route.fulfill({ status: width === 360 ? 401 : 429, json: { ok: false, code, fallbackCourseId: 'system-design-lb' } })
    })
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/courses/plan')
    await page.getByLabel('What you want to learn').fill('Photography')
    await page.getByRole('button', { name: 'Create my plan' }).click()
    await page.getByRole('button', { name: 'Start learning' }).click()
    await tabTo(page, page.getByRole('link', { name: /Open course.*Load balancing/ }))
    await noOverflow(page)
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/lessons\/lb-health$/)
    await page.goto('/courses/system-design-lb')
    await page.getByRole('link', { name: /Set a learning goal/ }).click()
    await expect(page.getByLabel('What you want to learn')).toHaveValue('Photography')
    await page.getByRole('button', { name: 'Back to your current plan' }).click()
    await expect(page.getByText('Quick light refresher')).toBeVisible()
    expect(expansions).toBe(1)
    expect(calls).toHaveLength(1)
  })
}

test('a saved networking objective requests generation once and reuses the result on refresh', async ({ page }) => {
  const calls = await signIn(page)
  await page.addInitScript(() => {
    if (localStorage.getItem('jigyasa.plan.v1')) return
    localStorage.setItem('jigyasa.plan.v1', JSON.stringify({
      version: 1, id: 'p', source: 'generated', goal: 'Distributed systems', minutes: 10,
      locale: 'en', experience: 'Beginner', progress: {}, sections: {},
      outline: ['Review basic networking concepts', 'Understand the components of a distributed system', 'Replication'].map(
        (title, i) => ({ id: 'section-' + i, title, estimatedMinutes: 3, exerciseType: 'concept_check',
          skippable: i === 0, skipped: false, expanded: i === 0 })),
    }))
  })
  await page.goto('/courses/plan')
  await page.getByRole('button', { name: 'Start learning' }).click()
  await expect(page.getByRole('radio', { name: 'Brighter' })).toBeVisible()
  expect(calls[0].body).toMatchObject({ goal: 'Distributed systems', objectiveTitle: 'Review basic networking concepts' })
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Brighter' })).toBeVisible()
  expect(calls).toHaveLength(1)
})
