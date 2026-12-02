# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Engineers and other technical visitors evaluating Vault, usually from the public demo link or the
GitHub repository, often for a minute or two. They pay something, look at their orders, maybe edit
a profile, and try the simulated outage. A smaller audience runs the app against the real Go
services locally or on AWS.

## Product Purpose

The web client for Vault, a payments backend of Go microservices. It lets someone check out, read
their order history and order details, manage an encrypted profile, and delete their account.
Success: a visitor finds it pleasant and credible enough to be a real product, and leaves knowing
its standout behavior, that checkout keeps working through outages and never charges twice.

## Positioning

Checkout reuses one idempotency key across every retry of an attempt, so a payment made during an
outage is charged exactly once. The public demo lets anyone switch the payment service "off" and
watch it happen, request by request.

## Operating Context

- Desktop and phone browsers; the demo runs entirely in the browser (MSW simulates the gateway).
- Against the real stack, sign-in is pasting a dev token from `go run ./cmd/tokengen`; there is no
  login service. The demo signs visitors in as a fresh user automatically.
- Money is US dollars, stored as integer cents. The test payment provider declines over $10,000.
- Order statuses: Pending, Paid, Declined (FAILED in the API).

## Capabilities and Constraints

- Pages: sign in, checkout, order history (paged), order detail (polls while pending), profile with
  account deletion (type DELETE to confirm), not found.
- Light and dark themes, following the system by default.
- Served by the Go gateway under a strict Content-Security-Policy: no inline scripts or styles, no
  third-party origins, so fonts and assets must be self-hosted.
- First-visit JavaScript budget of 150 KB gzipped per page, enforced in CI.
- Tests query by role and accessible name; visible labels and texts they rely on are part of the
  contract (e.g. "Pay", "Payment complete", "Try again", "Amount (USD)").

## Brand Commitments

- Name: Vault. No logo exists.
- Voice: plain, direct, honest about failures ("nothing was charged", "charged only once").

## Evidence on Hand

- Demo data is synthetic and labeled as a simulation in the demo banner.
- No customers, testimonials, prices or usage numbers exist; never invent them.

## Product Principles

1. The money story is told by behavior, not claims: show the retry, the key, the single charge.
2. Every state is honest and readable: loading, retrying, declined, failed, empty.
3. Feels like something a person would choose to use, not a stiff bank screen or a generic template.
4. Nothing decorative gets in the way of paying or reading an order.

## Accessibility & Inclusion

WCAG 2.1 AA. Enforced by tests: axe on every page in light and dark themes, full keyboard use with
visible focus, reflow at 320 px, reduced motion respected, status never shown by color alone.
