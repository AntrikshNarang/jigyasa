import { test, expect } from '@playwright/test'
import { topicOutline, topicSection } from '../../src/learning/plannerSamples'

for (const locale of ['en', 'hi'] as const) {
  for (const goal of ['Physics', 'Chemistry', 'Maths', 'Biology', 'HTTP caching', 'Public speaking']) {
    test(`real planner routes complete ${goal} in ${locale}`, async ({ page }) => {
      const hi = locale === 'hi'
      const width = hi ? 360 : 1440
      await page.setViewportSize({ width, height: 860 })
      const operations: string[] = []
      page.on('request', request => {
        const path = new URL(request.url()).pathname
        if (path.startsWith('/api/')) operations.push(path)
      })
      await page.goto('/courses/plan')
      await expect(page.getByText(/Topic samples use no credits/)).toBeVisible()
      await page.getByLabel('What you want to learn').fill(goal)
      await page.getByLabel('Language').selectOption(locale)
      const button = (name: string) => page.getByRole('button', { name, exact: true })
      await button(hi ? 'मेरा प्लान बनाएँ' : 'Create my plan').click()
      const outline = topicOutline(goal, '', 20, locale)!
      await button(hi ? 'सीखना शुरू करें' : 'Start learning').click()
      for (const [index, item] of outline.entries()) {
        const card = topicSection(goal, item.id, locale, item.title)!
        const answer = card.options.find(o => o.id === card.correctOptionId)!
        await page.getByRole('radio', { name: answer.label, exact: true }).check()
        expect(operations).toEqual(['/api/courses/plan', ...Array(index + 1).fill('/api/courses/expand')])
        await button(hi ? 'जवाब जाँचें' : 'Check answer').click()
        await expect(page.getByText(card.explanation, { exact: true })).toBeVisible()
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        if (index === 0) await page.reload()
        await button(index < outline.length - 1 ? hi ? 'अगला भाग' : 'Next section' : hi ? 'प्लान पूरा करें' : 'Finish plan').click()
      }
      await expect(page.getByText(hi ? '3 में से 3 भाग पूरे हुए' : '3 of 3 completed')).toBeVisible()
      expect(operations).toHaveLength(4)
    })
  }
}
