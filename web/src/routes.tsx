import type { RouteObject } from 'react-router-dom'
import { RequireAuth } from './auth/RequireAuth'
import { Layout } from './components/Layout'
import { NotFound } from './pages/NotFound'
import { Placeholder } from './pages/Placeholder'
import { SignIn } from './pages/SignIn'
import { Root } from './Root'

// Shared by the browser router (main.tsx) and the memory router in tests.
export const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      { path: '/signin', element: <SignIn /> },
      {
        element: (
          <RequireAuth>
            <Layout />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <Placeholder title="Checkout" /> },
          { path: '/orders', element: <Placeholder title="Orders" /> },
          { path: '/orders/:id', element: <Placeholder title="Order" /> },
          { path: '/profile', element: <Placeholder title="Profile" /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]
