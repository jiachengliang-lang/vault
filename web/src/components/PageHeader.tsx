import type { ReactNode } from 'react'
import { PageHeading } from './PageHeading'

/**
 * The top of a page, on the teal band: an optional line above the title (a back link), the title,
 * and a one-sentence lead. The content after it overlaps the band's lower edge (see .band-overlap).
 */
export function PageHeader({
  title,
  lead,
  before,
}: {
  title: string
  lead?: ReactNode
  before?: ReactNode
}) {
  return (
    <div className="band -mt-8 space-y-2 pt-8 pb-20 text-shell-fg sm:-mt-10 sm:pt-10">
      {before}
      <PageHeading>{title}</PageHeading>
      {lead && <p className="max-w-2xl text-shell-muted">{lead}</p>}
    </div>
  )
}
