import { useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { ThemeToggle } from '../components/ThemeToggle'
import { Alert } from '../components/ui/Alert'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { TextField } from '../components/ui/TextField'
import { PageHeading } from '../components/PageHeading'
import { Wordmark } from '../components/Wordmark'
import { IS_DEMO, makeDemoToken } from '../demo/config'

export function SignIn() {
  const { session, signIn, notice } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)

  const from = (location.state as { from?: string } | null)?.from ?? '/'
  if (session) return <Navigate to={from} replace />

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const problem = signIn(token)
    if (problem) {
      setError(problem)
      return
    }
    navigate(from, { replace: true })
  }

  return (
    <div className="min-h-dvh">
      {/* The teal band runs behind the top of the card, so sign-in reads as the same place as the app. */}
      <header className="bg-shell pb-24">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3.5">
          <Wordmark />
          <ThemeToggle />
        </div>
      </header>
      <div className="mx-auto -mt-20 max-w-lg px-4 pb-10">
        <main>
          <Card className="space-y-5">
            <PageHeading>Sign in</PageHeading>
            {notice && <Alert tone="info">{notice}</Alert>}
            <p className="text-muted">
              Vault has no login service: tokens come from <code>go run ./cmd/tokengen</code>. Paste
              one below. It stays in this tab only and is cleared when you close it.
            </p>
            <form onSubmit={submit} noValidate className="space-y-4">
              <TextField
                multiline
                label="Access token"
                rows={4}
                value={token}
                onChange={(e) => {
                  setToken(e.target.value)
                  setError(null)
                }}
                error={error}
                autoComplete="off"
                spellCheck={false}
                required
                className="font-mono text-sm break-all"
              />
              <Button type="submit" className="w-full">
                Sign in
              </Button>
            </form>
            {IS_DEMO && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  signIn(makeDemoToken())
                  navigate(from, { replace: true })
                }}
              >
                Start a new demo session
              </Button>
            )}
          </Card>
        </main>
      </div>
    </div>
  )
}
