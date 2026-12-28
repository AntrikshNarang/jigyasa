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

for (const width of [360, 1440]) {
  test(`All 8 visual-lab skills render & interact cleanly at ${width}px with zero paid calls`, async ({ page }) => {
    const paid = trackPaidRequests(page)
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/lab')

    // 9 skill tabs should be present dynamically from visualSkillRegistry
    await expect(page.getByRole('tab')).toHaveCount(9)

    // 1. Maths · Equivalent fractions (verify short-by-1 translucent diff then exact match)
    await page.locator('[data-skill-tab="fraction"]').click()
    await expect(page.getByTestId('skill-fraction')).toBeVisible()
    await page.locator('#fraction-guess').selectOption('1')
    await page.getByRole('button', { name: 'Check prediction' }).click()
    await expect(page.getByTestId('fraction-feedback')).toContainText('1 piece short')
    await page.getByRole('button', { name: 'Shade 2 of 4' }).click()
    await page.getByRole('button', { name: 'Check prediction' }).click()
    await expect(page.getByTestId('fraction-feedback')).toContainText('1/2 = 2/4')

    // 2. Geometry · Right triangles
    await page.locator('[data-skill-tab="triangle"]').click()
    await expect(page.getByTestId('skill-triangle')).toBeVisible()

    // 3. Physics · Uniform motion
    await page.locator('[data-skill-tab="motion"]').click()
    await expect(page.getByTestId('skill-motion')).toBeVisible()

    // 4. Biology · Animal cell
    await page.locator('[data-skill-tab="cell"]').click()
    await expect(page.getByTestId('skill-cell')).toBeVisible()

    // 5. Finance · Compound growth
    await page.locator('[data-skill-tab="growth"]').click()
    await expect(page.getByTestId('skill-growth')).toBeVisible()
    await expect(page.getByTestId('growth-ending')).toContainText('₹13,310')

    // 6. Taxation · India tax slabs
    await page.locator('[data-skill-tab="slab"]').click()
    await expect(page.getByTestId('skill-slab')).toBeVisible()
    await expect(page.getByTestId('tax-total')).toContainText('₹90,000')
    await page.getByRole('button', { name: '₹18L' }).click()
    await expect(page.getByTestId('tax-total')).toContainText('₹1,60,000')

    // 7. Chemistry · Chemical equation balancing (KaTeX mhchem + live atom dots)
    await page.locator('[data-skill-tab="balance"]').click()
    await expect(page.getByTestId('skill-balance')).toBeVisible()
    await expect(page.getByTestId('balance-equation').locator('.katex')).toBeVisible()
    await page.getByRole('button', { name: 'Increase H2 coefficient' }).click()
    await page.getByRole('button', { name: 'Increase H2O coefficient' }).click()
    await expect(page.getByTestId('balance-feedback')).toContainText('Balanced in smallest whole numbers')

    // 8. Chemistry · 2D Molecular bonds (SmilesDrawer SVG + reviewed alias lookup)
    await page.locator('[data-skill-tab="molecule"]').click()
    await expect(page.getByTestId('skill-molecule')).toBeVisible()
    await expect(page.getByTestId('molecule-svg')).toHaveAttribute('data-smiles-rendered', 'true')
    const svgChildCount = await page.getByTestId('molecule-svg').evaluate(el => el.children.length)
    expect(svgChildCount).toBeGreaterThan(0)

    await page.locator('#molecule-alias-input').fill('propanone')
    await page.getByRole('button', { name: 'Lookup' }).click()
    await expect(page.getByTestId('molecule-name')).toContainText('Acetone')
    await expect(page.getByTestId('molecule-svg')).toHaveAttribute('data-smiles-rendered', 'true')

    // Switch to Hindi and confirm zero horizontal overflow
    await page.getByRole('button', { name: /हिन्दी/ }).click()
    await expect(page.getByTestId('molecule-name')).toContainText('एसीटोन')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(paid).toEqual([])
  })
}

