import type { ReactNode } from 'react'
import { Icon } from './Icon'
import type { IconName } from './Icon'

type Tone = 'info' | 'success' | 'warning' | 'error'

const tones: Record<Tone, { box: string; icon: IconName; iconColor: string }> = {
  info: { box: 'bg-info-bg border-link/30', icon: 'info', iconColor: 'text-link' },
  success: { box: 'bg-success-bg border-success/30', icon: 'check', iconColor: 'text-success' },
  warning: { box: 'bg-warning-bg border-warning/35', icon: 'alert', iconColor: 'text-warning' },
  error: { box: 'bg-danger-bg border-danger/30', icon: 'error', iconColor: 'text-danger' },
}

/** A message box. Errors use role="alert" so screen readers announce them at once; others are polite. */
export function Alert({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone
  title?: string
  children?: ReactNode
}) {
  const t = tones[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex gap-3 rounded-(--radius-card) border px-4 py-3 ${t.box}`}
    >
      <Icon name={t.icon} className={`mt-0.5 size-5 shrink-0 ${t.iconColor}`} />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? 'mt-1 text-[0.9375rem]' : undefined}>{children}</div>}
      </div>
    </div>
  )
}
