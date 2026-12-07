# Vault

A small payments backend I built to learn how checkout systems stay correct when things fail, and how to handle
user data carefully. It's five Go services that talk over RPC and Kafka, backed by Postgres.

What it does:

- Checkout is safe to retry. A double click, a timeout or a crash halfway through never charges anyone twice.
- Order events go through Kafka into an analytics table, with user IDs swapped for tokens.
- Emails and addresses are encrypted with a separate key per user. Deleting an account destroys that key, so every
  copy of the user's data (including ones already sitting in Kafka or in backups) becomes unreadable. On AWS the
  master key is in KMS and the per-user keys are in DynamoDB, apart from the data they protect.
- Every read of personal data is recorded in an audit log that detects tampering.

Built with Go, CloudWeGo (Kitex and Hertz), PostgreSQL, Kafka (Redpanda), Docker Compose, OpenTelemetry,
Prometheus and Grafana. On AWS: ECS, RDS, KMS and DynamoDB, set up with the CDK. The web app is React and
TypeScript.

## Live demo

**https://vault-demo-aru.pages.dev**: the web app, running entirely in your browser against a simulated
gateway, so anyone can try it without the back end. Every payment gets a numbered ticket; the number is
the payment's idempotency key.

![The demo after a simulated outage: five requests for one ticket, charged once](docs/web-demo.png)

Try it in 30 seconds:

1. Click **$25**, then **Pay**. A ticket prints with its number.
2. Turn on **Simulate a payment outage** in the top banner, type **10** and click **Pay**. The payment
   service fails; the page retries on its own with the **same ticket number**, then offers **Try again**.
3. Turn the outage off and click **Try again**. The result says you were charged only once, and the
   banner's chip for that ticket reads **5 requests · charged once**, counted by the simulated back end.
4. Open **Orders**: the $10 payment is there once, not five times.

