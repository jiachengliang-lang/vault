import { defineConfig, devices } from '@playwright/test'

// The public demo build (`npm run build:demo`), where the gateway is simulated in the browser. No
// back end needed, so CI runs this in the web job. DEMO_URL runs it against a deployed copy instead,
// e.g. DEMO_URL=https://vault-demo-aru.pages.dev
const deployed = process.env.DEMO_URL
export default defineConfig({
  testDir: './e2e-demo',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: deployed ?? 'http://localhost:4174', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: deployed
    ? undefined
    : {
        command: 'npm run preview:demo',
        url: 'http://localhost:4174',
        reuseExistingServer: !process.env.CI,
      },
})
