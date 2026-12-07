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

## Status

Done: `Money`, `Order`/`OrderStatus`/`OrderPage`, the error taxonomy,
`HTTPTransport`, `RetryPolicy`, `IdempotencyKey`, `VaultClient`. 42 tests, no
network and no backend required.

Next: durable checkout state, so a key is recorded before the request leaves
the device and an app killed mid-checkout resumes under the same key; then the
SwiftUI app, which needs a full Xcode.
