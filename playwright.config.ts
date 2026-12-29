import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:3150'
export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  // The first visit to each page waits for the development server to compile it.
  expect: { timeout: 15_000 },
  webServer: { command: 'npm run dev -- --hostname 127.0.0.1 --port 3150', url: baseURL,
    // Browser tests must stay hermetic & never reach paid providers or external Supabase, whatever .env says.
    env: {
      PLANNER_DEV_LIVE: '0',
      JIGYASA_DEV_LIVE: '0',
      JIGYASA_DEV_MENTOR: '0',
      NEXT_PUBLIC_SUPABASE_URL: '',
      NEXT_PUBLIC_SUPABASE_PROJECT_ID: '',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
    }, reuseExistingServer: !process.env.CI },
})
