import { Icon } from './ui/Icon'

/** "Vault" with its ticket. Sits on the teal shell, so it uses the shell's colours. */
export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 text-xl font-bold tracking-tight text-shell-fg">
      <Icon name="ticket" className="size-6 -rotate-12 text-shell-accent" />
      Vault
    </span>
  )
}
