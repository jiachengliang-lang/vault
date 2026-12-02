import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth, useSession } from '../auth/useAuth'
import { preloadOn } from '../pageModules'
import { ErrorBoundary } from './ErrorBoundary'
import { ThemeToggle } from './ThemeToggle'
import { Icon } from './ui/Icon'
import { Wordmark } from './Wordmark'
import { Button } from './ui/Button'

const links = [
  { to: '/', label: 'Checkout', end: true, page: 'checkout' },
  { to: '/orders', label: 'Orders', end: false, page: 'orders' },
  { to: '/profile', label: 'Profile', end: false, page: 'profile' },
] as const

// The current page reads in full white with an orange underline; the others sit back in the teal.
const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block rounded-md px-3 py-2 font-semibold transition-colors duration-150 md:rounded-none md:px-1 md:py-1 ${
    isActive
      ? 'bg-shell-line text-shell-fg md:bg-transparent md:shadow-[inset_0_-2px_0_var(--vault-shell-accent)]'
      : 'text-shell-muted hover:text-shell-fg'
  }`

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
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow-(--shadow-paper)"
      >
        Skip to main content
      </a>
      <header className="bg-shell text-shell-fg">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link to="/" className="mr-auto rounded-md">
            <Wordmark />
          </Link>
          <Button
            variant="shell"
            className="md:hidden"
            aria-expanded={menuOpen}
            aria-controls="main-nav"
            onClick={() => setMenuOpenOn(menuOpen ? null : pathname)}
          >
            <Icon name="menu" className="size-5" />
            Menu
          </Button>
          <nav
            id="main-nav"
            aria-label="Main"
            className={`${menuOpen ? 'flex' : 'hidden'} w-full flex-col gap-3 pb-2 md:flex md:w-auto md:flex-row md:items-center md:gap-6 md:pb-0`}
          >
            <ul className="flex flex-col gap-1 md:flex-row md:gap-5">
              {links.map((l) => (
                <li key={l.to}>
                  <NavLink to={l.to} end={l.end} className={linkClass} {...preloadOn(l.page)}>
                    {l.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-3 border-t border-shell-line pt-3 md:border-0 md:pt-0">
              <ThemeToggle />
              <span className="font-mono text-sm text-shell-muted" title={session.userId}>
                <span className="sr-only">Signed in as user </span>
                {session.userId.slice(0, 8)}
              </span>
              <Button
                variant="shell"
                className="ml-auto md:ml-0"
                onClick={() => signOut('You signed out.')}
              >
                Sign out
              </Button>
            </div>
          </nav>
        </div>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-4 py-8 focus:outline-none sm:py-10"
      >
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  )
}
