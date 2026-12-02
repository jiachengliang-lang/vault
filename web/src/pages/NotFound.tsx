import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'
import { Icon } from '../components/ui/Icon'
import { Wordmark } from '../components/Wordmark'

export function NotFound() {
  return (
    <div className="min-h-dvh">
      <header className="bg-shell">
        <div className="mx-auto max-w-5xl px-4 py-3.5">
          <Wordmark />
        </div>
      </header>
      <main className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-20 text-center">
        <Icon name="ticket" className="size-10 -rotate-12 text-ticket-ink" />
        <PageHeading>Page not found</PageHeading>
        <p className="text-muted">
          There’s nothing at this address. Maybe the ticket was mistyped?
        </p>
        <Link to="/" className="font-semibold text-link underline hover:decoration-2">
          Go to checkout
        </Link>
      </main>
    </div>
  )
}
