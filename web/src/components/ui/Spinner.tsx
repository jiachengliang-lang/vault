/** A small spinner. label is read by screen readers; pass label={null} when the text beside it says it already. */
export function Spinner({ label = 'Loading' }: { label?: string | null }) {
  return (
    <span className="inline-flex items-center" role={label ? 'status' : undefined}>
      <span
        aria-hidden="true"
        className="size-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"
      />
      {label && <span className="sr-only">{label}</span>}
    </span>
  )
}
