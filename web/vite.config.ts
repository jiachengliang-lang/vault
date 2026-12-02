import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The API has no CORS headers, so the browser must reach it on the page's own origin. In development
// the dev server forwards /v1 to the gateway; in production the gateway serves the built app itself.
// VAULT_GATEWAY overrides the target, e.g. when port 8080 is taken: VAULT_GATEWAY=http://localhost:18080
const gateway = process.env.VAULT_GATEWAY ?? 'http://localhost:8080'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // dist/.vite/manifest.json maps each page to its chunks; scripts/check-bundle.ts reads it.
  build: { manifest: true },
  server: {
    port: 5173,
    proxy: { '/v1': gateway },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // e2e/ holds the Playwright tests, which run against the real stack with `npx playwright test`.
    exclude: ['**/node_modules/**', 'e2e/**', 'e2e-demo/**'],
  },
})
