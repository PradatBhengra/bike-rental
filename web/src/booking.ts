/** Pure helpers for the booking flow and the pass: no React, no requests, so they are easy to test. */

import { toLocalInput } from "./api";

const pad = (n: number) => String(n).padStart(2, "0");
const minutesOf = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};
/** "2026-12-06T10:00" plus minutes, still as a Ranchi wall-clock string (no timezone maths: it never leaves IST). */
export function shift(local: string, minutes: number) {
  const [d, t] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const when = new Date(Date.UTC(y, mo - 1, da, 0, minutesOf(t) + minutes));
  return `${when.getUTCFullYear()}-${pad(when.getUTCMonth() + 1)}-${pad(when.getUTCDate())}T${pad(when.getUTCHours())}:${pad(when.getUTCMinutes())}`;
}

/** Minutes from one wall-clock string to another. */
export function between(a: string, b: string) {
  return (Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / 60000;
}

/** The first sensible pickup: the next half hour at least 30 minutes away, inside opening hours with two hours to
 * spare; else tomorrow at opening time. Returns the pickup and a two-hour return. */
export function defaultWindow(opens: string, closes: string, now = new Date()) {
  const local = toLocalInput(now);
  const [today, time] = local.split("T");
  const soon = Math.ceil((minutesOf(time) + 30) / 30) * 30;
  const open = minutesOf(opens);
  const start =
    soon <= minutesOf(closes) - 120
      ? shift(`${today}T00:00`, Math.max(soon, open))
      : shift(`${today}T00:00`, 24 * 60 + open);
  return { start, end: shift(start, 120) };
}

/** The ride lengths offered as one tap; "day" runs to the desk's closing time on the pickup day. */
export const LENGTHS = [
  ["2", "2 hours"],
  ["4", "4 hours"],
  ["8", "8 hours"],
  ["day", "Full day"],
] as const;

export function endFor(start: string, length: string, closes: string) {
  return length === "day" ? `${start.split("T")[0]}T${closes.slice(0, 5)}` : shift(start, Number(length) * 60);
}

/** Which length button, if any, matches the times the rider typed. */
export function lengthOf(start: string, end: string, closes: string) {
  return LENGTHS.find(([key]) => endFor(start, key, closes) === end)?.[0] ?? null;
}

/** True when a wall-clock string falls outside a desk's opening hours. */
export function outsideHours(local: string, opens: string, closes: string) {
  const m = minutesOf(local.split("T")[1]);
  return m < minutesOf(opens) || m > minutesOf(closes);
}

/** A desk is open now if the Ranchi clock sits between its hours. */
export function openNow(opens: string, closes: string, now = new Date()) {
  return !outsideHours(toLocalInput(now), opens, closes);
}

/** Desks split into nearby and further away once distances are known; one plain list before that. */
export function groupDesks<T extends { name: string; address: string; distance_m?: number | null }>(
  desks: T[],
  search: string,
): [string | null, T[]][] {
  const needle = search.trim().toLowerCase();
  const shown = desks.filter((d) => !needle || `${d.name} ${d.address}`.toLowerCase().includes(needle));
  if (!shown.some((d) => d.distance_m != null)) return shown.length ? [[null, shown]] : [];
  const near = shown.filter((d) => (d.distance_m ?? Infinity) <= 2000);
  const far = shown.filter((d) => (d.distance_m ?? Infinity) > 2000);
  return [
    ["Within 2 km", near],
    ["Further away", far],
  ].filter(([, list]) => list.length) as [string, T[]][];
}

/** An .ics calendar file for the pickup, made in the browser. Times are written in UTC, so any calendar app shows
 * them in its own zone. */
export function calendarFile(b: {
  code: string;
  start_at: string;
  end_at: string;
  bike_type_name: string;
  station_name: string;
  address?: string;
  url: string;
}) {
  const stamp = (iso: string) =>
    new Date(iso)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const text = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Saal Bikes//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${b.code}@saalbikes`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(b.start_at)}`,
    `DTEND:${stamp(b.end_at)}`,
    `SUMMARY:${text(`${b.bike_type_name} from the ${b.station_name} desk`)}`,
    `LOCATION:${text(b.address ? `${b.station_name}, ${b.address}` : b.station_name)}`,
    `DESCRIPTION:${text(`Booking ${b.code}. Show this code and your driving licence at the desk.\n${b.url}`)}`,
    `URL:${b.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** Google Maps directions to a point; the rider's phone opens its maps app from it. */
export const directions = (lat: number, lng: number) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

/** Hands the browser a file to save. */
export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
