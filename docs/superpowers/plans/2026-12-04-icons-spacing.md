# Minimal icons, bike map markers, roomier layout: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hand-drawn icons with Lucide/Tabler line icons, draw rides on maps as bike pins, and give the
layout more space and rounder corners, with the owner approving icons and screenshots before anything is committed.

**Architecture:** Icons stay in the existing `Icon` component (`web/src/ui.tsx`), now storing each icon's inner SVG
markup copied from the icon sets. Ride pins are Leaflet `divIcon`s built from the same markup in `web/src/map.tsx`.
Spacing changes are Tailwind class and token edits; no behaviour changes.

**Tech Stack:** React 19, Tailwind 4, react-leaflet 5, vitest; Lucide (ISC) and Tabler (MIT) SVGs copied in.

**Spec:** `docs/superpowers/specs/2026-12-04-icons-spacing-design.md`

## Global Constraints

- Icon sets: Lucide `lucide-static@0.544.0` for interface icons, Tabler `@tabler/icons@3` outline for `motorbike`,
  `scooter`, `scooter-electric`. 24 px viewBox, stroke 2, round caps and joins, `currentColor`.
- No new npm dependency. Licences named in a comment next to the icon map.
- Rounding: cards 20 px, buttons/inputs/tiles 14 px. Gaps: card grids 16 px, sections 24 px, tile lists 8 px,
  input+button 12 px, header buttons 12 px, chips 8 px.
- Ride pin: 30 px (38 px selected), cream fill, dark ring, navy glyph; red when late. Stations stay dots.
- No commits until the owner approves (standing instruction). The preview page lives in the scratchpad, not the repo.

## Review Focus

1. A misspelt icon name renders an empty box silently. Test: every name used in `NAV`/`TABS` exists in `ICONS`.
2. Leaflet's default `.leaflet-div-icon` style draws a white square behind custom pins. Pin `className` must override it;
   checked on the preview page and in screenshots.
3. Renamed button labels ("Out of service") break the scratchpad e2e script. Update its selectors in Task 4.
4. Pins on the light map tiles in dark theme must stay readable (cream pin, dark ring). Checked in dark screenshots.
5. A ride whose vehicle category is unknown still gets a pin (motorbike fallback). Covered by `ridePin` default.

---

### Task 1: Icon preview page (approval gate)

**Files:** Create (scratchpad only): `icons/preview.html`, `icons/*.svg`

- [ ] **Step 1:** Download the 22 icons named in the spec's table from unpkg into the scratchpad.
- [ ] **Step 2:** Build `preview.html`: every icon at 20 px (menu size) and 48 px with its name and set, on light
  (`#fbf5e2`) and dark (`#010736`) backgrounds; the ride pin in normal, late and selected states over a map tile
  screenshot; a vehicle card with the scooter and motorbike icons.
- [ ] **Step 3:** Open it, screenshot it, show the owner. **Stop until the owner approves or names swaps.**

### Task 2: Icon component and menus

**Files:** Modify `web/src/ui.tsx` (`ICONS`, `Icon`, export `NAV`, `TABS`, `ICONS`); Test `web/src/ui.test.tsx`

**Interfaces:** Produces `ICONS: Record<string, string>` (inner SVG markup) and `Icon({ name, className })` unchanged
for callers; icon names `search house calendar chart wallet help chat desk motorbike scooter scooter-electric map users
doc flag gear user menu close logout sun moon` (old names kept so callers do not change).

- [ ] **Step 1: Failing test** `every menu icon exists`: for each `[, , icon]` in `Object.values(NAV).flat()` and
  `Object.values(TABS).flat()`, `expect(ICONS[icon]).toBeTruthy()`; and `render(<Icon name="motorbike" />)` contains an
  `svg` with at least one child element.
- [ ] **Step 2:** `npx vitest run src/ui.test.tsx` → FAIL (`NAV` not exported / `motorbike` missing).
- [ ] **Step 3:** Replace `ICONS` with the approved markup; `Icon` renders it with `dangerouslySetInnerHTML` (static
  strings from this file only, never user input); Station bikes menu item uses `motorbike`.
- [ ] **Step 4:** `npx vitest run` → PASS; `npx tsc --noEmit` clean.

### Task 3: Vehicle icons and ride pins

**Files:** Modify `web/src/map.tsx` (`ridePin`), `web/src/pages/admin.tsx` (LiveMap markers), `web/src/pages/ride.tsx`
(own position), `web/src/pages/customer.tsx` (`BikeArt` → `Icon`), `api/app/rides.py` (`FLEET_ROW` adds `t.category`);
Test `api/tests/test_tracking.py::test_fleet_lists_rides_and_upcoming_pickups`

**Interfaces:** Produces `ridePin(category: string | undefined, opts: { late?: boolean; selected?: boolean }): L.DivIcon`
— `scooter`/`electric` → scooter glyph, anything else → motorbike; `className: "ride-pin"` (no default Leaflet box).

- [ ] **Step 1: Failing test:** extend the fleet test with `assert ride_row["category"] == "scooter"`; run → FAIL.
- [ ] **Step 2:** Add `t.category` to `FLEET_ROW`; run → PASS.
- [ ] **Step 3:** Implement `ridePin`; LiveMap uses `<Marker icon={ridePin(r.category, {late, selected})}>` in place of
  `CircleMarker`; ride page's own position uses `ridePin` with the category from the cached `["bike-types"]` query;
  vehicle cards and model page use `<Icon name={scooter ? "scooter" : "motorbike"} />` at 56 px / 112 px.
- [ ] **Step 4:** Backend suite, `tsc`, `npm test`, build → all pass.

### Task 4: Spacing and rounding pass

**Files:** Modify `web/src/index.css` (radius tokens), `web/src/ui.tsx` (header gaps), `web/src/pages/customer.tsx`,
`staff.tsx`, `admin.tsx`, `analytics.tsx`, `ride.tsx`, `auth.tsx`, `web/src/chat.tsx`; scratchpad `e2e/run.js`

- [ ] **Step 1:** Tokens: `--radius-card: 1.25rem`, `--radius-control: 0.875rem`.
- [ ] **Step 2:** Apply the spec's gaps; convert joined rows to tiles (live list, desk queues, payments, history, chat
  review); admin tables get `px-5 py-4` cells; station bike buttons read "Out of service" / "Back in service" with
  `whitespace-nowrap`; booking page shows `Plate` instead of the bike code.
- [ ] **Step 3:** Update e2e selectors for the renamed buttons; run the e2e script → 37/37.
- [ ] **Step 4:** Rebuild web; screenshot every page in light and dark, desktop and phone; show the owner.
  **Stop until the owner approves.** Commit only on the owner's word.
