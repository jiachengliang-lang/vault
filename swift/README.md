# VaultKit

A native Swift client for the Vault payments API.

Vault already has a React web client. This is a second client against the same
`/v1` contract, which is the point: a protocol that only one client speaks is
not really a protocol. Writing a second one is what surfaces the places where
the contract was implicit.

`VaultKit` depends on Foundation only — no UI, no third-party packages — so it
builds and unit-tests without Xcode and without a running backend. The SwiftUI
app sits on top of it.

## Why a native client is the honest test of idempotency

Vault's checkout is idempotent: retry with the same `Idempotency-Key` and the
order is created once and charged at most once. The web client demonstrates
this, but a browser tab is a forgiving environment — it has one stable
connection and is rarely killed mid-request.

A phone is not. It loses cellular signal mid-request, gets backgrounded, and is
killed by the OS under memory pressure. Those are the conditions the
idempotency key was designed for, and they are reachable on a native client in
a way they are not in a browser. So the interesting work here is not drawing
the UI; it is the state machine that guarantees a key is durably recorded
*before* the request leaves the device, so a checkout interrupted by anything
resumes under the same key instead of charging twice.

## Layout

| Path | What it is |
|---|---|
| `Sources/VaultKit/` | The client library |
| `Tests/VaultKitTests/` | Unit tests; no network, no backend |
| `App/` | The SwiftUI app (`Vault.xcodeproj`), on top of `VaultKit` |

## Build

```bash
cd swift
make test
```

`make doctor` reports what the local toolchain can build.

### Toolchain

CI runs plain `swift build` / `swift test` on a macOS runner with a full Xcode,
and needs none of the workarounds below. They exist for a local machine with
only Command Line Tools installed, and `make` applies them conditionally so the
same targets work in both places.

| Thing | Needs | Why |
|---|---|---|
| `VaultKit` + its tests | Swift 6 toolchain | Foundation only; no Xcode required |
| The SwiftUI app target | **full Xcode** | the SwiftUI macro plugin (`@State`, `@Observable`) ships with Xcode, not Command Line Tools, so the views cannot compile without it |
| iOS Simulator | **full Xcode** | no iOS SDK in Command Line Tools |

Two local workarounds, both no-ops on CI:

- **Builds go to `/tmp`.** This checkout lives under an iCloud-synced
  `~/Desktop`, and iCloud writes `com.apple.FinderInfo` onto files as it syncs
  them. `codesign` refuses to sign a bundle carrying that attribute
  (*"resource fork, Finder information, or similar detritus not allowed"*), so
  an in-tree `.build` fails at the signing step. `xattr -cr` only helps until
  the next sync.
- **The compiler is pointed at the swift-testing macro plugin.** Command Line
  Tools put `libTestingMacros.dylib` in a `plugins/testing/` subdirectory the
  frontend does not scan, so `@Test` fails to resolve on a clean build. A full
  Xcode puts it where the compiler already looks.

## Durable checkout

`VaultClient` retries in-process, which covers a dropped connection. It does
not cover the process dying (iOS killing a backgrounded app, a reboot, a
crash). If the only copy of the idempotency key is in memory, those lose it,
the user taps Pay again, and a fresh key charges them twice.

| Piece | What it does |
|---|---|
| `CheckoutRecord` | The key, amount, owner and state of one attempt: `inFlight`, `settled`, or `abandoned`. |
| `FileCheckoutStore` | One JSON file, rewritten atomically: temp file, `F_FULLFSYNC`, rename, then the directory flushed too. On Darwin `fsync` stops at the drive's volatile cache; `F_FULLFSYNC` gets past it. |
| `CheckoutCoordinator` | Saves the record *before* sending, sends, records the outcome. `resolvePending()` on launch resends unfinished attempts under the same key. |
| `CheckoutFreshnessPolicy` | Resends automatically within 15 minutes; older attempts are surfaced for the person to confirm or dismiss rather than charged days later. Capped at one hour, when the server's reconciler gives up on never-charged orders. |

The rules that keep it safe:

- **Only proof lets go of a key.** A 400 or 422 abandons the record. Every
  unknown outcome stays in flight: a timeout, a 5xx, a 409 (a charge is
  running), a 401, an unparseable success, and a 429, which may be the last of
  several in-process attempts, one of which got through.
