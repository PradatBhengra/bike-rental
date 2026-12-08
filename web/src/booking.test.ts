import { expect, test } from "vitest";
import { hour, money } from "./api";
import { between, calendarFile, defaultWindow, endFor, groupDesks, lengthOf, outsideHours, shift } from "./booking";

// 2026-12-05 08:10 in Ranchi is 02:40 UTC
const at = (hhmm: string) => new Date(`2026-12-05T${hhmm}:00+05:30`);

test("the first pickup is the next half hour, inside opening hours, else tomorrow at opening", () => {
  expect(defaultWindow("06:00:00", "21:00:00", at("08:10"))).toEqual({
    start: "2026-12-05T09:00",
    end: "2026-12-05T11:00",
  });
  expect(defaultWindow("06:00:00", "21:00:00", at("04:00")).start).toBe("2026-12-05T06:00"); // before opening
  expect(defaultWindow("06:00:00", "21:00:00", at("19:30")).start).toBe("2026-12-06T06:00"); // too late today
});

test("wall-clock maths crosses midnight and month ends", () => {
  expect(shift("2026-12-31T23:00", 120)).toBe("2027-01-01T01:00");
  expect(between("2026-12-05T10:00", "2026-12-06T10:30")).toBe(24 * 60 + 30);
});

test("ride lengths set the return time, and typed times find their button", () => {
  expect(endFor("2026-12-05T10:00", "4", "21:00:00")).toBe("2026-12-05T14:00");
  expect(endFor("2026-12-05T10:00", "day", "21:00:00")).toBe("2026-12-05T21:00");
  expect(lengthOf("2026-12-05T10:00", "2026-12-05T18:00", "21:00:00")).toBe("8");
  expect(lengthOf("2026-12-05T10:00", "2026-12-05T13:00", "21:00:00")).toBeNull();
  expect(outsideHours("2026-12-05T21:30", "06:00:00", "21:00:00")).toBe(true);
  expect(outsideHours("2026-12-05T21:00", "06:00:00", "21:00:00")).toBe(false);
});

test("desk hours read the way people say them", () => {
  expect(hour("21:00:00")).toBe("9 pm");
  expect(hour("06:30:00")).toBe("6:30 am");
  expect(hour("12:00:00")).toBe("12 pm");
  expect(hour("00:00:00")).toBe("12 am");
});

test("desks group by distance only once distances are known", () => {
  const desks = [
    { name: "Lalpur", address: "Lalpur", distance_m: 800 },
    { name: "Harmu", address: "Harmu Road", distance_m: 3900 },
  ];
  expect(groupDesks(desks, "").map(([g, l]) => [g, l.length])).toEqual([
    ["Within 2 km", 1],
    ["Further away", 1],
  ]);
  expect(groupDesks(desks, "road")[0][1][0].name).toBe("Harmu"); // the address is searched too
  expect(
    groupDesks(
      desks.map((d) => ({ ...d, distance_m: null })),
      "",
    ),
  ).toEqual([[null, expect.any(Array)]]);
  expect(groupDesks(desks, "airport")).toEqual([]);
});

test("the calendar file is valid text in UTC with its commas escaped", () => {
  const ics = calendarFile({
    code: "BK-YWN6MV",
    start_at: "2026-12-06T10:00:00+05:30",
    end_at: "2026-12-06T12:00:00+05:30",
    bike_type_name: "Ather 450X",
    station_name: "Lalpur",
    address: "Circular Road, Lalpur",
    url: "https://saal.example/bookings/1",
  });
  expect(ics).toContain("DTSTART:20261206T043000Z");
  expect(ics).toContain("DTEND:20261206T063000Z");
  expect(ics).toContain("LOCATION:Lalpur\\, Circular Road\\, Lalpur");
  expect(ics.split("\r\n")[0]).toBe("BEGIN:VCALENDAR");
});

test("money shows whole rupees plainly and paise always as two digits", () => {
  expect(money(16800)).toBe("₹168");
  expect(money(4350350)).toBe("₹43,503.50");
  expect(money(null)).toBe("₹0");
});
