import { useQuery } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { getProfile } from '../api/vault'
import { SignIn } from '../pages/SignIn'
import { Root } from '../Root'
import { renderApp } from '../test/renderApp'
import { server } from '../test/server'
import { makeToken } from '../test/tokens'
import { useSession } from './useAuth'
import { RequireAuth } from './RequireAuth'

async function signInWith(token: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByLabelText('Access token'), token)
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  return user
}

describe('sign-in', () => {
  it('sends a signed-out visitor to sign in, then back to the page they wanted', async () => {
    const { router } = renderApp('/orders')
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()

    await signInWith(makeToken())

    expect(await screen.findByRole('heading', { name: 'Orders' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/orders')
    expect(sessionStorage.getItem('vault.token')).not.toBeNull()
  })

  it('rejects a garbage token with a message linked to the field', async () => {
    renderApp('/signin')
    await signInWith('not a token')

    const field = screen.getByLabelText('Access token')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription(/three parts/)
    expect(sessionStorage.getItem('vault.token')).toBeNull()
  })

  it('rejects an expired token', async () => {
    renderApp('/signin')
    await signInWith(makeToken({ exp: Math.floor(Date.now() / 1000) - 10 }))
    expect(screen.getByLabelText('Access token')).toHaveAccessibleDescription(/expired/)
  })

  it('signing out clears the token and returns to sign in', async () => {
    renderApp('/signin')
    const user = await signInWith(makeToken())
    await user.click(await screen.findByRole('button', { name: 'Sign out' }))

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText('You signed out.')).toBeInTheDocument()
    expect(sessionStorage.getItem('vault.token')).toBeNull()
  })

  it('stays signed in across a reload of the tab', async () => {
    sessionStorage.setItem('vault.token', makeToken())
    renderApp('/profile')
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument()
  })
})

// A component that fetches, to check the app-wide 401 handling without depending on a real page.
function ProfileProbe() {
  const { token } = useSession()
  useQuery({ queryKey: ['probe'], queryFn: () => getProfile(token) })
  return <p>probing</p>
}

describe('expired sessions', () => {
  it('a 401 from any request signs the user out with an explanation', async () => {
    server.use(
      http.get('/v1/me/profile', () =>
        HttpResponse.json({ error: 'invalid token' }, { status: 401 }),
      ),
    )
    sessionStorage.setItem('vault.token', makeToken())
    const router = createMemoryRouter(
      [
        {
          element: <Root />,
          children: [
            { path: '/signin', element: <SignIn /> },
            {
              path: '/probe',
              element: (
                <RequireAuth>
                  <ProfileProbe />
                </RequireAuth>
              ),
            },
          ],
        },
      ],
      { initialEntries: ['/probe'] },
    )
    render(<RouterProvider router={router} />)

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByText(/no longer valid/)).toBeInTheDocument()
    await waitFor(() => expect(sessionStorage.getItem('vault.token')).toBeNull())
  })
})
