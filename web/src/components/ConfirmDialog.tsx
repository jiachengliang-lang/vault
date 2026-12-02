import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from './ui/Button'
import { TextField } from './ui/TextField'

interface Props {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  /** The person must type this exactly before the confirm button is enabled. */
  confirmText: string
  busy?: boolean
  /** Shown inside the dialog, e.g. when the action failed. */
  error?: ReactNode
  onConfirm: () => void
  onCancel: () => void
}

/**
 * A modal confirmation built on the native <dialog>: showModal() traps focus and makes the rest of
 * the page inert, and Escape closes it. Focus goes back to whatever opened it when it closes.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  confirmText,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [typed, setTyped] = useState('')
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      opener.current = document.activeElement as HTMLElement | null
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
      opener.current?.focus()
    }
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault() // Escape: let the parent decide, so state and the dialog stay in step
        if (!busy) onCancel()
      }}
      onClose={() => setTyped('')}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-(--radius-card) border border-border bg-surface p-6 text-fg shadow-(--shadow-paper) backdrop:bg-[rgb(var(--vault-shadow)/0.55)]"
    >
      <form
        method="dialog"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (typed === confirmText && !busy) onConfirm()
        }}
      >
        <h2 id={titleId} className="text-xl font-bold">
          {title}
        </h2>
        <div className="space-y-2">{children}</div>
        <TextField
          label={`Type ${confirmText} to confirm`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        {error}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={typed !== confirmText} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </dialog>
  )
}
