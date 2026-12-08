import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { Marker } from "react-leaflet";
import { api, ApiError, getToken, money, when, type S } from "../api";
import { useAuth } from "../auth";
import { BaseMap, flip, Follow, lineKm, openLive, PathLine, ridePin, StationDot } from "../map";
import { ErrorText, Icon, Notice, Plate, Skeleton } from "../ui";

type Fix = { lat: number; lng: number; recorded_at: string; accuracy_m: number; speed_mps: number | null };
const SEND_EVERY_MS = 10000;

/** Watches the phone's position and posts it in batches; a failed batch stays in the buffer for the next try. */
function useTracking(bookingId: number, on: boolean) {
  const buffer = useRef<Fix[]>([]);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!on || !navigator.geolocation) return;
    const watch = navigator.geolocation.watchPosition(
      (p) =>
        buffer.current.push({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          recorded_at: new Date(p.timestamp).toISOString(),
          accuracy_m: p.coords.accuracy,
          speed_mps: p.coords.speed,
        }),
      (e) => setError(e.message),
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    const timer = setInterval(async () => {
      if (!buffer.current.length) return;
      const batch = buffer.current.splice(0);
      const r = await fetch(`/track/${bookingId}/points`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ points: batch }),
      }).catch(() => null);
      if (r?.ok) {
        const { accepted } = await r.json();
        setSent((n) => n + accepted);
      } else if (r && r.status < 500) setError((await r.json().catch(() => ({}))).detail ?? "Tracking refused.");
      else buffer.current.unshift(...batch);
    }, SEND_EVERY_MS);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, [bookingId, on]);
  return { sent, error };
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Milliseconds as a running clock: 1:05:09. */
const clock = (ms: number) => {
  const s = Math.floor(Math.abs(ms) / 1000);
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};
const EXTEND = [
  [30, "+30 min"],
  [60, "+1 hour"],
  [120, "+2 hours"],
] as const;

