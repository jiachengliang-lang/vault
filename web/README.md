# Vault web app

A React + TypeScript front end for Vault's gateway:

- **Checkout:** pay an amount; failures are retried with the same idempotency key, so a payment is
  charged at most once.
- **Orders:** your order history, newest first, a page at a time; each order's detail page keeps
  checking a pending order until it finishes.
- **Profile:** your email and address (encrypted per user by the backend), with validation and a
  warning before leaving unsaved changes; and account deletion, which makes the data unreadable.

## Run it

Start the backend first (from the repo root): `make up && make topics`, then `make run`. Then:

```bash
cd web
npm install
npm run dev        # http://localhost:5173
```

Sign in with a token from `go run ./cmd/tokengen` (there is no login service). The token is kept in
`sessionStorage`, so closing the tab signs you out.

The dev server forwards `/v1` to the gateway on `localhost:8080`, because the API sends no CORS
headers. If that port is taken, run the gateway elsewhere and point the dev server at it:

```bash
HTTP_ADDR=:18080 bin/gateway                         # from the repo root
VAULT_GATEWAY=http://localhost:18080 npm run dev     # in web/
```

## See the checkout survive an outage

Checkout makes one idempotency key per attempt and reuses it for every retry, so a payment is
charged at most once however many requests reach the server. To watch it happen:

1. Start the services without the payment service: `make build`, then run `bin/order`, `bin/user`,
   `bin/gateway` and `bin/pipeline` (or start everything with `make run` and `kill` the `bin/payment`
   process).
2. Pay any amount. The page retries three times with the same key ("Retrying (2 of 3)…"), then offers
   "Try again".
3. Start `bin/payment` and press "Try again". The payment completes with the order created during the
   outage, charged once. Check with `make psql`:
   `SELECT count(*) FROM payments WHERE order_id = '<order id from the page>';` gives 1.

## Scripts

|                     |                                                                           |
| ------------------- | ------------------------------------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                                                |
| `npm test`          | Unit and component tests (Vitest, Testing Library, MSW as a fake gateway) |
| `npm run typecheck` | TypeScript, strict                                                        |
| `npm run lint`      | oxlint, including React Hooks and jsx-a11y accessibility rules            |
| `npm run format`    | Prettier                                                                  |
| `npm run build`     | Production build into `dist/`                                             |

## Layout

```
src/
  api/          typed fetch wrapper, one function per endpoint, Zod schemas for every response
  auth/         token decoding, session context, route guard, 401 handling
  components/   layout, error boundary, confirm dialog, status badge, and ui/ (Button, TextField,
                Card, Alert, Badge, Spinner)
  lib/          money parsing (integer cents), dates, theme (light / dark / system)
  pages/        one component per route
  mocks/        MSW handlers that mimic the gateway
  test/         test setup and helpers
```

Colors are design tokens in `src/index.css`, mapped into Tailwind, so components never use raw colors
and dark mode is just a second set of token values.
