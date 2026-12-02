import { useId } from 'react'
import type { InputHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { Icon } from './Icon'

interface FieldProps {
  label: string
  /** Help text under the field. */
  hint?: string
  /** An error under the field. Also marks the field invalid for assistive tech. */
  error?: string | null
  /** A unit shown inside the input before the value, e.g. "$". Visual only: the label names it. */
  prefix?: string
  /** "hero": large, bold figures, for the one number a page is about (the amount to pay). */
  emphasis?: 'normal' | 'hero'
}

type InputProps = FieldProps & { multiline?: false } & InputHTMLAttributes<HTMLInputElement>
type TextareaProps = FieldProps & { multiline: true } & TextareaHTMLAttributes<HTMLTextAreaElement>

const control =
  'w-full rounded-xl border-[1.5px] bg-surface px-3 py-2.5 text-fg transition-colors duration-150 placeholder:text-muted/80 hover:border-muted focus-visible:border-accent focus-visible:outline-2'

/** A labeled input or textarea, with its hint and error linked by aria-describedby. */
export function TextField(props: InputProps | TextareaProps) {
  const {
    label,
    hint,
    error,
    id: givenId,
    className = '',
    multiline,
    prefix,
    emphasis = 'normal',
    ...rest
  } = props
  const hero = emphasis === 'hero'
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
    className: `${control} ${border} ${hero ? 'py-3 font-display text-[2.5rem] leading-tight font-bold tracking-tight tabular-nums' : ''} ${prefix ? (hero ? 'pl-12' : 'pl-8') : ''} ${className}`,
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {multiline ? (
        <textarea {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)} {...shared} />
      ) : (
        <div className="relative">
          {prefix && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 flex items-center text-muted ${hero ? 'left-4 font-display text-[1.75rem] font-bold' : 'left-3.5'}`}
            >
              {prefix}
            </span>
          )}
          <input {...(rest as InputHTMLAttributes<HTMLInputElement>)} {...shared} />
        </div>
      )}
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-sm font-semibold text-danger">
          <Icon name="error" className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  )
}
