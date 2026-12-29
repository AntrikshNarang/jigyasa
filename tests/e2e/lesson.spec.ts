import { test, expect, type Page } from '@playwright/test'

function trackPaidRequests(page: Page) {
  const paid: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.hostname === 'api.sarvam.ai' || url.pathname.startsWith('/api/')) paid.push(url.pathname)
  })
  return paid
}

test('catalogue, goal, lab and fallbacks work at 360px with zero paid requests', async ({ page }) => {
  const paid = trackPaidRequests(page)
  const width = 360
  await page.setViewportSize({ width, height: 740 })
  await page.goto('/')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  await page.keyboard.press('Tab')
  await page.getByLabel('Learning goal').focus()
  await expect(page.locator('.composer')).toHaveCSS('outline-style', 'solid')
  await page.getByLabel('Learning goal').fill('गति कैसे बदलती है?')
  await page.getByLabel('Preferred language').selectOption('Hindi')
  await page.getByRole('button', { name: 'Create learning plan' }).click()
  await expect(page).toHaveURL(/\/courses\/plan$/)
  await page.goto('/')
  await expect(page.getByLabel('Learning goal')).toHaveValue('गति कैसे बदलती है?')
  await page.getByRole('slider').press('ArrowRight')
  await expect(page.locator('output')).toContainText('18 m')
  await page.getByRole('button', { name: 'Maths', exact: true }).click()
  await expect(page.locator('output')).toContainText('2/4')
  await page.getByRole('button', { name: 'Computing', exact: true }).click()
  await expect(page.getByRole('link', { name: /Open interactive simulator/ })).toHaveAttribute(
    'href',
    '/lessons/lb-health',
  )
  await page.getByRole('link', { name: /Load balancing & failover/ }).click()
  await expect(page.getByText('What you’ll learn')).toBeVisible()
  await expect(page.getByText('lb-health@1')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  await page.getByRole('link', { name: /health checks/i }).click()
  await expect(page.getByText('Send request', { exact: false }).first()).toBeVisible()
  for (const path of ['/courses/missing', '/lessons/lb-health@999', '/lessons/lb-health%40999']) {
    await page.goto(path)
    await expect(page.getByText('This content is unavailable')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    const home = await page.getByRole('link', { name: '← Home' }).boundingBox()
    expect(home!.height).toBeGreaterThanOrEqual(44)
    await page.getByRole('link', { name: 'Try load balancing' }).click()
    await expect(page).toHaveURL(/\/lessons\/lb-health$/)
  }
  expect(paid).toEqual([])
})

for (const width of [360, 1440])
  for (const locale of ['en', 'hi']) {
    test('guest completes lesson at ' + width + 'px in ' + locale, async ({ page }, info) => {
      const paid = trackPaidRequests(page)
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      const entry = page.getByRole('link', { name: 'Try load balancing' })
      await expect(entry).toBeInViewport()
      await expect(page.getByText(/₹/)).toHaveCount(0)
      await entry.press('Enter')
      await page.getByLabel('Lesson language').selectOption(locale)
      const hi = locale === 'hi'
      const button = (name: string | RegExp) =>
        page.getByRole('button', { name, exact: typeof name === 'string' })
      const submit = button(hi ? 'जवाब चेक करें' : 'Check prediction')
      const controls = page.getByTestId('canvas-accessible-controls')
      const primary = controls.getByRole('button').first()
      const trace = page.getByTestId('canvas-trace')
      const capture = async (mode: string) => {
        await page.evaluate(() => document.fonts.ready)
        await expect(page.locator('.react-flow__node').first()).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        expect(
          await page
            .locator('.lp-task,.lp-path,.lp-bar,.lp-task label,.react-flow__node strong')
            .evaluateAll((els) =>
              els.filter((e) => e.scrollWidth > e.clientWidth + 2).map((e) => e.className),
            ),
        ).toEqual([])
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.screenshot({
          path: info.outputPath(mode + '-' + locale + '-' + width + '.png'),
          fullPage: true,
        })
      }
      await primary.press('Enter')
      await expect(trace).toContainText('Server A')
      await expect(page.locator('.jigyasa-rf-edge-active').first()).toHaveCSS('animation-name', 'none')
      await primary.press('Enter')
      await expect(trace).toContainText('Server B')
      await primary.press('Enter')
      await expect(submit).toBeDisabled()
      await page.getByRole('radio', { name: 'Server B' }).press('Space')
      await page.reload()
      await expect(page.getByRole('radio', { name: 'Server B' })).toBeChecked()
      await expect(page.getByLabel('Lesson language')).toHaveValue(locale)
      await expect(page.getByText(/The health check removes/)).toHaveCount(0)
      await capture('learn')
      await submit.press('Enter')
      await page.reload()
      await expect(page.getByRole('heading', { name: hi ? 'बिल्कुल सही।' : 'You got it.' })).toBeVisible()
      await expect(trace).toContainText('Server B')
      await button(/Draw पर जाएँ|Continue to Draw/).click()
      await expect(page.getByTestId('draw-palette')).toBeVisible()
      await capture('draw')
      await page.getByTestId('draw-palette').getByRole('button').click()
      await controls.getByRole('button', { name: /Try reversed|उल्टा/ }).click()
      await expect(page.getByTestId('canvas-rejection')).toBeVisible()
      await primary.click()
      await expect(page.getByTestId('draw-rubric-badge')).toContainText('3/3')
      await button(/· A (offline|बंद)/).click()
      await expect(trace).toContainText('Server B')
      await button(/· B (offline|बंद)/).click()
      await expect(trace).toContainText('Server A')
      await button(/Test पर जाएँ|Continue to Test/).click()
      await capture('test')
      await primary.press('Enter')
      await primary.press('Enter')
      await page.getByRole('radio', { name: 'Server A' }).press('Space')
      await submit.click()
      await button(hi ? 'नतीजे देखें' : 'See results').click()
      await expect(
        page.getByRole('heading', { name: hi ? 'लेसन पूरा हुआ' : 'Lesson complete' }),
      ).toBeVisible()
      await expect(page.getByText('2/2')).toBeVisible()
      expect(paid).toEqual([])
    })
  }

test('keyboard retries, guided replay and safe recovery from a retired revision', async ({ page }) => {
  await page.goto('/lessons/lb-health@1')
  const primary = page.getByTestId('canvas-accessible-controls').getByRole('button').first()
  for (let i = 0; i < 3; i++) await primary.press('Enter')
  for (let i = 0; i < 2; i++) {
    await page.getByRole('radio', { name: 'Server A' }).press('Space')
    await page.getByRole('button', { name: 'Check prediction' }).press('Enter')
    await expect(page.getByText(/A server may still/)).toBeVisible()
    if (i === 0) await page.getByRole('button', { name: 'Try again' }).press('Enter')
  }
  await page.getByRole('button', { name: 'Replay with guidance' }).press('Enter')
  await expect(page.getByTestId('canvas-trace')).toContainText('Server B')
  await page.evaluate(() => {
    const key = 'jigyasa.progress.v1.lb-health'
    const saved = JSON.parse(localStorage.getItem(key)!)
    saved.checkpoint.lessonRevision = 999
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Start fresh' }).click()
  await expect(primary).toHaveText('Send request')
})

test('workspace controls preserve progress and restart requires confirmation', async ({ page }) => {
  await page.goto('/lessons/lb-health')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Sound effects')).toHaveAttribute('aria-pressed', 'false')
  await button('Hide lesson path').click()
  await expect(page.getByRole('navigation', { name: 'Lesson path' })).toBeHidden()
  await button('Show lesson path').click()
  await button('Expand canvas').click()
  await expect(button('Exit fullscreen')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(button('Expand canvas')).toBeFocused()
  await button('Send request').click()
  await page.getByLabel('Lesson language').selectOption('hi')
  await expect(page.getByTestId('canvas-trace')).toContainText('Server A')
  await button('Start over').click()
  await button('सीखना जारी रखें').click()
  await expect(page.getByTestId('canvas-trace')).toContainText('Server A')
  await button('Start over').click()
  await page.getByRole('dialog').getByRole('button', { name: 'फिर से शुरू करें' }).click()
  await expect(page.getByTestId('canvas-trace')).not.toContainText('Server A')
})

async function tabTo(page: Page, selector: string) {
  const target = page.locator(selector).first()
  await expect(target).toBeVisible()
  for (let i = 0; i < 45; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) {
      await expect(target).toBeInViewport()
      await expect(target).toHaveCSS('outline-style', 'solid')
      expect(
        await target.evaluate((el) => {
          const r = el.getBoundingClientRect()
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
          return hit === el || el.contains(hit)
        }),
        'focused control must not be covered: ' + selector,
      ).toBe(true)
      return
    }
    await page.keyboard.press('Tab')
  }
  throw Error('Tab could not reach ' + selector)
}

async function savedAttempts(page: Page) {
  return page.evaluate(
    () => JSON.parse(localStorage.getItem('jigyasa.progress.v1.lb-health')!).checkpoint.attempts,
  )
}

for (const [width, lang] of [
  [360, 'hi'],
  [360, 'en'],
  [1440, 'hi'],
  [1440, 'en'],
] as const) {
  test(
    'keyboard-only Learn, Draw and Test with rapid Enter in ' + lang + ' at ' + width,
    async ({ page }) => {
      const paid = trackPaidRequests(page)
      await page.setViewportSize({ width, height: 740 })
      await page.goto('/lessons/lb-health')
      const enter = async (selector: string) => {
        await tabTo(page, selector)
        await page.keyboard.press('Enter')
      }
      const control = '[data-testid=canvas-accessible-controls] button'
      const advance = '.lp-task .lp-primary'
      if (lang === 'hi') {
        await tabTo(page, '.lp-language select')
        // Headless macOS Chromium cannot drive the native select popup.
        await page.getByLabel('Lesson language').selectOption('hi')
        await page.reload()
        await expect(page.getByLabel('Lesson language')).toHaveValue('hi')
      }
      for (let i = 0; i < 3; i++) await enter(control)
      await enter('.lp-task .lp-link')
      await expect(page.locator('.lp-note')).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      const focusedOption = page.locator('input[type=radio]:focus')
      await expect(focusedOption).toHaveCSS('outline-style', 'solid')
      const firstOption = await page
        .getByRole('radio', { name: 'Server A' })
        .evaluate((el) => el === document.activeElement)
      await page.keyboard.press(firstOption ? 'ArrowDown' : 'ArrowUp')
      await expect(page.getByRole('radio', { name: 'Server B' })).toBeChecked()
      await enter(advance)
      await page.keyboard.press('Enter')
      expect(await savedAttempts(page)).toHaveLength(1)
      await expect(page.locator('#task-title')).toBeFocused()
      await enter(advance)
      await enter('[data-testid=draw-palette] button')
      await enter(control)
      await enter('.lp-replays button:first-child')
      await expect(page.getByTestId('canvas-trace')).toContainText('Server B')
      await enter('.lp-replays button:last-child')
      await expect(page.getByTestId('canvas-trace')).toContainText('Server A')
      await enter(advance)
      await enter(control)
      await enter(control)
      await tabTo(page, 'input[type=radio]')
      await page.keyboard.press('Space')
      await enter(advance)
      await page.keyboard.press('Enter')
      expect(await savedAttempts(page)).toHaveLength(2)
      await enter(advance)
      await expect(page.locator('.lp-results')).toContainText('2/2')
      expect(paid).toEqual([])
    },
  )
}

test('double-click grades once and Hindi recovery preserves the language', async ({ page }) => {
  const paid = trackPaidRequests(page)
  await page.goto('/lessons/lb-health')
  await page.getByLabel('Lesson language').selectOption('hi')
  for (let i = 0; i < 3; i++) await page.getByTestId('canvas-accessible-controls').getByRole('button').click()
  await page.getByRole('radio', { name: 'Server A' }).check()
  await page.getByRole('button', { name: 'जवाब चेक करें' }).dblclick()
  expect(await savedAttempts(page)).toHaveLength(1)
  await expect(page.getByRole('button', { name: 'फिर कोशिश करें' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'फिर कोशिश करें' })).toBeVisible()
  expect(await savedAttempts(page)).toHaveLength(1)
  await page.evaluate(() => {
    const key = 'jigyasa.progress.v1.lb-health'
    const saved = JSON.parse(localStorage.getItem(key)!)
    saved.checkpoint.lessonRevision = 999
    localStorage.setItem(key, JSON.stringify(saved))
  })
  await page.reload()
  await page.getByRole('button', { name: 'शुरू से करें' }).click()
  await expect(page.getByLabel('Lesson language')).toHaveValue('hi')
  expect(paid).toEqual([])
})

test('explore search filters curated catalog & simulations cleanly at 360px and 1440px with zero paid calls', async ({ page }) => {
  const paid = trackPaidRequests(page)
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/explore')
    const search = page.getByTestId('explore-search-input')
    await expect(search).toBeVisible()
    await search.fill('DNS')
    await expect(page.getByRole('link', { name: /DNS resolution/i }).first()).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: 'Clear search' }).click()
    await expect(search).toHaveValue('')
  }
  expect(paid).toEqual([])
})

for (const width of [360, 1440]) {
  test(`new guided lessons (Fractions & Motion) complete end-to-end at ${width}px with zero paid calls`, async ({ page }) => {
    const paid = trackPaidRequests(page)
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })

    // 1. Maths: Visual Fractions (/lessons/fractions-visual)
    await page.goto('/lessons/fractions-visual')
    await expect(page.getByTestId('guided-fraction-board')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByRole('button', { name: /×3/ }).click()
    await page.getByRole('radio', { name: /exact same length/i }).check()
    await page.getByRole('button', { name: 'Check prediction' }).click()
    await expect(page.getByText('You got it.')).toBeVisible()
    await page.getByRole('button', { name: /Continue to Build/i }).click()
    // Build 2/3 = 4/6 (starts at 1/6, click +1 piece 3 times)
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Add one shaded piece' }).click()
    }
    await page.getByTestId('fraction-check-btn').click()
    await expect(page.getByText(/Exact match/i)).toBeVisible()
    await page.getByRole('button', { name: /Continue to Challenge/i }).click()
    // Switch to Hindi on Step 3 to verify bilingual support
    await page.getByLabel('Lesson language').selectOption('hi')
    await page.getByRole('radio', { name: '10/12' }).check()
    await page.getByRole('button', { name: 'जवाब चेक करें' }).click()
    await page.getByRole('button', { name: 'नतीजे देखें' }).click()
    await expect(page.getByRole('heading', { name: 'लेसन पूरा हुआ' })).toBeVisible()

    // 2. Physics: Speed, unit conversion & motion (/lessons/motion-speed)
    await page.goto('/lessons/motion-speed')
    await expect(page.getByTestId('guided-motion-board')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.getByTestId('motion-run-btn').click()
    await page.getByRole('radio', { name: '80 m' }).check()
    await page.getByRole('button', { name: 'Check prediction' }).click()
    await page.getByRole('button', { name: /Continue to Build/i }).click()
    // Step 2: 36 km/h (= 10 m/s) * 6 s = 60 m
    await page.getByLabel('Time').fill('6')
    await page.getByTestId('motion-test-run-btn').click()
    await expect(page.getByTestId('canvas-trace')).toContainText('Exact hit!')
    await page.getByRole('button', { name: /Continue to Challenge/i }).click()
    await page.getByRole('radio', { name: '100 m' }).check()
    await page.getByRole('button', { name: 'Check prediction' }).click()
    await page.getByRole('button', { name: 'See results' }).click()
    await expect(page.getByRole('heading', { name: 'Lesson complete' })).toBeVisible()

    expect(paid).toEqual([])
  })
}
