import { setupWorker } from 'msw/browser'
import { TOKEN_STORAGE_KEY } from '../auth/context'
import { handlers, onStateChange, restore, snapshot } from '../mocks/handlers'
import { makeDemoToken } from './config'

const STATE_KEY = 'vault.demo.state'

/**
 * Starts the simulated gateway: the same fake the tests use, run by MSW's service worker, so the
 * app's fetch calls are answered in the browser. What the fake stores is kept in sessionStorage, so
 * a reload keeps your orders, and a new tab starts fresh. Visitors start signed in as a new user.
 */
export async function startDemo() {
  try {
    const saved = sessionStorage.getItem(STATE_KEY)
    if (saved) restore(saved)
  } catch {
    // Unreadable or missing: start empty.
  }
  onStateChange(() => {
    try {
      sessionStorage.setItem(STATE_KEY, snapshot())
    } catch {
      // Storage full or blocked: the demo still works, it just won't survive a reload.
    }
  })
  await setupWorker(...handlers).start({ onUnhandledFrame: 'bypass', quiet: true })
  if (!sessionStorage.getItem(TOKEN_STORAGE_KEY)) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, makeDemoToken())
  }
}
