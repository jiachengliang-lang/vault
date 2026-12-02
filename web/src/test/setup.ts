import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { resetFakeGateway } from '../mocks/handlers'
import { server } from './server'

// jsdom has <dialog> but not showModal()/close(); every current browser does. A minimal stand-in.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true
}
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false
  this.dispatchEvent(new Event('close'))
}

// Pages are lazy chunks (routes.tsx). The first import of one in a test file includes transforming
// it, which under a full parallel run can take longer than the 1 s default wait of findBy*.
configure({ asyncUtilTimeout: 3000 })

// Relative URLs like /v1/orders need a base in Node; jsdom gives the page an origin.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  cleanup()
  server.resetHandlers()
  resetFakeGateway()
  sessionStorage.clear()
  localStorage.clear()
})
afterAll(() => server.close())
