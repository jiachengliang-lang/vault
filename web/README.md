# Vault web app

A React + TypeScript front end for Vault's gateway. Live demo: **https://vault-demo-aru.pages.dev**.

- **Checkout:** pay an amount; failures are retried with the same idempotency key, so a payment is
  charged at most once.
- **Orders:** your order history, newest first, a page at a time; each order's detail page keeps
  checking a pending order until it finishes.
- **Profile:** your email and address (encrypted per user by the backend), with validation and a
  warning before leaving unsaved changes; and account deletion, which makes the data unreadable.

The design is built around one idea: every payment attempt is a numbered claim ticket you keep until
it's honoured once. The ticket's number is the attempt's idempotency key, so a retried payment visibly
keeps its ticket. [DESIGN.md](DESIGN.md) records the system (colors, type, components) and
[PRODUCT.md](PRODUCT.md) who it's for.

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

|                       |                                                                                          |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `npm run dev`         | Dev server with hot reload                                                               |
| `npm test`            | Unit and component tests (Vitest, Testing Library, MSW as a fake gateway)                |
| `npm run typecheck`   | TypeScript, strict                                                                       |
| `npm run lint`        | oxlint, including React Hooks and jsx-a11y accessibility rules                           |
| `npm run format`      | Prettier                                                                                 |
| `npm run build`       | Production build into `dist/`                                                            |
| `npm run storybook`   | Component library at http://localhost:6006 (`build-storybook` for a static copy)         |
| `npm run lighthouse`  | Lighthouse on every page, signed in, against `npm run preview` (scores in `lighthouse/`) |
| `npx playwright test` | End-to-end tests in a real browser, against the real services (below)                    |

## Tests

- **Unit and component (Vitest):** `npm test`. The pages run against a fake gateway (MSW) that behaves
  like the real one, idempotent replays included.
- **Accessibility:** `src/a11y.test.tsx` runs axe on every page in each state that changes the markup
  (errors, results, the delete dialog). `src/stories.test.tsx` renders every Storybook story and runs
  axe on it too, so a new story is checked automatically. jsdom can't measure color contrast, so
  those scans skip it; the Playwright scans below check it in Chromium.
- **End-to-end (Playwright):** five journeys through the real stack, on a desktop and a phone
  viewport, with an axe scan (contrast included) on each page they visit. Each test mints a token
  for a brand-new user with `bin/tokengen`, so tests can run in parallel and one can delete its
  account. Start the services first (`make up`, `make topics`, `make run` in the repo root), then:

  ```bash
  npx playwright install chromium   # once
  npx playwright test               # set VAULT_GATEWAY if the gateway isn't on :8080
  ```

  CI runs them on every push, in the `test` job, right after `scripts/e2e.sh` and against the same
  running services, so the Go services and the web app are tested together. If they fail, the HTML
  report and a trace of each failed test are uploaded as the `playwright-report` artifact
  (`npx playwright show-trace <trace.zip>` replays one step by step).

## Accessibility

Checked by the tests above, on every page:

- axe, in the light and dark themes (contrast included in Chromium).
- Keyboard: every Tab stop shows a focus ring and follows reading order, the first Tab press shows
  "Skip to main content", and the checkout journey works with the keyboard alone.
- Reflow at 320 px wide (1280 px at 400% zoom) with no sideways scrolling.
- With reduced motion requested, nothing animates.

In the app itself:

- **Page changes:** after an in-app navigation, focus moves to the new page's heading and
  `document.title` changes, so screen readers announce the new page. The page the app opens on
  leaves focus at the top, as any web page does.
- **Status:** the order status is always shown as text, never by color alone.
- **Lighthouse:** Accessibility is 100 on every page, mobile and desktop.

## Public demo