The demo shows the client half for real (one key per payment, reused on every retry) and simulates the
server's rules. The real services are checked in CI: on every push they run with Postgres and Kafka,
a checkout is retried with the same key, and the database must hold exactly one payment for it; then
the browser tests run against them too. More in [web/README.md](web/README.md#public-demo).

## Services

- `gateway` is the public HTTP API. It checks login tokens, rate limits, and runs checkout by calling the others.
- `order` creates orders and records whether they were paid.
- `payment` charges orders against a fake payment provider, making sure each order is charged once.
- `user` stores encrypted profiles and the audit log.
- `pipeline` reads order events from Kafka and writes them to the analytics table.

Order events are saved in the same database transaction as the order itself, then published to Kafka in the
background, so an order and its event can't get out of sync.

## Running it locally

You need Go and Docker.

```bash
make up && make topics   # Postgres, Kafka, Jaeger, Prometheus, Grafana
make run                 # starts the five services (Ctrl-C stops them)
```

Then, in another terminal:

```bash
TOKEN=$(go run ./cmd/tokengen)
curl -i -X POST localhost:8080/v1/checkout \
  -H "Authorization: Bearer $TOKEN" \
  -H "Idempotency-Key: order-1" \
  -H 'Content-Type: application/json' \
  -d '{"amount_cents": 1999}'
```

Run the same command again and you get the same order back, with `Idempotent-Replayed: true`.

Grafana is at http://localhost:3000 and Jaeger (traces) is at http://localhost:16686.

There's also a native iOS app in [`swift/`](swift/README.md#the-app). It records each payment's
idempotency key on disk before sending it, so a payment cut off by the app being killed finishes on
the next launch instead of being charged twice; `make ios-kill-demo` proves it on a simulator against
the real services. To run and use it yourself, see [Running it without Xcode](swift/README.md#running-it-without-xcode).

The web app is in [`web/`](web/README.md): `cd web && npm install && npm run dev`, then open
http://localhost:5173 and sign in with a token from `go run ./cmd/tokengen`. In production the gateway
serves the app's build itself (`WEB_DIR`, baked into the image), on the same origin as the API, with a
strict Content-Security-Policy; on AWS it's at the gateway's URL.

![Grafana dashboard](docs/dashboard.png)

Part of the Grafana dashboard with 200 checkouts a second running.

## Running it on AWS

`infra/` describes the AWS setup with the CDK: ECS on one small EC2 host, RDS Postgres, KMS and DynamoDB, sized
to cost a few cents an hour. `make aws-up` deploys it and `make aws-down` removes it. See
[infra/README.md](infra/README.md).

## API

| Endpoint | What it does |
|---|---|
| `POST /v1/checkout` | Create and pay for an order. Needs a token and an `Idempotency-Key` header. |
| `GET /v1/orders?limit=&cursor=` | List your orders, newest first. Pages hold up to 50 (default 20); pass the previous page's `next_cursor` to get the next. |
| `GET /v1/orders/:id` | Get one of your orders. |
| `PUT /v1/me/profile` | Save your email and address (stored encrypted). |
| `GET /v1/me/profile` | Read your profile. |
| `DELETE /v1/me` | Delete your account. |
| `GET /v1/support/users/:id/profile?reason=...` | Support staff only. Needs a reason, which gets logged. |

## Testing

```bash
make test    # unit and integration tests (needs make up)
make e2e     # end-to-end checks against the running services
make chaos   # breaks things under load, then checks the data
```

The chaos test sends 300 checkouts a second for 100 seconds while it freezes Postgres, stops Kafka and kills the
payment service. In the latest run that was about 27,700 orders with 0 charged twice and 0 events lost. Checkout
kept working the whole time Kafka was down, because events waited in the outbox until it came back.

`scripts/aws-chaos.sh` does the same on AWS at 100 checkouts a second for 7 minutes: it reboots the database, then
kills the task running the gateway, order, payment and pipeline services mid-request, then the user service. Of
39,411 orders, none was charged twice, every paid order had exactly one successful payment, and no event went
missing. Clients saw about 11 seconds of retryable 503s during the database reboot and about 15 seconds with no
response while ECS replaced the killed task. 11 checkouts were cut off between charging and marking the order paid
(9) or mid-charge (2): a client retrying with the same key would finish them, but the load test doesn't retry, so
they stayed PENDING. Finishing those is the reconciler's job (`cmd/reconcile`), which runs every 5 minutes on AWS
and does what a client retry would.

CI runs everything against real Postgres and Kafka on every push, then starts the services and runs the
end-to-end checks.

## Performance

Under load, checkout slowed down past about 1,000 requests a second. Profiling showed the Go services mostly idle
and Postgres mostly waiting to flush its write-ahead log, so the real limit was the number of commits. A third of
them came from the analytics pipeline, which saved one event per commit.

Batching the pipeline's writes and changing how the outbox cleans up after itself cut commits per checkout by
about 17%, and analytics went from falling up to 5 minutes behind to under half a second. Checkout latency looked
better too, but on a laptop the run-to-run noise was bigger than the difference, so I'm not counting that.

Method and full numbers are in [docs/benchmarks.md](docs/benchmarks.md).

## Things that broke along the way

Most of these only showed up under load or during the chaos test:

- The analytics pipeline never exited when stopped, so old copies kept piling up in the Kafka consumer group.
- After the Docker VM restarted, the database clock was 24 seconds behind the services. The payment code compared
  the two clocks, so every in-progress charge looked stale and got retried. It now only uses the database's clock.
- Kitex's built-in retry quietly dropped error responses, which crashed the gateway. I replaced it with my own
  retry logic, capped so it can't pile onto an outage.
- Jaeger ran out of memory when every request was traced at ~1,000 requests a second.
- The circuit breaker kept failing requests for about 9 seconds after the payment service was already back.

## More detail

- [docs/design.md](docs/design.md): why things are built the way they are, and known limitations
- [docs/benchmarks.md](docs/benchmarks.md): how performance was measured
- [docs/runbook.md](docs/runbook.md): what each AWS alarm means and what to do about it

## What's next

- A chaos test where a service gets slow instead of going down
