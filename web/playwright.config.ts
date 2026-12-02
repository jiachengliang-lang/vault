import { defineConfig, devices } from '@playwright/test'

// Runs against the real stack (`make up`, `make topics`, `make run` in the repo root). The dev server
// proxies /v1 to VAULT_GATEWAY (default http://localhost:8080), exactly as in development.
// BASE_URL points the tests at an app that's already served instead, such as the production build
// served by the gateway (WEB_DIR), locally or on AWS; then no dev server starts.
const baseURL = process.env.BASE_URL ?? 'http://localhost:5173'
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run dev', url: baseURL, reuseExistingServer: !process.env.CI },
})
