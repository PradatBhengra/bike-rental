# Motor fleet, palette and live ride list: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn Saal Bikes into a realistic scooter and motorbike rental: new palette with light and dark themes, a
real-model fleet with number plates across 14 Ranchi stations, a live ride list on the tracking page, and a chatbot
whose documents match.

**Architecture:** Colours are CSS tokens swapped per theme (`data-theme` on `<html>`). Fleet data changes through one
new migration plus the seed; the booking engine is untouched. The live list extends `GET /admin/fleet/live`. Help
documents are Markdown in `corpus/`, re-indexed by the existing ingest.

**Tech Stack:** FastAPI, PostgreSQL 17 (PostGIS, pgvector), dbmate, React 19 + Tailwind 4, Leaflet, Recharts, pytest,
vitest, Playwright (scratchpad only).

**Spec:** `docs/superpowers/specs/2026-12-04-motor-fleet-design.md`

## Global Constraints

- Palette: `#010736` `#0d1c42` `#22396f` `#fcf1d0`; theme values exactly as the spec's token table.
- Categories: `scooter`, `electric`, `motorcycle`, `cruiser`.
- Models and prices (hourly / daily cap / late fee per hour, in paise): Honda Activa 6G 5000/45000/8000 · TVS Jupiter 125
  5500/50000/9000 · Ather 450X 7000/65000/11000 · Hero Splendor Plus 4500/40000/7000 · Bajaj Pulsar 150
  6500/60000/10000 · Royal Enfield Classic 350 12000/110000/18000.
- Plates: `JH 01 [A-Z]{2} \d{4}`, unique. Rental plates are black with yellow letters (Indian self-drive rule).
- GPS jump filter: 33 m/s (about 120 km/h).
- No licence upload, no fuel/km/deposit billing. Guides are Saal Bikes' own notes, never copied manuals.
- Every task ends with backend tests, frontend tests and build green. Commits stage files by name; never `.env`,
  `.gitignore`, test harnesses or screenshots.

## Review Focus

1. Seed run at night (stations closed): "out now" and "upcoming" demo bookings must still be created, not crash on
   opening-hour validation. Test: `test_seed_runs_on_an_empty_database` runs with the clock pinned to 23:30 IST.
2. A scooter GPS point at 100 km/h must be kept, one at 150 km/h dropped. Test in `test_tracking.py`.
3. Staff on the live page see only their station's rides and pickups. Test in `test_fleet_snapshot`.
4. Dark theme text contrast: every text token on its background ≥ 4.5:1. Scratchpad contrast check in Task 1.
5. The chatbot asked about a bicycle ("hire a cycle") answers that the fleet is scooters and motorbikes, not invent a
   bicycle. Checked in Task 6's conversation script.

---

### Task 1: Palette, light and dark themes

**Files:**
- Modify: `web/src/index.css` (token values, dark block, `on-navy` token, chart overrides)
- Modify: `web/index.html` (theme-color `#0d1c42`; pre-paint script already added)
- Modify: `web/src/ui.tsx`, `web/src/chat.tsx`, `web/src/pages/*.tsx` (`text-white` on navy fills → `text-on-navy`)
- Modify: `web/src/pages/analytics.tsx` (bar/line colours `#22396f`, `#7d8fbf`), `web/src/map.tsx`, `web/src/pages/ride.tsx`,
  `web/src/pages/admin.tsx`, `web/src/pages/customer.tsx` (map/Razorpay hex `#0f4870`/`#3581bc` → palette)

**Interfaces:**
- Produces: tokens `ink chrome navy on-navy brand sky mist mist-soft frost canvas surface` plus semantic colours, in both
  themes; `ThemeToggle` in `ui.tsx` (already written) stores `localStorage.theme` = `light|dark`.

