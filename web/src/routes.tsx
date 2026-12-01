import type { RouteObject } from 'react-router-dom'
import { RequireAuth } from './auth/RequireAuth'
import { Layout } from './components/Layout'
import { pageModules } from './pageModules'
import { Root } from './Root'

// Each page is its own chunk, loaded when the router first navigates to it, so a visitor downloads
// only the pages they open. The router fetches the chunk before it changes the page, so there is no
// loading flash in between. The shell (providers, layout, API client) stays in the main bundle.
export const routes: RouteObject[] = [
  {
    element: <Root />,
    // Shown only while the very first page's chunk loads, before anything else can render.
    hydrateFallbackElement: <div className="min-h-dvh bg-bg" />,
    children: [
      {
        path: '/signin',
        lazy: () => pageModules.signIn().then((m) => ({ Component: m.SignIn })),
      },
      {
        element: (
          <RequireAuth>
            <Layout />
          </RequireAuth>
        ),
        children: [
          {
            index: true,
            lazy: () => pageModules.checkout().then((m) => ({ Component: m.Checkout })),
          },
          {
            path: '/orders',
            lazy: () => pageModules.orders().then((m) => ({ Component: m.Orders })),
          },
          {
            path: '/orders/:id',
            lazy: () => pageModules.orderDetail().then((m) => ({ Component: m.OrderDetail })),
          },
          {
            path: '/profile',
            lazy: () => pageModules.profile().then((m) => ({ Component: m.Profile })),
          },
        ],
      },
      {
        path: '*',
        lazy: () => pageModules.notFound().then((m) => ({ Component: m.NotFound })),
      },
    ],
  },
]