- **Records belong to a user.** Idempotency is unique per user, so a record is
  never resent under someone else's session; that would charge them.
- **Resolution is idempotent.** A settled record is never resent, and a key
  already on the wire is skipped by overlapping calls.

The server is what makes a late resolution safe: idempotency is a
`UNIQUE (user_id, idempotency_key)` constraint on the orders table with no
expiry, so a key resent later replays its order instead of creating another.

## The app

`App/Vault.xcodeproj` is a SwiftUI app on VaultKit, in the same claim-ticket
design as the web client: Checkout (pay, with the ticket number shown from the
moment Pay is pressed) and Orders (history, and each order's progress). Open it
in Xcode and run it on a simulator; sign in with a token from
`go run ./cmd/tokengen` and the gateway's address.

What it has that a browser tab does not: on launch, and whenever it returns to
the foreground, it finishes any payment a previous run left in flight, under
that payment's own key, and tells the person how it ended.

### Running it without Xcode

From the repo root, with the services running (`make up`, `make topics`, `make run`):

```bash
# build and install on a booted simulator
xcodebuild -project swift/App/Vault.xcodeproj -scheme Vault -destination 'platform=iOS Simulator,name=iPhone 18 Pro' -derivedDataPath /tmp/vault-ios build
xcrun simctl install booted /tmp/vault-ios/Build/Products/Debug-iphonesimulator/Vault.app

# launch it signed in as a fresh user, then open DeviceHub to see the screen
SIMCTL_CHILD_VAULT_TOKEN=$(go run ./cmd/tokengen) SIMCTL_CHILD_VAULT_SERVER=http://localhost:8080 \
  xcrun simctl launch --terminate-running-process booted dev.vault.app
open -a /Applications/Xcode.app/Contents/Applications/DeviceHub.app
```

Xcode 27 replaced the standalone Simulator app with DeviceHub; on older Xcode,
use `open -a Simulator` instead. Pick the iPhone in DeviceHub's device list to
see its screen: a click is a tap and a drag scrolls. To kill the app, swipe it
away in the app switcher, or run `xcrun simctl terminate booted dev.vault.app`.

To try the kill by hand: stop the payment service (`pkill -f "bin/payment$"`),
pay in the app, kill the app from the app switcher, start the service again
(`nohup bin/payment >> logs/payment.log 2>&1 &`) and reopen the app. The payment
finishes on its own, and Orders shows one order, charged once.

### The kill test

`make ios-kill-demo` (from the repo root, with the services running) proves it
on a real simulator against the real services:

1. stops the payment service and pays $10 in the app: the order is created but
   cannot be charged, and the app keeps the payment's ticket;
2. kills the app;
3. restarts the payment service and relaunches the app with no instructions;
4. checks in Postgres that the order is PAID with exactly one payment, under the
   same idempotency key as the first attempt.

<p>
  <img src="../docs/ios-kill-1-outage.png" width="300" alt="The payment service is down: the payment did not go through, and the app keeps its ticket.">
  <img src="../docs/ios-kill-2-resolved.png" width="300" alt="After the kill and relaunch: the payment from earlier went through, charged once, same ticket.">
</p>

Development builds read a few launch settings so a script can drive the app
(`simctl` can launch and screenshot but not tap); release builds ignore them:

| Setting | Effect |
|---|---|
| `VAULT_TOKEN`, `VAULT_SERVER` | sign straight in |
| `VAULT_PAY=10.00` | press Pay once, for that amount |
| `VAULT_TAB=orders` | start on the Orders tab |
| `VAULT_OPEN_ORDER=first` | open the newest order |

`simctl launch` passes them through when prefixed `SIMCTL_CHILD_`.

## Status

Done: `Money` (with exact parsing), `Order`/`OrderStatus`/`OrderPage`, the
error taxonomy, `HTTPTransport`, `RetryPolicy`, `IdempotencyKey`,
`SessionToken`, `VaultClient`, durable checkout (`CheckoutRecord`,
`FileCheckoutStore`, `CheckoutCoordinator`), and the SwiftUI app with Checkout
and Orders. 83 VaultKit tests, no network and no backend required; CI also
builds the app.

Next: Profile and account deletion in the app, and tests for the app layer.
