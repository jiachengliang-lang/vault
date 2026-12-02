import type { HTMLAttributes } from 'react'

/**
 * A sheet of paper on the page: white, a hairline edge, and a soft shadow. Never nest one in another.
 * flush drops the padding, for content that runs edge to edge (a table).
 */
export function Card({
  className = '',
  flush = false,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { flush?: boolean }) {
  return (
    <div
      className={`rounded-(--radius-card) border border-border bg-surface shadow-(--shadow-paper) ${flush ? '' : 'p-5 sm:p-6'} ${className}`}
      {...rest}
    />
  )
}
