# Vault web app

A React + TypeScript front end for Vault's gateway: checkout, order history and profile.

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
  components/   layout, error boundary, and ui/ (Button, TextField, Card, Alert, Badge, Spinner)
  lib/          theme (light / dark / system)
  pages/        one component per route
  mocks/        MSW handlers that mimic the gateway
  test/         test setup and helpers
```

Colors are design tokens in `src/index.css`, mapped into Tailwind, so components never use raw colors
and dark mode is just a second set of token values.
