import { test, expect, type Page } from '@playwright/test'

function trackPaidRequests(page: Page) {
  const paid: string[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (url.hostname === 'api.sarvam.ai' || url.pathname.startsWith('/api/')) paid.push(url.pathname)
  })
  return paid
}

for (const width of [360, 1440]) {
  test(`Draw palette, reversed edge hint, repair 3/3, Hindi labels & Reset at ${width}px`, async ({ page }) => {
    const paid = trackPaidRequests(page)
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/lab')

    await expect(page.getByTestId('network-canvas')).toBeVisible()
    await expect(page.getByTestId('draw-rubric-badge')).toContainText('1/3')
    await expect(page.getByTestId('draw-palette')).toBeVisible()
    await expect(page.locator('[data-canvas-node="B"]')).toHaveCount(0)

    // Add missing Server B via accessible button (keyboard / touch parity)
    await page.getByRole('button', { name: 'Add Server B' }).click()
    await expect(page.locator('[data-canvas-node="B"]')).toBeVisible()
    await expect(page.getByTestId('draw-palette')).toHaveCount(0)

    // Attempt reversed connection (B -> LB) -> specific direction hint alert without mutating scene
    await page.getByRole('button', { name: 'Try reversed B → LB' }).click()
    const alert = page.getByTestId('canvas-rejection')
    await expect(alert).toBeVisible()
    await expect(alert).toContainText('Client → Load balancer → Server')
    await expect(page.getByTestId('draw-rubric-badge')).toContainText('1/3')

    // Valid repair: Connect Load balancer -> Server B -> rubric passes 3/3
    await page.getByRole('button', { name: /Connect Load balancer → Server B/ }).click()
    await expect(page.getByTestId('draw-rubric-badge')).toContainText('3/3')
    await expect(page.getByTestId('canvas-rejection')).toHaveCount(0)

    // Drag Server A slightly and verify all 3 logical edges stay connected
    const serverA = page.locator('[data-canvas-node="A"]')
    const box = await serverA.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
    await page.mouse.down()
    await page.mouse.move(box!.x + box!.width / 2 + 24, box!.y + box!.height / 2 + 12, { steps: 5 })
    await page.mouse.up()
    await expect(page.getByTestId('draw-rubric-badge')).toContainText('3/3')

    // Switch to Hindi and verify clean layout with zero horizontal overflow
    await page.getByRole('button', { name: /हिन्दी/ }).click()
    await expect(page.getByTestId('draw-rubric-badge')).toContainText('जाँच: 3/3')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)

    // Reset returns Server B to palette cleanly
    await page.getByRole('button', { name: 'रीसेट' }).click()
    await expect(page.getByTestId('draw-palette')).toBeVisible()
    await expect(page.getByTestId('draw-rubric-badge')).toContainText('जाँच: 1/3')
    expect(paid).toEqual([])
  })
}

test('Learn mode respects reduced motion and makes zero paid calls', async ({ page }) => {
  const paid = trackPaidRequests(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/lab')

  await page.getByRole('button', { name: 'Learn' }).click()
  await page.getByRole('button', { name: 'Send request' }).click()
  await expect(page.getByTestId('canvas-trace')).toContainText('Request 1 routed to Server A')
  await expect(page.locator('.jigyasa-rf-edge-active').first()).toHaveCSS('animation-name', 'none')
  expect(paid).toEqual([])
})