export function ActiveRide() {
  const { id } = useParams();
  const bookingId = Number(id);
  const qc = useQueryClient();
  const { user } = useAuth();
  const booking = useQuery({ queryKey: ["booking", id], queryFn: () => api<S["BookingDetailOut"]>(`/bookings/${id}`) });
  const path = useQuery({ queryKey: ["path", id], queryFn: () => api(`/bookings/${id}/path`) });
  const stations = useQuery({ queryKey: ["stations", null], queryFn: () => api<S["StationOut"][]>("/stations") });
  const types = useQuery({ queryKey: ["bike-types"], queryFn: () => api<S["BikeTypeOut"][]>("/bike-types") });
  const [live, setLive] = useState<[number, number][]>([]);
  const [heard, setHeard] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [tracking, setTracking] = useState(false);
  const [extending, setExtending] = useState<number | null>(null);
  const [extended, setExtended] = useState("");
  const [extendError, setExtendError] = useState<unknown>(null);
  const { sent, error } = useTracking(bookingId, tracking);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    let close = () => {};
    openLive(`ride:${bookingId}`, (m) => {
      if (m.type !== "point") return;
      setLive((l) => [...l, [m.lat, m.lng]]);
      setHeard(Date.now());
    }).then((c) => (close = c));
    return () => {
      clearInterval(t);
      close();
    };
  }, [bookingId]);

  const line: [number, number][] = [...(path.data?.coordinates ?? []).map(flip), ...live];
  const lastHeard = Math.max(heard, path.dataUpdatedAt);
  const b = booking.data;
  if (!b) return booking.isLoading ? <Skeleton rows={2} className="h-64" /> : <ErrorText error={booking.error} />;
  const riding = b.picked_up_at ? now - new Date(b.picked_up_at).getTime() : 0;
  const left = new Date(b.end_at).getTime() - now;
  const late = left < 0;
  const here = line.length ? line[line.length - 1] : null;
  const home = stations.data?.find((s) => s.id === b.station_id);
  const type = types.data?.find((t) => t.id === b.bike_type_id);
  const on = b.status === "picked_up";
  const ago = lastHeard ? Math.max(0, Math.round((now - lastHeard) / 1000)) : null;

  const extend = async (minutes: number) => {
    setExtending(minutes);
    setExtendError(null);
    try {
      const end = new Date(new Date(b.end_at).getTime() + minutes * 60000).toISOString();
      const r = await api<S["ExtendOut"]>(`/bookings/${b.id}/extend`, { method: "POST", json: { end } });
      setExtended(
        `Return time moved to ${when(r.booking.end_at, false)}.${r.extra_paise ? ` ${money(r.extra_paise)} is added to your dues.` : ""}`,
      );
      qc.invalidateQueries({ queryKey: ["booking", id] });
      qc.invalidateQueries({ queryKey: ["dues"] });
    } catch (e) {
      setExtendError(e);
    } finally {
      setExtending(null);
    }
  };

  return (
    <section>
      <Link
        to={`/bookings/${b.id}`}
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 no-underline hover:text-ink"
      >
        <Icon name="arrow-left" size={16} />
        Booking {b.code}
      </Link>
      <h1 className="mb-6">{on ? `On the road with the ${b.bike_type_name}` : `Ride ${b.code}`}</h1>
      {!on && (
        <p className="note mb-5 text-sm">
          <Icon name="info" size={17} />
          <span>This ride is {b.status.replaceAll("_", " ")}. The map shows the route it took.</span>
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <BaseMap
          center={home ? [home.lat, home.lng] : undefined}
          zoom={14}
          height="h-[42vh] lg:h-[68vh]"
          overlay={
            <div className="pointer-events-none absolute top-3 left-3 z-[400] flex items-center gap-2 rounded-md bg-page/95 px-2.5 py-1.5 text-[13px] font-semibold">
              <span className={`h-2 w-2 rounded-full ${tracking ? "bg-ok" : "bg-line-2"}`} />
              {tracking ? "Live" : "Your route"}
              {ago != null && (
                <span className="font-medium text-ink-3">· updated {ago < 5 ? "just now" : `${ago} s ago`}</span>
              )}
            </div>
          }
        >
          {stations.data?.map((s) => (
            <StationDot key={s.id} s={s} active={s.id === b.station_id} />
          ))}
          <PathLine coords={line} />
          {here && <Marker position={here} icon={ridePin(type?.category, { late, selected: true })} />}
          <Follow at={here} />
        </BaseMap>

        <aside className="panel min-w-0 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <small className="text-ink-3">Return to</small>
              <div className="text-[19px] font-bold">{b.station_name} desk</div>
              <div className="text-sm text-ink-2">by {when(b.end_at)}</div>
            </div>
            {b.registration_no && <Plate no={b.registration_no} ev={type?.category === "electric"} />}
          </div>

          {on && (
            <div
              className={`mt-5 rounded-[12px] px-4 py-3.5 ${late ? "bg-ember-soft text-ember" : "bg-sunk"}`}
              role="timer"
              aria-live="off"
            >
              <small className={late ? "font-semibold" : "text-ink-3"}>{late ? "Overdue by" : "Time left"}</small>
              <div className="font-mono text-[34px] leading-tight font-bold tabular-nums">{clock(left)}</div>
              {late && (
                <p className="mt-1 text-sm">A late fee is charged for each started hour after the grace period.</p>
              )}
            </div>
          )}

          <dl className="cells mt-5 grid-cols-3">
            <div className="cell">
              <small>Riding</small>
              <b className="num">{b.picked_up_at ? clock(riding).replace(/:\d\d$/, "") : "–"}</b>
            </div>
            <div className="cell">
              <small>Distance</small>
              <b className="num">{line.length > 1 ? `${lineKm(line).toFixed(1)} km` : "–"}</b>
            </div>
            <div className="cell">
              <small>Booked</small>
              <b className="num">{money(b.quoted_paise)}</b>
            </div>
          </dl>

          {on && (
            <div className="mt-6 border-t-2 border-dashed border-line-2 pt-5">
              <h2 className="text-[17px]">Need more time?</h2>
              <p className="mt-1 mb-3 text-sm text-ink-2">
                Extend before the return time. The extra hours go to your dues at the same rates.
              </p>
              <div className="flex flex-wrap gap-2">
                {EXTEND.map(([minutes, label]) => (
                  <button
                    key={minutes}
                    className="btn btn-sm"
                    disabled={extending != null}
                    onClick={() => extend(minutes)}
                  >
                    {extending === minutes ? "Extending…" : label}
                  </button>
                ))}
              </div>
              {extended && (
                <div className="mt-3">
                  <Notice>{extended}</Notice>
                </div>
              )}
              {extendError != null && (
                <ErrorText>
                  {extendError instanceof ApiError ? extendError.message : "The ride wasn't extended. Try again."}
                </ErrorText>
              )}
            </div>
          )}

          <div className="mt-6 border-t-2 border-dashed border-line-2 pt-5">
            {user?.tracking_consent ? (
              <div className="flex items-center justify-between gap-4">
                <span id="share-label" className="min-w-0">
                  <b className="block font-semibold">Share my location</b>
                  <span className="text-sm text-ink-2">
                    {tracking ? `On · ${sent} points sent` : "Only while this page is open."}
                  </span>
                </span>
                <button
                  role="switch"
                  aria-checked={tracking}
                  aria-labelledby="share-label"
                  className="switch shrink-0"
                  onClick={() => setTracking(!tracking)}
                  disabled={!on}
                />
              </div>
            ) : (
              <p className="text-sm text-ink-2">
                Turn on location sharing in your{" "}
                <Link to="/me" className="link">
                  account
                </Link>{" "}
                to see your route here.
              </p>
            )}
            {error && <ErrorText>{error}</ErrorText>}
          </div>
        </aside>
      </div>
    </section>
  );
}
