import { useContext, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { StartKeyContext } from './navigation'

// The navigation whose heading already took focus, so a heading that re-renders (say, once its page
// finishes loading) doesn't pull focus away from where the person has moved on to.
let focusedFor: string | null = null

/**
 * A page's <h1>. It also sets document.title and, after an in-app navigation, moves focus to itself,
 * so screen reader users hear that the page changed (a single-page app otherwise says nothing). On the
 * page the app opens on (including after a reload) focus stays at the top, as on any web page.
 */
export function PageHeading({ children, title }: { children: string; title?: string }) {
  const ref = useRef<HTMLHeadingElement>(null)
  const { key } = useLocation()
  const startKey = useContext(StartKeyContext)
  const docTitle = `${title ?? children} · Vault`

  useEffect(() => {
    document.title = docTitle
  }, [docTitle])

  useEffect(() => {
    if (key === startKey || key === focusedFor) return // the page the app opened on, or done already
    focusedFor = key
    ref.current?.focus()
  }, [key, startKey])

  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className="font-display text-[2.125rem] leading-tight font-bold tracking-[-0.02em]"
    >
      {children}
    </h1>
  )
}
