import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { resetFakeGateway } from '../mocks/handlers'
import { server } from './server'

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
