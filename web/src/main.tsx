import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import './index.css'
import { applyTheme, getThemePreference } from './lib/theme'
import { routes } from './routes'

// Before the first render, so the page never flashes the wrong theme.
applyTheme(getThemePreference())

const router = createBrowserRouter(routes)

// In development, log Core Web Vitals to the console as they're measured (open DevTools, use the
// app, switch tabs to flush CLS and INP). The import sits behind the check, so builds leave it out.
if (import.meta.env.DEV) {
  void import('web-vitals').then(({ onCLS, onINP, onLCP }) => {
    const log = ({ name, value, rating }: { name: string; value: number; rating: string }) =>
      console.info(
        `[web-vitals] ${name} ${name === 'CLS' ? value.toFixed(3) : `${Math.round(value)} ms`} (${rating})`,
      )
    onLCP(log)
    onINP(log)
    onCLS(log)
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
