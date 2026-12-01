import { createContext } from 'react'

/**
 * The location key the app started on. A page whose key differs was reached by an in-app navigation.
 * (A reload restores the history entry's own key, so comparing with "default" isn't enough.)
 */
export const StartKeyContext = createContext<string>('default')
