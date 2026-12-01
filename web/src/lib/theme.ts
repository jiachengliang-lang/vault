export type ThemePreference = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'vault.theme'
// matchMedia is missing in some embedded browsers and in jsdom; without it, "system" means light.
const media = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null

export function getThemePreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    // storage unavailable: fall through to the default
  }
  return 'system'
}

/** Sets data-theme on <html> to the theme the preference resolves to right now. */
export function applyTheme(pref: ThemePreference): void {
  const dark = pref === 'dark' || (pref === 'system' && media()?.matches === true)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

export function setThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    // still applied for this page load
  }
  applyTheme(pref)
}

/** Keeps "system" in step with the OS setting. Returns a function that stops listening. */
export function followSystemTheme(): () => void {
  const mq = media()
  if (!mq) return () => {}
  const onChange = () => {
    if (getThemePreference() === 'system') applyTheme('system')
  }
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}
