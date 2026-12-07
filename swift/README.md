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
swift build
swift test
```
