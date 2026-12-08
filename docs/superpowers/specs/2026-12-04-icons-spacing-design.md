# Minimal icons, bike map markers, roomier layout: design

Date: 2026-12-04. Status: awaiting approval. Size: small change (frontend only).

## Why

The owner wants the menus and markers to look like a clean, minimal line-icon set (reference: a single-stroke house
with rounded corners), rides on the map shown as a bike, and the layout less cramped: elements spaced out and rounded so
the site reads cleaner to a visitor or interviewer.

## Goals

1. One minimal line-icon style everywhere: menus for every role, buttons that carry icons, empty states.
2. Rides on the live map and ride page drawn as a bike icon in a round pin; stations stay as plain dots.
3. Vehicle cards and model pages show the matching scooter or motorbike icon instead of the hand-drawn silhouettes.
4. A spacing and rounding pass over the cramped patterns found in the survey.
5. The owner approves every icon on a preview page before it is wired in; nothing is committed without approval.

## Non-goals

- No stock photos (the owner switched to icons).
- No new npm dependency; no change to backend, data or behaviour.

## Approaches (owner picked A)

- **A. Lucide for interface icons, Tabler for vehicles (chosen).** Lucide's house is almost identical to the reference;
  Lucide has no scooter or motorbike, Tabler has both. Same 24 px grid, 2 px stroke, round caps and joins, so they mix.
- B. Tabler for everything: one family, but squarer than the reference.
- C. An npm icon package: a dependency for about 25 icons.

Icons are copied as SVG paths into the existing `Icon` component in `web/src/ui.tsx` (as today), with the licence named
in a comment (Lucide ISC, Tabler MIT).

## Design

### Icons

| Use | Icon (set) |
|---|---|
| Find a bike / Dashboard | `search` / `house` (Lucide) |
| My bookings, bookings | `calendar-days` (Lucide) |
| My analytics | `chart-column` (Lucide) |
| Dues | `wallet` (Lucide) |
| Help | `circle-help` (Lucide) |
| Chat, Ask Saal | `message-circle` (Lucide) |
| Desk | `clipboard-list` (Lucide) |
| Station bikes, motorcycles | `motorbike` (Tabler) |
| Scooters, electric | `scooter` / `scooter-electric` (Tabler) |
| Live map | `map` (Lucide) |
| Users / Documents / Chat review / System | `users` / `file-text` / `flag` / `settings` (Lucide) |
| Account, menu, close, log out | `user`, `menu`, `x`, `log-out` (Lucide) |
| Theme toggle | `sun` / `moon` (Lucide) |

### Map markers

- Rides: a 30 px round pin (Leaflet `divIcon`) in cream with a dark ring and a navy `motorbike` or `scooter` glyph
  matching the vehicle's category; red pin when late; 38 px with a thicker ring when selected. Same pin for the rider's
  own position on the ride page.
- Stations: unchanged navy dots with a cream ring.

### Spacing and rounding

- Card grids and tile rows: gaps from 10–12 px to 16 px; vertical gap between page sections 24 px.
- Rows inside cards (live ride list, desk queues, booking payments and history, chat review flags): separate rounded
  tiles with 8 px between them instead of rows joined by hairlines.
- Admin tables keep the table shape (long lists scan better) with more cell padding; row buttons shortened so they do
  not wrap ("Out of service" / "Back in service"), plate and code stacked cleanly.
- Text box and button pairs: 12 px apart, aligned.
- Header buttons: 12 px apart.
- Chips side by side: 8 px apart.
- Rounding: cards 20 px (from 16), buttons and inputs 14 px (from 12), tiles 14 px.
- Booking page shows the plate instead of the internal bike code.

### Approval

A preview page (scratchpad, not in the repo) shows every icon at menu size and large, in light and dark, the ride pin
states on a map, and a vehicle card. The owner approves or swaps icons there before they are wired in; after wiring,
screenshots of each page in both themes go to the owner before any commit.

## Left to the builder

Exact paddings inside tiles, the pin's shadow, and icon size on vehicle cards, within the rules above.
