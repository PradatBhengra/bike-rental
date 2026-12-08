# Motor fleet, new palette, live ride list: design

Date: 2026-12-04. Status: awaiting approval.

## Why

The site should look and behave like a real two-wheeler rental in Ranchi when an interviewer opens it: real scooters
and motorbikes with number plates, stations across the city, rides moving on the live map, and a chatbot whose answers
match that fleet. The owner chose scooters and motorbikes over bicycles (option B), and a new colour palette with light
and dark themes.

## Goals

1. Palette `#010736` `#0d1c42` `#22396f` `#fcf1d0` with a light and a dark theme, switchable, following the system
   setting until the visitor picks one.
2. Fleet of real scooter and motorbike models, each vehicle with make, model, colour, year and a registration number.
3. Live tracking page: a scrollable list on the left of rides out now and bookings due for pickup today, with vehicle
   and rider details; selecting one finds it on the map.
4. Realistic data: more stations across Ranchi, ~120 vehicles, months of history, rides out right now.
5. Chatbot checked end to end against the new fleet once a Groq key is in `.env`.

## Non-goals

- No driving-licence upload or verification in the app: staff check the licence at the desk, as the rental terms say.
- No fuel or kilometre billing: no new fee logic. Fuel and km rules live in the rental terms only.
- No security deposit.
- Map tiles stay light in the dark theme (OpenStreetMap's standard tiles).

## Anti-goals

- Copying real manufacturers' manuals or inventing official error codes for real brands. Vehicle guides are Saal
  Bikes' own short quick-start notes, generic where exact facts are uncertain.
- Breaking the booking engine: overlap rule, holds, payments, desk flow and analytics keep working unchanged.

## Approaches considered

- **A. Keep bicycles, add make/model and a frame number.** Small, and the chatbot docs stay true. Rejected by the
  owner: bicycles have no registration numbers, and the owner wants the realism of a scooter/motorbike rental.
- **B. Switch to scooters and motorbikes (chosen).** New categories, models, plates, rules and help documents.
- **C. Mixed fleet (bicycles plus scooters).** Most data to maintain and two sets of rules for the chatbot. Rejected:
  more work than B with no gain for the demo.

## Design

### 1. Palette and themes (frontend only)

The overhaul's colour tokens were already split so each has one job; the themes only change values.

| Token (job) | Light | Dark |
|---|---|---|
| `canvas` page background | `#fbf5e2` (cream tint) | `#010736` |
| `surface` cards, inputs | `#fffdf7` | `#0d1c42` |
| `ink` main text | `#010736` | `#fcf1d0` |
| `chrome` sidebar, ride HUD, drawer | `#0d1c42` | `#00041f` |
| `navy` primary button fill | `#22396f` | `#fcf1d0` |
| `on-navy` text on that fill (new) | `#ffffff` | `#010736` |
| `brand` accent text, links | `#22396f` | `#fcf1d0` |
| `sky` borders, focus rings | `#22396f` | `#4a64a3` |
| `mist` highlight fill, chips | `#fcf1d0` | `#22396f` |
| `frost` accent text on chrome | `#fcf1d0` | `#fcf1d0` |

Slate greys are re-tinted toward navy in dark mode; success, warning and danger keep AA contrast in both. A sun/moon
button sits in the top bar (customers, visitors, phones) and the sidebar (staff, admin). `index.html` applies the saved
choice before first paint. Charts recolour through CSS.

### 2. Motor fleet

- New migration: bike categories become `scooter`, `electric`, `motorcycle`, `cruiser` (database and admin API);
  `bike_type.make` added; each `bike` gets `registration_no` (unique), `colour`, `model_year`.
- Six models (prices per hour / per day cap / late fee per hour):
  Honda Activa 6G scooter ₹50/₹450/₹80 · TVS Jupiter 125 scooter ₹55/₹500/₹90 · Ather 450X electric ₹70/₹650/₹110 ·
  Hero Splendor Plus motorcycle ₹45/₹400/₹70 · Bajaj Pulsar 150 motorcycle ₹65/₹600/₹100 ·
  Royal Enfield Classic 350 cruiser ₹120/₹1,100/₹180.
- Plates in the Ranchi RTO format `JH 01 XX 1234`, generated deterministically by the seed.
- GPS filter limit raised from 54 km/h to 120 km/h; the simulator rides at scooter speeds.

### 3. Stations and data

- 14 stations: the current 8 plus Birsa Munda Airport, Bariatu (near RIMS), Kanta Toli, Booty More, Ratu Road and
  Argora, with real coordinates and opening hours (airport and junction open longest).
- 6 to 10 vehicles per station, mixed models (~120 total). Same 120 days of history.
- Each new station gets a staff login in the existing pattern (`staff.<station-slug>@saalbikes.test`); the README's
  login table is updated. The desk's hand-over step shows a "check the rider's licence and ID" reminder (my call).
- The seed leaves about 8 rides out now and about 10 bookings due for pickup today, so the live list and desk are
  never empty; `docker compose --profile demo up simulator` moves the rides out.

### 4. Live tracking list

- `GET /admin/fleet/live` returns two lists. `rides` (out now) adds make, model, registration, colour, rider phone,
  station, picked-up time, last fix time and speed. `upcoming` (confirmed, pickup today) has the same vehicle and rider
  fields. Staff still see only their station.
- Page layout: list on the left (scrollable, tabs "On ride" / "Pickups today", search by plate, rider or code), map on
  the right. Each row shows a number-plate styled registration, make and model, rider, due time and an overdue or
  minutes-left chip. Selecting a ride pans the map to it and highlights its marker; selecting a pickup pans to its
  station. On phones the list sits under the map.

### 5. Help documents and chatbot

- Rewrite all 15 corpus documents for scooters and motorbikes: one quick guide per model (6, replacing 4 bicycle
  manuals), EV charging and warning lights (replacing e-bike error codes), breakdowns and punctures, riding in Ranchi
  (helmet law, parking), two scenic rides (Patratu Valley, Hundru Falls) with route lines, and updated rental terms
  (licence, ID, age 18+, helmets, fuel and charge rules), damage, late returns, cancellations, privacy, station guide.
- Re-index, update the retrieval test questions (`api/eval/golden.json`), test fixtures and the chat's suggested
  questions.
- Chatbot check, once `GROQ_API_KEY` is set: run real conversations through every tool (bookings, history, spend,
  stats, fees, cancel quote, availability, price, stations, document search, and propose/confirm booking, cancel and
  extend), plus the retrieval evaluation. Report what works and fix what does not.

## Constraints

- Local data is reset to load the new fleet: only the Postgres volume is dropped; the 1.2 GB model cache volume stays.
- All 104 backend tests, frontend tests and the browser walk-through must pass after each part.
- Commits contain only repo files: no `.env`, `.gitignore` edits or test harnesses.

## Order of work (one commit each)

1. Palette and themes. 2. Motor fleet, stations, data, documents. 3. Live tracking list. 4. Chatbot check and fixes.

## Left to the builder

Exact copy of the help documents, colours of each vehicle, station opening hours, the scooter silhouette art, and the
row layout details of the live list, within the rules above.
