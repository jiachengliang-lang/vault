// Every page's chunk, in one place: routes.tsx loads them on navigation, and links preload them on
// hover or focus, so the code is usually there before the click. import() caches, so calling twice
// costs nothing.
export const pageModules = {
  signIn: () => import('./pages/SignIn'),
  checkout: () => import('./pages/Checkout'),
  orders: () => import('./pages/Orders'),
  orderDetail: () => import('./pages/OrderDetail'),
  profile: () => import('./pages/Profile'),
  notFound: () => import('./pages/NotFound'),
}

/** Props for a link to a page: preload its chunk when the pointer or keyboard focus reaches it. */
export function preloadOn(page: keyof typeof pageModules) {
  const preload = () => void pageModules[page]()
  return { onMouseEnter: preload, onFocus: preload }
}
