import { Card } from '../components/ui/Card'

/** A page that exists in the navigation but isn't built yet. */
export function Placeholder({ title }: { title: string }) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <Card>
        <p className="text-muted">This page isn’t built yet.</p>
      </Card>
    </div>
  )
}