- [ ] **Step 1:** Set light values in `@theme` and dark values in `:root[data-theme="dark"]` from the spec table; add
  `--color-on-navy` (#ffffff / #010736); dark slates `50 #122452, 100 #172b5c, 200 #22396f, 300 #2f4a86, 400 #6b7fae,
  500 #95a5c8, 600 #b3c0dc, 700 #d0d9ec`; `--heat` `34 57 111` / `252 241 208`; chart overrides map `#22396f` → `#fcf1d0`
  and `#7d8fbf` → `#9fb2e0` in dark. Choose `mist-soft` so cream panels stand out from the canvas (check by screenshot).
- [ ] **Step 2:** Replace `text-white` with `text-on-navy` wherever the background is `bg-navy` (button class, user chat
  bubble, brand mark, active filter chip, auth mark). Leave `text-white` on `bg-chrome` and `bg-danger-solid`.
- [ ] **Step 3:** Contrast check (scratchpad `contrast.js`): WCAG ratio for ink/canvas, ink/surface, brand/surface,
  on-navy/navy, brand/mist, frost/chrome, success|warning|danger on their soft fills, both themes. Expected: all ≥ 4.5.
- [ ] **Step 4:** `npx tsc --noEmit && npm test && npm run build` in `web/`. Expected: pass, 2 tests.
- [ ] **Step 5:** Rebuild web container; screenshot Find a bike, booking, ride HUD, desk, admin dashboard, phone drawer in
  both themes; toggle persists across reload. Fix anything unreadable.
- [ ] **Step 6:** Commit `web/index.html web/src/index.css web/src/ui.tsx web/src/chat.tsx web/src/map.tsx web/src/pages/*.tsx`
  — "Palette and light/dark themes".

### Task 2: Motor fleet schema, seed, GPS limit

**Files:**
- Create: `db/migrations/20261204000100_motor_fleet.sql`
- Modify: `api/app/seed.py`, `api/app/admin/routes.py:109-120`, `api/app/tracking.py:26`, `api/app/catalog/service.py:56`
  (select `t.make`), `api/app/catalog/routes.py` (`BikeTypeOut.make`), staff desk/bikes queries (add `registration_no`)
- Modify: `web/src/ui.tsx` (new `Plate`), `web/src/pages/staff.tsx` (plate on desk rows and station bikes; "Check the
  rider's driving licence and ID" line above the Hand over button)
- Test: `api/tests/test_seed.py`, `api/tests/test_tracking.py`, `api/tests/conftest.py:115`, `api/tests/test_analytics.py:64`

**Interfaces:**
- Produces: `bike_type.make text NOT NULL DEFAULT ''`; `bike.registration_no text UNIQUE`, `bike.colour text`,
  `bike.model_year int`; category check `('scooter','electric','motorcycle','cruiser')`; `seed.STATIONS` (14 tuples),
  `seed.BIKE_TYPES` (6 dicts with `make`, `per_station`); `seed.plate(rng) -> str`; `seed.demo_now(conn, rng, now)`
  creates ~8 picked-up rides (one `ride_point` each near the station) and ~10 confirmed bookings starting within 24 h,
  inserting directly like `simulator.start_rides` so opening hours never block it.
- Produces: `Plate({ no }: { no: string })` in `ui.tsx` — black plate, yellow mono letters, `aria-label="Registration <no>"`.

- [ ] **Step 1: Failing tests.** In `test_seed.py`: after `seed.run(conn, days=3, customers=4)` with time pinned to
  23:30 IST, assert 14 stations; every bike has a plate matching `^JH 01 [A-Z]{2} \d{4}$`; plates are unique; categories
  ⊆ the four; at least 1 `picked_up` and 1 `confirmed` booking starting within 24 h. In `test_tracking.py`:
  `test_scooter_speeds_are_kept` — two points 28 m/s apart kept, two at 42 m/s apart → second dropped.
- [ ] **Step 2:** `cd api && ../.venv/Scripts/python -m pytest tests/test_seed.py tests/test_tracking.py -q`. Expected: FAIL.
- [ ] **Step 3:** Migration (drop and recreate the category check, add columns); seed data (14 stations, 6 models, 6–10
  vehicles per station, plates/colours/years from the seeded RNG, staff per station unchanged pattern, Asha's Friday
  booking on the Activa); `MAX_SPEED_MPS = 33`; admin `BikeTypeIn.category` literal and `make`; `BikeIn` optional
  `registration_no`, `colour`, `model_year`; fix `conftest.py` and `test_analytics.py` names (`'scooter'`, "Honda Activa 6G").
- [ ] **Step 4:** Full backend suite. Expected: all pass (104 + new).
- [ ] **Step 5:** Commit migration, seed, routes, tracking, tests — "Scooter and motorbike fleet with plates, 14 stations".

### Task 3: Help documents for the motor fleet

**Files:**
- Delete: `corpus/manual-city-cruiser.md`, `manual-trail-hybrid.md`, `manual-ridge-mtb.md`, `manual-volt-e.md`,
  `ebike-error-codes.md`, `route-kanke-dam.md`, `route-ranchi-lake.md`
- Create: `corpus/guide-activa-6g.md`, `guide-jupiter-125.md`, `guide-ather-450x.md`, `guide-splendor-plus.md`,
  `guide-pulsar-150.md`, `guide-classic-350.md` (type `manual`, `bike_type` = the model slug), `ev-charging-warnings.md`
  (type `error_codes`), `route-patratu-valley.md`, `route-hundru-falls.md` (type `route`, with `route:` coordinates)
- Modify: `corpus/rental-terms.md`, `damage-accidents.md`, `late-returns-fees.md` (late fees = seed prices),
  `cancellations-refunds.md` (keep section numbering: §2.1 refund rule, §2.2 refund timing, §3.1 no-show),
  `repair-troubleshooting.md` (breakdowns, punctures, roadside help), `riding-in-ranchi.md` (helmet law, traffic,
  parking), `station-guide.md` (14 stations), `privacy-tracking.md` (wording)
- Modify: `api/eval/golden.json`, `api/tests/test_docs.py:72-73`, `api/tests/test_chat.py:140-141`, `api/app/chat/loop.py:38`
- Modify: `web/src/chat.tsx` (suggested questions), `web/src/pages/customer.tsx` (`BikeArt` → scooter silhouette)

**Interfaces:**
- Consumes: model slugs from Task 2 (`activa-6g`, `jupiter-125`, `ather-450x`, `splendor-plus`, `pulsar-150`, `classic-350`).

- [ ] **Step 1: Failing tests.** `test_doc_type_filter`: query "what does the red battery warning mean" with
  `doc_type="error_codes"` → slugs `{"ev-charging-warnings"}`, top anchor `s1-2`. `test_chat` fixture: search "Ather range".
  Existing `test_late_fees_match_pricing` (line ~133) must pass against the new late-fee table.
- [ ] **Step 2:** Run `tests/test_docs.py tests/test_chat.py`. Expected: FAIL.
- [ ] **Step 3:** Write the documents (Markdown, front matter `slug/title/type[/bike_type][/route]`, numbered `##`/`###`
  sections), golden questions (28, one or two expected anchors each), system prompt "anything unrelated to riding or
  this company", chat suggestions ("How much did I spend last month?", "If I cancel my Friday booking, how much do I get
  back?", "What licence do I need for the Classic 350?"), scooter SVG.
- [ ] **Step 4:** Full backend suite and `npm test && npm run build`. Expected: pass.
- [ ] **Step 5:** Commit corpus, eval, tests, loop prompt, chat.tsx, customer.tsx — "Help documents for scooters and motorbikes".

### Task 4: Live ride list on the tracking page

**Files:**
- Modify: `api/app/rides.py:83-103` (`fleet_live`), `api/tests/test_tracking.py` (`test_fleet_snapshot`)
- Modify: `web/openapi.json`, `web/src/schema.d.ts` (regenerate), `web/src/pages/admin.tsx` (`LiveMap`), `web/src/map.tsx`
  (`FlyTo`)

**Interfaces:**
- Produces: `GET /admin/fleet/live` → `{rides, upcoming, stations}`. Ride rows: `booking_id code bike_code make model
  registration_no colour rider rider_phone station_id station_name picked_up_at due_back overdue lat lng recorded_at
  speed_mps`. Upcoming rows: same vehicle/rider/station fields plus `starts_at`, no position. Staff: own station only.
  Upcoming = `status = 'confirmed'` and start within the next 24 h (24 h, not "today", so a late-evening demo is not
  empty; label "Upcoming pickups").
- Consumes: `Plate` from Task 2. Produces: `FlyTo({ at }: { at: [number, number] | null })` in `map.tsx`.

- [ ] **Step 1: Failing test.** Extend `test_fleet_snapshot`: a picked-up ride and a confirmed booking 3 h ahead at
  station A, one at station B; admin sees both lists with `registration_no` and `make`; staff of A sees only A's.
- [ ] **Step 2:** Run it. Expected: FAIL (no `upcoming` key).
- [ ] **Step 3:** Implement the query; regenerate `openapi.json` from `app.main:app.openapi()` and run `npm run gen:api`.
- [ ] **Step 4:** `LiveMap`: grid `lg:grid-cols-[360px_1fr]`, list first (scrolls inside `max-h-[70vh]`), tabs "On ride (n)" /
  "Upcoming pickups (n)", search box filtering plate/rider/code, rows with `Plate`, "make model · colour", rider and
  phone, station, due or start time, overdue/minutes-left chip, last fix age; selecting a row sets `selected`, map
  `FlyTo` pans (ride position or its station), selected marker radius 11 with a ring. On phones the list goes under the map.
- [ ] **Step 5:** Backend suite, `tsc`, `npm test`, build. Expected: pass.
- [ ] **Step 6:** Commit — "Live ride list with vehicle and rider details".

### Task 5: Reset local data and verify end to end

- [ ] **Step 1:** `docker compose down`, `docker volume rm bikerental_pgdata`, `docker compose up -d --build`, seed, ingest
  (keep the `models` volume). Expected: seed prints 14 stations; ingest indexes 15 documents.
- [ ] **Step 2:** Retrieval eval: `docker compose exec api python -m app.eval retrieval`. Expected: recall@5 ≥ the
  bicycle corpus's last run, or fix the documents/questions that miss.
- [ ] **Step 3:** Update the scratchpad e2e script (station names, model names, plate column) and run it; start the
  simulator; screenshot the live list in both themes. Expected: all steps pass.
- [ ] **Step 4:** README: login table (new staff emails), fleet description, simulator note. Commit README only.

### Task 6: Chatbot check (needs `GROQ_API_KEY` in `.env`)

- [ ] **Step 1:** Scripted conversations through `/api/v1/chat`: each tool once (bookings, history, spend, stats, fees,
  cancel quote, availability, price, stations, docs search) and propose → confirm for book, cancel, extend; plus the
  bicycle question from Review Focus 5 and a prompt-injection attempt. Record answer, tools used, citations.
- [ ] **Step 2:** Fix any wrong tool call, broken card or uncited policy answer (TDD with `FakeLLM` in `test_chat.py`).
- [ ] **Step 3:** Report results to the owner; commit fixes if any.
