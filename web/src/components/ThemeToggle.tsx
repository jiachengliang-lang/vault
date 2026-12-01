import { useEffect, useId, useState } from 'react'
import { followSystemTheme, getThemePreference, setThemePreference } from '../lib/theme'
import type { ThemePreference } from '../lib/theme'

export function ThemeToggle() {
  const [pref, setPref] = useState<ThemePreference>(getThemePreference)
  const id = useId()
  useEffect(followSystemTheme, [])

  return (
    <div className="text-sm">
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
        className="rounded-lg border border-border bg-surface px-2 py-1.5 text-fg"
      >
        <option value="system">System theme</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </div>
  )
}
