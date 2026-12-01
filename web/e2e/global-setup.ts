import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const repoRoot = fileURLToPath(new URL('../..', import.meta.url))

// Builds tokengen once, so each test can mint a token for a fresh user in milliseconds. Every test
// gets its own user: one journey deletes its account, and tests run in parallel.
export default function globalSetup() {
  execFileSync('go', ['build', '-o', 'bin/tokengen', './cmd/tokengen'], {
    cwd: repoRoot,
    stdio: 'inherit',
  })
}
