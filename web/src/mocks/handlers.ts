import { http, HttpResponse } from 'msw'

// A stand-in for the gateway, shared by tests (and later the in-browser demo). It mimics the real
// API's status codes and headers; keep it in step with internal/gateway. Tests override single
// routes with server.use(...).

const requestId = () => ({ 'X-Request-ID': crypto.randomUUID() })

export const handlers = [
  http.get('/v1/me/profile', ({ request }) => {
    if (!request.headers.get('Authorization')?.startsWith('Bearer ')) {
      return HttpResponse.json(
        { error: 'missing bearer token' },
        { status: 401, headers: requestId() },
      )
    }
    return HttpResponse.json({ error: 'user not found' }, { status: 404, headers: requestId() })
  }),
]
