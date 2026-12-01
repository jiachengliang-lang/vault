import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth, useSession } from '../auth/useAuth'
import { preloadOn } from '../pageModules'
import { ErrorBoundary } from './ErrorBoundary'
import { ThemeToggle } from './ThemeToggle'
import { Button } from './ui/Button'

const links = [
  { to: '/', label: 'Checkout', end: true, page: 'checkout' },
  { to: '/orders', label: 'Orders', end: false, page: 'orders' },
  { to: '/profile', label: 'Profile', end: false, page: 'profile' },
] as const

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-bg text-fg' : 'text-muted hover:text-fg'}`

export function Layout() {
  const session = useSession()
  const { signOut } = useAuth()
  const { pathname } = useLocation()
  // The phone menu remembers the page it was opened on, so navigating anywhere closes it.
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null)
  const menuOpen = menuOpenOn === pathname

  return (
    <div className="min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to main content
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <Link to="/" className="mr-auto text-lg font-bold tracking-tight">
            Vault
          </Link>
          <Button
            variant="secondary"
            className="md:hidden"
            aria-expanded={menuOpen}
            aria-controls="main-nav"
            onClick={() => setMenuOpenOn(menuOpen ? null : pathname)}
          >
            Menu
          </Button>
          <nav
            id="main-nav"
            aria-label="Main"
            className={`${menuOpen ? 'flex' : 'hidden'} w-full flex-col gap-3 md:flex md:w-auto md:flex-row md:items-center`}
          >
            <ul className="flex flex-col gap-1 md:flex-row">
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink to={l.to} end={l.end} className={linkClass} {...preloadOn(l.page)}>
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-2 border-t border-border pt-3 md:border-0 md:pt-0">
              <ThemeToggle />
              <span className="text-sm text-muted" title={session.userId}>
                <span className="sr-only">Signed in as user </span>
                {session.userId.slice(0, 8)}
              </span>
              <Button variant="ghost" onClick={() => signOut('You signed out.')}>
                Sign out
              </Button>
            </div>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-8 focus:outline-none">
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  )
}