**Live: https://vault-demo-aru.pages.dev** (component library at
[/storybook](https://vault-demo-aru.pages.dev/storybook/)).

`npm run build:demo` builds a version that runs entirely in the browser: the same fake gateway the
tests use (`src/mocks/handlers.ts`) answers the API through MSW's service worker, so it can be hosted
as static files and shared as a link. Visitors start signed in as a new user. A banner says the back
end is simulated and links to this repository, and its **Simulate a payment outage** switch makes
checkouts fail with 503 the way a payment outage does: the page retries with one idempotency key,
and once you pay, the banner shows a chip per payment attempt with its ticket number, how many
requests the simulated back end received for it and how many times it took money ("5 requests ·
charged once"). Those counts come from the simulated back end, not the page, so a retried payment
visibly adds up to one charge. Storybook is built into `dist/storybook`, so the component library is at `/storybook`.

![The demo after a simulated outage: five requests for one ticket, charged once](../docs/web-demo.png)

Try it locally with `npm run build:demo && npm run preview:demo` (http://localhost:4174).
`npx playwright test -c playwright.demo.config.ts` tests it, outage included; CI runs that too. With
`DEMO_URL=https://vault-demo-aru.pages.dev` the same tests run against the live site.
The demo code (`src/demo/`, MSW) is left out of the normal build entirely.

### Hosting on Cloudflare Pages

Free, and it rebuilds from `main` on every push. In the Cloudflare dashboard, create a Pages project
connected to this repository with:

| Setting                          | Value                |
| -------------------------------- | -------------------- |
| Framework preset                 | None                 |
| Build command                    | `npm run build:demo` |
| Build output directory           | `dist`               |
| Root directory (advanced) → Path | `web`                |

`.node-version` pins Node 22. Pages serves `index.html` for paths that aren't files when the site
has no top-level `404.html`, so client-side routes work on reload without a redirects file.

## In production

The gateway serves the build (`dist/`) itself when `WEB_DIR` is set, so the app and the API share
one origin and need no CORS. The Docker image builds the app and sets this up (`/app/web`). The
gateway (`internal/gateway/web.go`):

- reads the files into memory at startup and gzips them once,
- returns `index.html` for any path that isn't a file, so `/orders/<id>` works on reload, but a JSON
  404 for unknown `/v1` paths and missing `/assets/` files,
- sends a strict Content-Security-Policy (nothing inline, nothing from other origins, no framing)
  and `nosniff` on the page; hashed assets are cached for a year, `index.html` is always revalidated.

To try it locally: `npm run build`, start the gateway with `WEB_DIR=web/dist`, then open it on its
own port. The Playwright tests run against it with `BASE_URL=http://localhost:8080 npx playwright test`,
and any CSP violation fails a test.

## Performance

- **Code splitting:** each page is its own chunk, loaded by the router when you first go to it, and
  preloaded when you hover or focus a link to it. A first visit downloads the app shell (about
  115 KB gzipped: React, the router, TanStack Query, Zod) plus that page's chunk: 115–136 KB per
  page, against a 150 KB budget that `npm run check-bundle` enforces in CI. The profile form's
  libraries (react-hook-form) load only on the profile page.
- **Zod mini:** schemas use `zod/mini`, which validates the same way but tree-shakes, saving about
  16 KB gzipped on every page.
- **Fewer requests:** opening an order from the history page shows it from the list's cache with no
  request. Paid and declined orders never change, so they are never refetched; pending ones are
  checked at once and then polled.
- **Web Vitals:** in development, LCP, INP and CLS are logged to the browser console.
- **Lighthouse** (production build, localhost): Performance 100 on every page, mobile and desktop;
  mobile LCP 0.8 s, total blocking time 0–20 ms, layout shift under 0.01.

## Layout

```
src/
  api/          typed fetch wrapper, one function per endpoint, Zod schemas for every response
  auth/         token decoding, session context, route guard, 401 handling
  components/   layout, page header, ticket, money, order progress, error boundary, confirm dialog,
                status badge, and ui/ (Button, TextField, Card, Alert, Badge, Spinner, Icon)
  lib/          money parsing (integer cents), dates, ticket numbers, theme (light / dark / system)
  pages/        one component per route
  mocks/        MSW handlers that mimic the gateway (tests and the demo)
  demo/         the demo build: starts the simulated gateway, the banner and its outage switch
  test/         test setup and helpers
e2e/            Playwright journeys against the real services
e2e-demo/       Playwright tests of the demo build
.storybook/     Storybook config: the app's stylesheet and a light/dark toolbar switch
```

Stories sit next to their components (`Button.stories.tsx`), one per state: default, loading,
disabled, error, long text and dark theme.

Colors are design tokens in `src/index.css`, mapped into Tailwind, so components never use raw colors
and dark mode is just a second set of token values. Fonts are self-hosted (the CSP allows only this
origin): Atkinson Hyperlegible Next for text, Bricolage Grotesque for money and page titles, and
Atkinson Hyperlegible Mono for IDs and ticket numbers.
