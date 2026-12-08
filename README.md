# Saal Bikes: bike rental with a RAG chatbot (alpha)

A self-drive scooter and motorbike rental website for a fictional company in Ranchi: booking, Razorpay test-mode
payments, staff pickup and return, analytics, live ride tracking on a map, and a chatbot that answers from the
customer's own data and from the company's help documents. A learning project; every user and payment is fake.

The demo data has 14 stations across Ranchi and about 110 vehicles of six real models (Honda Activa 6G, TVS Jupiter 125,
Ather 450X, Hero Splendor Plus, Bajaj Pulsar 150, Royal Enfield Classic 350), each with a made-up Ranchi registration
number, four months of ride history, some rides out right now and pickups due in the next day. Light and dark themes
follow the system setting.

Stack: FastAPI, PostgreSQL 17 (PostGIS, pgvector), Redis, React + TypeScript, Docker Compose, Caddy.

## What it does

- **Riders** find a desk on the map, pick a vehicle and a time, pay, and get a booking code to show at the desk.
  They can extend a ride, cancel for a refund by notice period, and see what they spend each week.
- **Staff** hand vehicles over and check them back in at their desk; a late return adds a late fee automatically.
- **Admins** watch rides out on a live map, read analytics, manage bookings and users, and upload the help documents
  the chatbot answers from.
- **The chatbot** answers policy questions from the help documents, citing them, and questions about the rider's
  own bookings and spending. It can cancel a booking, but only after the rider confirms on a card.

## How it is built

- **No double bookings:** a PostgreSQL exclusion constraint refuses two active bookings of one vehicle whose time
  ranges overlap, so the rule holds even when two requests arrive at once.
- **Background work:** emails and other slow work are written to an outbox in the same transaction as the change,
  then run by a worker from a job table (`FOR UPDATE SKIP LOCKED`), with retries.
- **Chatbot (RAG):** hybrid search over the help documents (pgvector HNSW plus full-text search, merged and
  reranked), tool calls for the rider's own data, answers streamed over server-sent events. Groq first, OpenRouter
  as the fallback.
- **Live tracking:** a separate service takes GPS points, stores them in a partitioned table, and pushes them to the
  map over a WebSocket through Redis pub/sub.
- **Analytics:** rollup tables kept up to date by events, and a materialized view for demand by hour.
- **Services:** `db`, `redis`, `garage` (S3 file storage for receipts), `mailpit` (catches email), `migrate`
  (dbmate), `api`, `worker`, `tracking`, `web` (Caddy serving the React app and routing `/api`, `/track`, `/ws`),
  and `simulator` for the demo.

## Run it

Needs Docker Desktop. On Windows run these in Git Bash.

```bash
# once: create .env with fresh random secrets (it stays on your machine; .gitignore keeps it out of git)
cat > .env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 16)
JWT_SECRET=$(openssl rand -hex 32)
SITE_ADDRESS=:8080
APP_URL=http://localhost:8090
COOKIE_SECURE=false
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=$(openssl rand -hex 16)
GROQ_API_KEY=
OPENROUTER_API_KEY=
S3_ACCESS_KEY=GK$(openssl rand -hex 12)
S3_SECRET_KEY=$(openssl rand -hex 32)
GARAGE_RPC_SECRET=$(openssl rand -hex 32)
GARAGE_ADMIN_TOKEN=$(openssl rand -hex 32)
EOF

docker compose up -d --build
bash scripts/garage-init.sh                              # once: file storage for receipts
docker compose exec api python -m app.seed               # once: stations, bikes, four months of fake rides
docker compose exec api python -m app.docs.ingest        # once: index the help documents (downloads ~1.2 GB of models)
```

Open http://localhost:8090. Emails sent by the app land in http://localhost:8090/mail.

| Role | Email | Password |
|---|---|---|
| Customer | asha@example.com | rider12345 |
| Staff | staff.morabadi-ground@saalbikes.test | staff12345 |
| Admin | admin@saalbikes.test | admin12345 |

Every station has a staff login in the same pattern, `staff.<station>@saalbikes.test`, for example
`staff.ranchi-junction@saalbikes.test` or `staff.birsa-munda-airport@saalbikes.test`.

- **Chat** needs `GROQ_API_KEY` (console.groq.com/keys) or `OPENROUTER_API_KEY` in `.env`, then `docker compose up -d`.
- **Payments** run in a fake mode until `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` (test mode) are set.
- **On a public server** (`compose.prod.yaml`): set `SITE_ADDRESS` to the domain (Caddy then gets an HTTPS
  certificate), `APP_URL` to `https://` that domain, `COOKIE_SECURE=true`, and `MAILPIT_UI_AUTH=user:password` to
  lock the mail inbox.
- **Live map demo:** `docker compose --profile demo up -d --no-deps simulator` starts six more rides and moves every
  tracked ride. The live map lists rides out and upcoming pickups with each vehicle's plate. `--no-deps` keeps the
  database running.
- **Existing database:** the motor-fleet migration expects an empty fleet. To reload the demo data, drop only the
  database volume (`docker compose down`, then `docker volume rm bikerental_pgdata`), start again, and seed and ingest.

## Tests

```bash
docker build -t bikerental-db:dev db
py -3.13 -m venv .venv && .venv/Scripts/pip install -e "api[dev]"
cd api && ../.venv/Scripts/python -m pytest -q     # needs Docker: the tests start a throwaway Postgres and Redis
cd ../web && npm ci && npm test
```
