import { formatCents } from '../lib/money'

/**
 * An amount of money, set the way money apps set it: dollars in full, cents small and raised
 * ($25⁰⁰). Screen readers, and text search, get the ordinary "$25.00" from a visually hidden copy;
 * the styled version is hidden from them so it isn't read twice.
 */
export function Money({ cents, className = '' }: { cents: number; className?: string }) {
  const text = formatCents(cents)
  const dot = text.lastIndexOf('.')
  return (
    <span className={`font-display font-bold whitespace-nowrap tabular-nums ${className}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.slice(0, dot)}
        <span className="ml-[0.06em] inline-block align-[0.55em] text-[0.5em] leading-none">
          {text.slice(dot + 1)}
        </span>
      </span>
    </span>
  )
}
