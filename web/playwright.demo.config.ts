import { defineConfig, devices } from '@playwright/test'

// The public demo build (`npm run build:demo`), where the gateway is simulated in the browser. No
// back end needed, so CI runs this in the web job.
export default defineConfig({
  testDir: './e2e-demo',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4174', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run preview:demo',
    url: 'http://localhost:4174',
    reuseExistingServer: !process.env.CI,
  },
})
