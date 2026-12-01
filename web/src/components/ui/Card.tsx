import type { HTMLAttributes } from 'react'

export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-(--radius-card) border border-border bg-surface p-5 shadow-sm sm:p-6 ${className}`}
      {...rest}
    />
  )
}
