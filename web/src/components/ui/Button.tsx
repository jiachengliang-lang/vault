import type { ButtonHTMLAttributes } from 'react'
import { Spinner } from './Spinner'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'shell'

const variants: Record<Variant, string> = {
  // The one orange thing on a screen: the action the page exists for.
  primary:
    'bg-accent text-accent-fg shadow-[0_2px_8px_-2px_rgb(194_65_12/0.45)] hover:bg-accent-hover',
  secondary: 'border border-border bg-surface text-fg hover:border-muted hover:bg-sunken',
  danger: 'bg-danger text-surface hover:brightness-110',
  ghost: 'text-fg hover:bg-sunken',
  // For the teal header bar.
  shell: 'border border-shell-line text-shell-fg hover:bg-shell-line',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  /** Shows a spinner and disables the button. The label stays, so screen readers still hear it. */
  loading?: boolean
}

export function Button({
  variant = 'primary',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 font-semibold transition-[background-color,border-color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-55 disabled:active:translate-y-0 ${variants[variant]} ${className}`}
      {...rest}
    >
      {loading && <Spinner label={null} />}
      {children}
    </button>
  )
}
