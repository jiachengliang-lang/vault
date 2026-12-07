#!/usr/bin/env bash
# The iOS app's double-charge test, end to end, on a real simulator against the real services.
#
# A phone's checkout can be cut off by the app itself dying: killed in the background, a reboot,
# a crash. This kills the app mid-payment with the payment service down, brings the service back,
# relaunches the app with no instructions, and checks in Postgres that the payment finished under
# the same idempotency key, as one order with one payment.
#
# Needs: Xcode, and the services running from bin/ (`make up`, `make topics`, `make run`).
# The payment service is stopped and restarted from bin/payment along the way.
#
#   ./scripts/ios-kill-demo.sh                   # gateway on :8080, "iPhone 18 Pro"
#   GATEWAY=http://localhost:18080 SIM="iPhone 17e" ./scripts/ios-kill-demo.sh
#
# Screenshots of the two moments that matter go to $OUT (default /tmp/vault-ios-kill-demo).
set -euo pipefail
cd "$(dirname "$0")/.."

GW=${GATEWAY:-http://localhost:8080}
SIM=${SIM:-iPhone 18 Pro}
OUT=${OUT:-/tmp/vault-ios-kill-demo}
BUNDLE=dev.vault.app
DERIVED=/tmp/vault-ios-kill-demo-build
mkdir -p "$OUT" logs

step() { echo; echo "== $1"; }
fail() { echo "  FAIL  $1"; exit 1; }
ok()   { echo "  ok    $1"; }
q()    { docker compose exec -T postgres psql -U vault -d vault -qAtc "$1"; }
# wait_for SECONDS DESCRIPTION COMMAND...: retry COMMAND until it succeeds or time runs out.
wait_for() {
  local secs=$1 what=$2; shift 2
  for _ in $(seq 1 "$secs"); do "$@" >/dev/null 2>&1 && return 0; sleep 1; done
  fail "timed out waiting for $what"
}
payment_ready() { curl -sf localhost:8082/readyz; }

step "Preflight"
curl -sf "$GW/healthz" >/dev/null || fail "no gateway at $GW (start the services: make up && make run)"
payment_ready >/dev/null || fail "payment service not ready on :8082"
xcrun simctl list devices available | grep -q "$SIM (" || fail "no simulator named \"$SIM\""
UDID=$(xcrun simctl list devices available | grep "$SIM (" | head -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
ok "gateway $GW, simulator $SIM"

step "Build and install the app"
xcodebuild -project swift/App/Vault.xcodeproj -scheme Vault -configuration Debug \
  -destination "id=$UDID" -derivedDataPath "$DERIVED" -quiet build
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b >/dev/null
xcrun simctl install "$UDID" "$DERIVED/Build/Products/Debug-iphonesimulator/Vault.app"
ok "installed on $SIM"

# A brand-new user, so the counts below can only be this run's.
TOKEN=$(go run ./cmd/tokengen 2>/dev/null)
USER_ID=$(python3 -c "import base64,json,sys; p=sys.argv[1].split('.')[1]; print(json.loads(base64.urlsafe_b64decode(p+'=='))['sub'])" "$TOKEN")
orders() { q "SELECT o.status, count(p.*) FROM orders o LEFT JOIN payments p ON p.order_id = o.order_id WHERE o.user_id = '$USER_ID' GROUP BY o.order_id, o.status"; }
# launch [VAR=value ...]: start the app fresh, signed in as this run's user.
launch() {
  local envs=(SIMCTL_CHILD_VAULT_TOKEN="$TOKEN" SIMCTL_CHILD_VAULT_SERVER="$GW")
  for kv in "$@"; do envs+=("SIMCTL_CHILD_$kv"); done
  env "${envs[@]}" xcrun simctl launch --terminate-running-process "$UDID" "$BUNDLE" >/dev/null
}

step "Pay \$10 with the payment service down"
pkill -f "bin/payment$" || true
wait_for 15 "the payment service to stop" sh -c '! curl -sf localhost:8082/readyz'
ok "payment service stopped"
launch VAULT_PAY=10.00
wait_for 30 "the order to be created" sh -c "[ -n \"\$(docker compose exec -T postgres psql -U vault -d vault -qAtc \"SELECT 1 FROM orders WHERE user_id = '$USER_ID'\")\" ]"
KEY=$(q "SELECT idempotency_key FROM orders WHERE user_id = '$USER_ID'")
[ "$(orders)" = "PENDING|0" ] && ok "order created, not charged (PENDING, no payment)" || fail "unexpected state: $(orders)"
sleep 12   # let the app's in-process retries run out, so the screen shows the failure
xcrun simctl io "$UDID" screenshot "$OUT/1-outage.png" >/dev/null 2>&1
ok "the app kept the payment's ticket (screenshot: $OUT/1-outage.png)"

step "Kill the app, bring the payment service back"
xcrun simctl terminate "$UDID" "$BUNDLE"
ok "app killed with the payment unresolved"
nohup bin/payment >> logs/payment.log 2>&1 &
wait_for 30 "the payment service" payment_ready
ok "payment service back"

step "Relaunch the app with no instructions"
launch
wait_for 30 "the app to resolve the payment" sh -c "[ \"\$(docker compose exec -T postgres psql -U vault -d vault -qAtc \"SELECT status FROM orders WHERE user_id = '$USER_ID'\")\" = PAID ]"
sleep 2
xcrun simctl io "$UDID" screenshot "$OUT/2-resolved.png" >/dev/null 2>&1

[ "$(orders)" = "PAID|1" ] && ok "one order, PAID, with exactly one payment" || fail "expected one paid order with one payment, got: $(orders)"
[ "$(q "SELECT idempotency_key FROM orders WHERE user_id = '$USER_ID'")" = "$KEY" ] \
  && ok "finished under the same idempotency key as the first attempt" || fail "the key changed"
echo "  ok    screenshot: $OUT/2-resolved.png"

echo; echo "PASS: killed mid-payment, resolved on relaunch, charged once."
