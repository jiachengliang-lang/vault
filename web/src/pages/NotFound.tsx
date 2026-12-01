import { Link } from 'react-router-dom'

export function NotFound() {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted">There’s nothing at this address.</p>
      <Link to="/" className="font-medium text-accent underline underline-offset-4">
        Go to checkout
      </Link>
    </main>
  )
}