test('Open Sandbox & Live Mini Agent workspaces render interactively with zero auto-paid calls', async ({ page }) => {
  const paid = trackPaidRequests(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/lab')

  // Switch to Open Sandbox (Eraser-style) and verify Flow Mentor adds Server C via explicit Apply
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Visual Lab' }).click()
  await expect(page).toHaveURL(/\/lab$/)
  await expect(
    page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Visual Lab' }),
  ).toHaveAttribute('aria-current', 'location')

  await page.locator('[data-lab-workspace="sandbox"]').click()
  await expect(page.getByTestId('open-canvas-sandbox')).toBeVisible()
  await expect(page.getByTestId('flow-mentor-panel')).toBeVisible()
  await page.locator('[data-flow-guided="add-server-c"]').click()
  await expect(page.getByTestId('flow-mentor-thread')).toBeVisible()
  await expect(page.getByTestId('flow-mentor-apply-card')).toBeVisible()
  await page.getByTestId('flow-mentor-apply-btn').click()
  await expect(page.getByTestId('flow-mentor-applied-status')).toBeVisible()
  await expect(page.getByTestId('rf__node-server-c')).toBeVisible()

  // Undo restores the 4-node canvas cleanly after applying a mentor patch
  await page.getByTestId('sandbox-undo-btn').click()
  await expect(page.getByTestId('rf__node-server-c')).toHaveCount(0)

  await page.getByRole('button', { name: 'Blank' }).click()
  await page.getByRole('button', { name: 'Message Queue' }).click()
  await expect(page.locator('[data-generic-node-kind="queue"]')).toBeVisible()
  await page.getByRole('button', { name: 'Photosynthesis' }).click()
  await expect(page.locator('[data-generic-node-kind="stage"]')).toBeVisible()

  // Switch to Live Mini Agent tab (zero auto-fired paid calls until user submits)
  await page.locator('[data-lab-workspace="agent"]').click()
  await expect(page.getByTestId('mini-agent-lab')).toBeVisible()
  expect(paid).toEqual([])
})

test('In-Lesson Mentor panel proposes explicit Apply card, drops stale proposals on Reset, and makes zero paid calls for guests', async ({ page }) => {
  const paid = trackPaidRequests(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/lab')

  await page.getByRole('button', { name: 'Learn' }).click()
  await expect(page.getByTestId('mentor-panel')).toBeVisible()

  // Guided chip shows Proposed Change card WITHOUT mutating canvas yet and logs turn in chat thread
  await page.getByTestId('mentor-guided-primary').click()
  await expect(page.getByTestId('mentor-thread')).toBeVisible()
  await expect(page.getByTestId('mentor-apply-card')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Take Server A offline' })).toBeVisible()

  // Clicking Apply explicitly updates the live canvas
  await page.getByTestId('mentor-apply-btn').click()
  await expect(page.getByTestId('mentor-applied-status')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Restore Server A' })).toBeVisible()

  // New guided proposal is dropped cleanly when Reset advances sceneRevision
  await page.locator('[data-guided-chip="run-health"]').click()
  await expect(page.getByTestId('mentor-apply-card')).toBeVisible()
  await page.getByRole('button', { name: 'Reset' }).click()
  await expect(page.getByTestId('mentor-apply-card')).toHaveCount(0)

  // Custom question as Guest stays zero-paid and opens Sign-In-at-Intent modal (or offline notice)
  await page.locator('#mentor-question-input').fill('A down karo, B ko mat chhedo')
  await page.getByRole('button', { name: 'Sign in to ask' }).click()
  const gateModal = page.getByTestId('signin-gate-modal')
  const offlineToast = page.getByRole('status').filter({ hasText: /Sign in required/i })
  await expect(gateModal.or(offlineToast)).toBeVisible()
  if (await gateModal.isVisible()) {
    await expect(gateModal).toContainText('A down karo, B ko mat chhedo')
    await expect(page.getByTestId('signin-gate-google-btn')).toHaveAttribute('href', /^\/auth\/signin\?/)
    await page.getByTestId('signin-gate-free-btn').click()
  }
  expect(paid).toEqual([])
})
