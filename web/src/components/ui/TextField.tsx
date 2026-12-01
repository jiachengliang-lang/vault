import { useId } from 'react'
import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react'

interface FieldProps {
  label: string
  /** Help text under the field. */
  hint?: string
  /** An error under the field. Also marks the field invalid for assistive tech. */
  error?: string | null
}

type InputProps = FieldProps & { multiline?: false } & InputHTMLAttributes<HTMLInputElement>
type TextareaProps = FieldProps & { multiline: true } & TextareaHTMLAttributes<HTMLTextAreaElement>

const control =
  'w-full rounded-lg border bg-surface px-3 py-2 text-fg placeholder:text-muted focus-visible:outline-2'

/** A labeled input or textarea, with its hint and error linked by aria-describedby. */
export function TextField(props: InputProps | TextareaProps) {
  const { label, hint, error, id: givenId, className = '', multiline, ...rest } = props
  const generated = useId()
  const id = givenId ?? generated
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined
  const border = error ? 'border-danger' : 'border-border'

  const shared = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    className: `${control} ${border} ${className}`,
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...shared} />
      ) : (
        <input {...(rest as InputHTMLAttributes<HTMLInputElement>)} {...shared} />
      )}
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
