import { Link } from 'react-router-dom'
import { PageHeading } from '../components/PageHeading'

export function NotFound() {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-16 text-center">
      <PageHeading>Page not found</PageHeading>
      <p className="text-muted">There’s nothing at this address.</p>
      <Link to="/" className="font-medium text-accent underline underline-offset-4">
        Go to checkout
      </Link>
    </main>
  )
}
