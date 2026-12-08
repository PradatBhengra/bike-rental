import { expect, test } from "vitest";
import { ridePin } from "./map";
import { ICONS } from "./ui";

test("ride pins pick the vehicle glyph and replace Leaflet's default box", () => {
  const html = (category: string | undefined) => String(ridePin(category, {}).options.html);
  expect(html("scooter")).toContain(ICONS.moped);
  expect(html("electric")).toContain(ICONS.moped);
  expect(html("cruiser")).toContain(ICONS.motorbike);
  expect(html(undefined)).toContain(ICONS.motorbike); // unknown category still gets a pin
  expect(ridePin("scooter", {}).options.className).toBe("ride-pin"); // no white .leaflet-div-icon square
  expect(ridePin("scooter", { selected: true }).options.iconSize).toEqual([38, 38]);
  expect(ridePin("scooter", { late: true }).options.html).toContain("#c2410c"); // late pins turn ember
});
