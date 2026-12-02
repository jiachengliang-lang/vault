import { useEffect, useId, useState } from 'react'
import { followSystemTheme, getThemePreference, setThemePreference } from '../lib/theme'
import type { ThemePreference } from '../lib/theme'

/** The theme menu. "shell" styles it for the teal header bar; "page" for an ordinary page. */
export function ThemeToggle({ tone = 'shell' }: { tone?: 'shell' | 'page' }) {
  const [pref, setPref] = useState<ThemePreference>(getThemePreference)
  const id = useId()
  useEffect(followSystemTheme, [])

  return (
    <div className="text-sm font-semibold">
      <label htmlFor={id} className="sr-only">
        Theme
      </label>
      <select
        id={id}
        value={pref}
        onChange={(e) => {
          const next = e.target.value as ThemePreference
          setPref(next)
          setThemePreference(next)
        }}
        className={
          tone === 'shell'
            ? 'min-h-9 rounded-md border border-shell-line bg-shell px-2 text-shell-fg [color-scheme:dark] hover:border-shell-muted'
            : 'min-h-9 rounded-md border border-border bg-surface px-2 text-fg hover:border-muted'
        }
      >
        <option value="system">System theme</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  )
}
