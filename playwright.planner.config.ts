import { defineConfig } from '@playwright/test'

// Separate server so the mock-free route tests can never reuse a live developer preview.
const baseURL = 'http://127.0.0.1:3151'
export default defineConfig({
  testDir: './tests/planner-browser',
  use: { baseURL },
  expect: { timeout: 15_000 },
  timeout: 60_000,
  webServer: {
    command: 'npm run dev -- --hostname 127.0.0.1 --port 3151',
    url: baseURL,
    reuseExistingServer: false,
    env: { PLANNER_DEV_LIVE: '', JIGYASA_DEV_LIVE: '', JIGYASA_DEV_MENTOR: '', SARVAM_KEY: '', SARVAM_API_KEY: '' },
  },
})
