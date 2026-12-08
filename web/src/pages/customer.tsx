import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  api,
  ApiError,
  day,
  fromLocalInput,
  getToken,
  hour,
  money,
  newKey,
  toLocalInput,
  when,
  type Booking,
  type S,
} from "../api";
import {
  between,
  defaultWindow,
  directions,
  endFor,
  groupDesks,
  LENGTHS,
  lengthOf,
  openNow,
  outsideHours,
  shift,
} from "../booking";
import { BaseMap, FitLine, flip, FlyTo, lineKm, MapNote, PathLine, StationDot, YouDot } from "../map";
import { addToCalendar, Pass, savePass } from "../pass";
import { Empty, ErrorText, Icon, lateFor, Notice, Page, Seg, Skeleton, Status, Steps, vehicleIcon } from "../ui";

type Station = S["StationOut"];
type BikeType = S["BikeTypeOut"];
type Detail = S["BookingDetailOut"];

const CATEGORY: Record<string, string> = {
  scooter: "Scooter",
  electric: "Electric scooter",
  motorcycle: "Motorcycle",
  cruiser: "Cruiser",
};
const spec = (t: BikeType | undefined, key: string) => (t?.specs?.[key] as string | undefined) ?? undefined;

// ---- shared data

/** The rider's position, kept for the tab so every step can show distances once they have asked for them. */
function useNear(): [string | null, (v: string | null) => void] {
  const [near, setNear] = useState(() => sessionStorage.getItem("near"));
  return [
    near,
    (v) => {
      if (v) sessionStorage.setItem("near", v);
      else sessionStorage.removeItem("near");
      setNear(v);
    },
  ];
}

const useStations = (near?: string | null) =>
  useQuery({
    queryKey: ["stations", near ?? null],
    queryFn: () => api<Station[]>(`/stations${near ? `?near=${near}` : ""}`),
  });

const useTypes = () => useQuery({ queryKey: ["bike-types"], queryFn: () => api<BikeType[]>("/bike-types") });

const km = (m?: number | null) => (m == null ? "" : `${(m / 1000).toFixed(1)} km`);
const tillText = (s: Station) => (openNow(s.opens_at, s.closes_at) ? hour(s.closes_at) : `opens ${hour(s.opens_at)}`);

// ---- step 1: the desk

const DESK_COLS = "grid-cols-[1fr_auto] sm:grid-cols-[1fr_76px_72px_86px]";
const DESK_COLS_NO_KM = "grid-cols-[1fr_auto] sm:grid-cols-[1fr_72px_86px]"; // until the rider shares a location
// further than this from every desk, a fix is no use for sorting: often a computer's guess from its internet connection
const FAR_KM = 50;

export function FindBike() {
  const [near, setNear] = useNear();
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState("");
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<number | null>(() => Number(sessionStorage.getItem("desk")) || null);
  const stations = useStations(near);
  const list = stations.data ?? [];
  const desk = list.find((s) => s.id === chosen) ?? null;
  const groups = groupDesks(list, search);
  const hasKm = list.some((s) => s.distance_m != null);
  const cols = hasKm ? DESK_COLS : DESK_COLS_NO_KM;
  const you = near ? (near.split(",").map(Number) as [number, number]) : null;

  const choose = (id: number) => {
    setChosen(id);
    sessionStorage.setItem("desk", String(id));
  };
  const locate = () => {
    if (!navigator.geolocation)
      return setLocError("This browser can't share your location. Search for your area instead.");
    setLocating(true);
    setLocError("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        const { latitude: lat, longitude: lng } = p.coords;
        const nearest = Math.min(
          ...list.map((s) =>
            lineKm([
              [lat, lng],
              [s.lat, s.lng],
            ]),
          ),
        );
        if (nearest > FAR_KM) {
          setNear(null);
          return setLocError(
            `Your location shows about ${Math.round(nearest)} km from our nearest desk, and all our desks are in Ranchi. ` +
              "If you are in Ranchi, your browser probably guessed from your internet connection. Search for your area instead.",
          );
        }
        setNear(`${lat.toFixed(5)},${lng.toFixed(5)}`);
      },
      () => {
        setLocating(false);
        setLocError("Location is turned off for this site. Search for your area instead.");
      },
      { enableHighAccuracy: true, timeout: 10000 }, // a phone uses its GPS rather than the network's guess
    );
  };

  return (
    <div className="flex flex-col lg:fit">
      <Steps at={0} />
      <div className="grid gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[1fr_minmax(420px,520px)] lg:grid-rows-[minmax(0,1fr)] lg:gap-8">
        <section className="flex min-w-0 flex-col lg:min-h-0">
          <h1>Where would you like to pick up?</h1>
          <p className="mt-2 mb-5 max-w-[62ch] text-ink-2">
            You collect and return at the same staffed desk.{near ? " Nearest desks first." : ""}
          </p>
          <BaseMap
            height="h-56 sm:h-72 lg:h-auto lg:min-h-0 lg:flex-1"
            overlay={
              <MapNote>
                <span className="flex items-center gap-1.5">
                  <i className="h-2.5 w-2.5 rounded-full bg-ink" /> Saal desk
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="h-2.5 w-2.5 rounded-full bg-sel ring-2 ring-ink" /> Chosen
                </span>
                {you && (
                  <span className="flex items-center gap-1.5">
                    <i className="h-2.5 w-2.5 rounded-full bg-[#2563eb] ring-2 ring-white" /> You
                  </span>
                )}
              </MapNote>
            }
          >
            {list.map((s) => (
              <StationDot key={s.id} s={s} active={s.id === chosen} onClick={() => choose(s.id)} />
            ))}
            {you && <YouDot at={you} />}
            <FlyTo at={desk ? [desk.lat, desk.lng] : null} zoom={14} />
          </BaseMap>
        </section>

        {/* The list: search and column names stay on top, the choice stays at the bottom, the desks scroll between */}
        <div className="panel flex min-w-0 flex-col lg:min-h-0">
          <div className="sticky top-14 z-10 rounded-t-panel border-b border-line bg-surface px-2 pt-3 md:top-16 lg:static">
            <div className="mb-3 flex flex-wrap gap-2.5 px-1">
              <label className="has-icon min-w-0 flex-1 basis-52">
                <Icon name="search" size={18} />
                <span className="sr-only">Search desks</span>
                <input
                  className="input"
                  type="search"
                  placeholder="Search an area or desk"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <button className="btn" onClick={locate} disabled={locating}>
                <Icon name="locate" size={17} />
                {locating ? "Finding you…" : near ? "Update my location" : "Find desks near me"}
              </button>
            </div>
            {locError && (
              <div className="px-1">
                <ErrorText>{locError}</ErrorText>
              </div>
            )}
            {groups.length > 0 && (
              <div className="rows [scrollbar-gutter:stable] lg:overflow-y-hidden" aria-hidden="true">
                <div className={`rows-head ${cols}`}>
                  <span>Desk</span>
                  {hasKm && <span className="hidden text-right sm:block">Distance</span>}
                  <span className="text-right">Free now</span>
                  <span className="hidden text-right sm:block">Open till</span>
                </div>
              </div>
            )}
          </div>

          <div className="px-2 pb-2 [scrollbar-gutter:stable] lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
            {stations.isLoading && <Skeleton rows={7} className="mt-2 h-11" />}
            {stations.error && (
              <div className="p-3">
                <ErrorText error={stations.error} />
                <button className="btn btn-sm" onClick={() => stations.refetch()}>
                  Try again
                </button>
              </div>
            )}
            {!stations.isLoading && !stations.error && groups.length === 0 && (
              <div className="p-3">
                <Empty icon="search" title={`No desk matches “${search}”`}>
                  Try the name of an area, like Lalpur or Doranda.
                </Empty>
              </div>
            )}
            {groups.length > 0 && (
              <div className="rows" role="group" aria-label="Pickup desks">
                {groups.map(([group, desks]) => (
                  <Fragment key={group ?? "all"}>
                    {group && (
                      <div className="rows-grp lg:sticky lg:top-0 lg:z-[1]">
                        {group}
                        <span>
                          {desks.length} {desks.length === 1 ? "desk" : "desks"}
                        </span>
                      </div>
                    )}
                    {desks.map((s) => {
                      const free = s.free_bikes ?? 0;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          aria-pressed={s.id === chosen}
                          onClick={() => choose(s.id)}
                          className={cols}
                        >
                          <span className="min-w-0">
                            <b className={s.id === chosen ? "font-bold" : "font-semibold"}>{s.name}</b>
                            <span className="block text-[13px] text-ink-2 sm:hidden">
                              {[km(s.distance_m), `open till ${tillText(s)}`].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          {hasKm && (
                            <span className="num hidden text-right text-ink-2 sm:block">{km(s.distance_m) || "–"}</span>
                          )}
                          <span className="num text-right font-semibold">
                            {free === 0 ? (
                              <span className="font-medium text-ink-3">None</span>
                            ) : free <= 2 ? (
                              <span className="text-ember">{free} left</span>
                            ) : (
                              free
                            )}
                          </span>
                          <span className="hidden text-right text-ink-2 sm:block">{tillText(s)}</span>
                        </button>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            )}
          </div>

          <div className="sticky z-10 flex min-h-[76px] flex-wrap items-center gap-3 rounded-b-panel border-t-2 border-dashed border-line-2 bg-surface px-4 py-3.5 [bottom:calc(var(--frame-bottom)-1.5rem)] shadow-[0_16px_0_var(--color-surface)] md:bottom-0 md:shadow-none lg:static">
            {desk ? (
              <>
                <p className="min-w-0 flex-1">
                  <b>{desk.name}</b>
                  <span className="block text-sm text-ink-2 sm:inline sm:text-base">
                    <span className="hidden sm:inline"> · </span>
                    {desk.free_bikes ? `${desk.free_bikes} free now` : "none free right now"}
                    <span className="hidden sm:inline"> · open till {hour(desk.closes_at)}</span>
                  </span>
                </p>
                <Link to={`/book/${desk.id}`} className="btn btn-pri">
                  Choose {desk.name}
                  <Icon name="arrow-right" size={17} />
                </Link>
              </>
            ) : (
              <>
                <p className="min-w-0 flex-1 text-ink-3">Pick a desk from the list or the map.</p>
                <button className="btn btn-pri" disabled>
                  Choose a desk
                  <Icon name="arrow-right" size={17} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- step 2: the vehicle

/** What the desk has of one vehicle type right now, in words. */
function stockText(s: S["StationTypeOut"] | undefined) {
  if (!s) return "Not at this desk";
  if (s.free_now) return `${s.free_now} free`;
  return s.back_at ? `Back ${when(s.back_at, false)}` : "All out";
}

/**
 * The vehicle choice as a dropdown list (the owner asked for a dropdown, never a grid of cards). Keyboard: arrows move,
 * Enter picks, Escape closes. Types the desk does not keep are shown but cannot be picked; types that are all out
 * can, since the rider may want a later time.
 */
function VehiclePicker({
  types,
  stock,
  value,
  onChange,
}: {
  types: BikeType[];
  stock: S["StationTypeOut"][];
  value: number | null;
  onChange: (id: number) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(value == null);
  const [active, setActive] = useState(() =>
    Math.max(
      0,
      types.findIndex((t) => t.id === value),
    ),
  );
  const [byUser, setByUser] = useState(false); // highlight and focus only once the rider uses the list
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const kept = (t: BikeType) => stock.some((s) => s.bike_type_id === t.id);
  const chosen = types.find((t) => t.id === value);

  useEffect(() => {
    if (open && byUser) list.current?.focus();
  }, [open, byUser]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => box.current?.contains(e.target as Node) || setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const show = () => {
    setByUser(true);
    setOpen(true);
  };
  const pick = (t: BikeType) => {
    if (!kept(t)) return;
    onChange(t.id);
    setOpen(false);
    button.current?.focus();
  };
  const move = (step: number) => {
    for (let i = 1; i <= types.length; i++) {
      const next = (active + step * i + types.length) % types.length;
      if (kept(types[next])) return setActive(next);
    }
  };
  const keys = (e: KeyboardEvent) => {
    const act = {
      ArrowDown: () => move(1),
      ArrowUp: () => move(-1),
      Home: () => setActive(types.findIndex(kept)),
      End: () => setActive(types.length - 1 - [...types].reverse().findIndex(kept)),
      Enter: () => pick(types[active]),
      " ": () => pick(types[active]),
      Escape: () => {
        setOpen(false);
        button.current?.focus();
      },
      Tab: () => setOpen(false),
    }[e.key];
    if (!act) return;
    if (e.key !== "Tab") e.preventDefault();
    act();
  };

  return (
    <div className="relative" ref={box}>
      <span className="lbl" id={`${id}-label`}>
        Vehicle
      </span>
      <button
        ref={button}
        type="button"
        className="input flex items-center gap-2.5 text-left"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-button`}
        id={`${id}-button`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          }
        }}
      >
        <Icon name={vehicleIcon(chosen?.category)} size={19} />
        <span className={`flex-1 ${chosen ? "font-semibold" : "text-ink-3"}`}>
          {chosen?.name ?? "Choose a vehicle"}
        </span>
        <Icon name="chevron-down" size={18} />
      </button>
      {open && (
        <ul
          ref={list}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={`${id}-label`}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={keys}
          className="pop inset-x-0 top-[78px] max-h-[min(470px,60vh)] overflow-y-auto outline-none"
        >
          {types.map((t, i) => {
            const s = stock.find((x) => x.bike_type_id === t.id);
            return (
              <li
                key={t.id}
                id={`${id}-${i}`}
                role="option"
                aria-selected={t.id === value}
                aria-disabled={!s}
                data-active={i === active && byUser}
                className="opt"
                onClick={() => pick(t)}
                onMouseMove={() => s && setActive(i)}
              >
                <span className="vic">
                  <Icon name={vehicleIcon(t.category)} size={22} />
                </span>
                <span className="min-w-0">
                  <b className="font-[650]">{t.name}</b>
                  <span className="block text-[13px] text-ink-2">
                    {CATEGORY[t.category] ?? t.category} · {money(t.hourly_paise)}/h · {money(t.daily_cap_paise)}/day
                  </span>
                </span>
                <span className={`text-right text-[13px] font-semibold ${!s?.free_now ? "text-ink-3" : ""}`}>
                  {stockText(s)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function UnknownDesk() {
  return (
    <Empty
      icon="pin"
      title="That desk isn't taking bookings"
      action={
        <Link to="/" className="btn">
          Choose a desk
        </Link>
      }
    >
      It may have closed or moved. Pick another desk from the list.
    </Empty>
  );
}

export function ChooseVehicle() {
  const navigate = useNavigate();
  const sid = Number(useParams().stationId);
  const [near] = useNear();
  const stations = useStations(near);
  const types = useTypes();
  const stock = useQuery({
    queryKey: ["desk-types", sid],
    queryFn: () => api<S["StationTypeOut"][]>(`/stations/${sid}/bike-types`),
    refetchInterval: 60000,
  });
  const [typeId, setTypeId] = useState<number | null>(() => Number(sessionStorage.getItem("type")) || null);
  const desk = stations.data?.find((s) => s.id === sid);
  const chosen = types.data?.find((t) => t.id === typeId);
  const kept = !!chosen && !!stock.data?.some((s) => s.bike_type_id === chosen.id);

  if (stations.data && !desk) return <UnknownDesk />;
  const choose = (id: number) => {
    setTypeId(id);
    sessionStorage.setItem("type", String(id));
  };
  return (
    <div className="flex flex-col lg:fit">
      <Steps at={1} aside={desk && `${desk.name} desk · open till ${hour(desk.closes_at)}`} />
      <div className="grid items-start gap-8 lg:min-h-0 lg:flex-1 lg:grid-cols-[1fr_minmax(420px,520px)] lg:grid-rows-[minmax(0,1fr)]">
        <section className="flex min-w-0 flex-col lg:h-full lg:min-h-0">
          <h1>Which vehicle at {desk?.name ?? "this desk"}?</h1>
          <p className="mt-2 mb-5 max-w-[62ch] text-ink-2">
            You pay for each started hour, and never more than the vehicle's day cap for 24 hours.
          </p>
          <BaseMap
            height="hidden lg:block lg:min-h-0 lg:flex-1"
            center={desk ? [desk.lat, desk.lng] : undefined}
            zoom={15}
          >
            {desk && <StationDot s={desk} active />}
          </BaseMap>
        </section>
        <div className="panel min-w-0 p-5 sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <small className="text-ink-3">Pickup desk</small>
              <div className="text-[17px] font-bold">
                {desk?.name ?? "…"}
                {desk?.distance_m != null && <span className="font-medium text-ink-2"> · {km(desk.distance_m)}</span>}
              </div>
            </div>
            <Link to="/" className="btn btn-quiet btn-sm">
              Change
            </Link>
          </div>
          {types.isLoading || stock.isLoading ? (
            <Skeleton rows={1} className="h-11" />
          ) : types.data && stock.data ? (
            <VehiclePicker types={types.data} stock={stock.data} value={kept ? typeId : null} onChange={choose} />
          ) : (
            <ErrorText error={types.error || stock.error} />
          )}
          {kept && chosen && (
            <div className="mt-6 space-y-4">
              <dl className="cells grid-cols-2">
                <div className="cell">
                  <small>Per hour</small>
                  <b className="num">{money(chosen.hourly_paise)}</b>
                </div>
                <div className="cell">
                  <small>Most for 24 hours</small>
                  <b className="num">{money(chosen.daily_cap_paise)}</b>
                </div>
                {spec(chosen, "licence") && (
                  <div className="cell col-span-2">
                    <small>Licence you need</small>
                    <b className="first-letter:uppercase">{spec(chosen, "licence")}</b>
                  </div>
                )}
                {spec(chosen, "helmets") && (
                  <div className="cell col-span-2">
                    <small>Helmets</small>
                    <b className="first-letter:uppercase">{spec(chosen, "helmets")}</b>
                  </div>
                )}
              </dl>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button className="btn btn-pri flex-1" onClick={() => navigate(`/book/${sid}/${chosen.id}`)}>
                  Continue with {chosen.name}
                </button>
                <Link to={`/bikes/${chosen.slug}`} className="btn btn-quiet">
                  About this vehicle
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---- step 3: the time and the price

/** The price as receipt rows: hours at the plain rate, then what the rates or the day cap changed, then the total. */
function PriceRows({ quote, type }: { quote: S["QuoteOut"]; type?: BikeType }) {
  const base = quote.lines.reduce((n, l) => n + (l.base_paise ?? l.amount_paise), 0);
  const diff = quote.total_paise - base;
  const rates = quote.rates ?? [];
  return (
    <div className="rc">
      <div className="rl">
        <span>
          {quote.hours} h × {money(quote.hourly_paise)}
        </span>
        <span>{money(base)}</span>
      </div>
      {diff > 0 && (
        <div className="rl">
          <span>{rates.map((r) => `${r.name} rate +${r.pct}%`).join(", ") || "Time-of-day rates"}</span>
          <span>{money(diff)}</span>
        </div>
      )}
      {diff < 0 && (
        <div className="rl">
          <span>Day cap</span>
          <span>−{money(-diff)}</span>
        </div>
      )}
      {spec(type, "helmets") && (
        <div className="rl text-ink-2">
          <span>Helmets</span>
          <span className="first-letter:uppercase">{spec(type, "helmets")}</span>
        </div>
      )}
      <div className="rl text-sm text-ink-3">
        <span>Most you pay for 24 hours</span>
        <span>{money(quote.daily_cap_paise)}</span>
      </div>
      <div className="rl rl-tot">
        <span>Total</span>
        <span>{money(quote.total_paise)}</span>
      </div>
    </div>
  );
}

function DateTime({
  label,
  value,
  onChange,
  min,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  min?: string;
}) {
  const [d, t] = value.split("T");
  return (
    <fieldset className="contents">
      <legend className="sr-only">{label}</legend>
      <label className="block">
        <span className="lbl">{label} date</span>
        <span className="has-icon">
          <Icon name="calendar" size={18} />
          <input
            className="input"
            type="date"
            value={d}
            min={min}
            required
            onChange={(e) => e.target.value && onChange(`${e.target.value}T${t}`)}
          />
        </span>
      </label>
      <label className="block">
        <span className="lbl">{label} time</span>
        <span className="has-icon">
          <Icon name="clock" size={18} />
          <input
            className="input num"
            type="time"
            step={900}
            value={t}
            required
            onChange={(e) => e.target.value && onChange(`${d}T${e.target.value}`)}
          />
        </span>
      </label>
    </fieldset>
  );
}

export function ChooseTime() {
  const navigate = useNavigate();
  const params = useParams();
  const sid = Number(params.stationId);
  const tid = Number(params.typeId);
  const [near] = useNear();
  const stations = useStations(near);
  const types = useTypes();
  const desk = stations.data?.find((s) => s.id === sid);
  const type = types.data?.find((t) => t.id === tid);
  const [picked, setWin] = useState<{ start: string; end: string } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // Until the rider picks, the next sensible slot; it only moves on at the half hour.
  const win = picked ?? (desk ? defaultWindow(desk.opens_at, desk.closes_at) : null);

  const hoursBad =
    !!desk &&
    !!win &&
    (outsideHours(win.start, desk.opens_at, desk.closes_at) || outsideHours(win.end, desk.opens_at, desk.closes_at));
  const orderBad = !!win && between(win.start, win.end) <= 0;
  const quote = useQuery({
    queryKey: ["availability", sid, tid, win?.start, win?.end],
    enabled: !!win && !hoursBad && !orderBad,
    retry: false,
    queryFn: () =>
      api<S["AvailabilityOut"]>(
        `/availability?station_id=${sid}&bike_type_id=${tid}&start=${encodeURIComponent(fromLocalInput(win!.start))}&end=${encodeURIComponent(fromLocalInput(win!.end))}`,
      ),
  });

  if (stations.data && !desk) return <UnknownDesk />;
  if (types.data && !type) return <Navigate404 to={`/book/${sid}`} />;

  const length = win && desk ? lengthOf(win.start, win.end, desk.closes_at) : null;
  const setStart = (start: string) => win && setWin({ start, end: shift(start, between(win.start, win.end)) });
  const book = async () => {
    if (!win) return;
    setBusy(true);
    setError(null);
    try {
      const booking = await api<Booking>("/bookings", {
        method: "POST",
        headers: { "Idempotency-Key": newKey() },
        json: { station_id: sid, bike_type_id: tid, start: fromLocalInput(win.start), end: fromLocalInput(win.end) },
      });
      navigate(`/bookings/${booking.id}/pay`);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };
  const q = quote.data;
  const owes = error instanceof ApiError && error.problem.code === "dues";

  return (
    <>
      <Steps at={2} aside={desk && type && `${desk.name} · ${type.name}`} />
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_400px] lg:gap-10">
        <section className="min-w-0">
          <h1>When do you need it?</h1>
          <p className="mt-2 mb-7 max-w-[62ch] text-ink-2">
            {desk
              ? `Pick up and return at ${desk.name}, between ${hour(desk.opens_at)} and ${hour(desk.closes_at)}.`
              : " "}
          </p>
          {win && desk ? (
            <>
              <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
                <DateTime
                  label="Pickup"
                  value={win.start}
                  onChange={setStart}
                  min={toLocalInput(new Date()).split("T")[0]}
                />
                <DateTime
                  label="Return"
                  value={win.end}
                  onChange={(end) => setWin({ ...win, end })}
                  min={win.start.split("T")[0]}
                />
              </div>
              <div className="mt-6">
                <span className="lbl">Or choose a length</span>
                <Seg
                  label="Ride length"
                  value={length ?? ""}
                  options={LENGTHS.map(([key, text]) => [key, text] as [string, string])}
                  onChange={(key) => setWin({ ...win, end: endFor(win.start, key, desk.closes_at) })}
                />
              </div>
              {(hoursBad || orderBad) && (
                <ErrorText>
                  {orderBad
                    ? "The return has to be after the pickup."
                    : `${desk.name} is open ${hour(desk.opens_at)} to ${hour(desk.closes_at)}. Pick up and return inside those hours.`}
                </ErrorText>
              )}
              {q && q.quote.rates?.length > 0 && (
                <p className="note mt-7 text-[15px]">
                  <Icon name="calendar" size={18} />
                  <span>
                    This ride carries the{" "}
                    {q.quote.rates.map((r) => `${r.name.toLowerCase()} rate (+${r.pct}%)`).join(" and ")} on the hours
                    it covers.
                  </span>
                </p>
              )}
            </>
          ) : (
            <Skeleton rows={2} className="h-11" />
          )}
        </section>

        <aside className="panel p-6 sm:p-[26px]">
          <h2>Your price</h2>
          <p className="mt-1 mb-5 text-sm text-ink-3">
            {type?.name ?? "…"} at the {desk?.name ?? "…"} desk
          </p>
          {quote.isFetching && !q && <Skeleton rows={4} className="h-6" />}
          {quote.error && !hoursBad && !orderBad && <ErrorText error={quote.error} />}
          {q && <PriceRows quote={q.quote} type={type} />}
          {q && q.free === 0 && (
            <div className="note note-late mt-5 text-sm">
              <Icon name="alert" size={17} />
              <span>
                No {type?.name} is free at {desk?.name} for these times. Try another time, or{" "}
                <Link to={`/book/${sid}`} className="link text-inherit">
                  choose another vehicle
                </Link>
                .
              </span>
            </div>
          )}
          {error != null && (
            <ErrorText>
              {error instanceof ApiError ? error.message : "The booking didn't go through. Try again."}{" "}
              {owes && (
                <Link to="/me/dues" className="link text-inherit">
                  See your dues
                </Link>
              )}
            </ErrorText>
          )}
          <button className="btn btn-pri btn-lg mt-6 w-full" disabled={!q?.free || busy} onClick={book}>
            {busy
              ? "Holding the vehicle…"
              : q?.free
                ? `Continue to pay ${money(q.quote.total_paise)}`
                : "Continue to pay"}
          </button>
          <p className="hint text-center">
            We hold the vehicle for 15 minutes while you pay. The refund if you cancel depends on how early you do it:{" "}
            <Link to="/help/cancellations-refunds" className="link font-medium text-inherit">
              cancellation rules
            </Link>
            .
          </p>
        </aside>
      </div>
    </>
  );
}

function Navigate404({ to }: { to: string }) {
  return (
    <Empty
      icon="motorbike"
      title="That vehicle isn't offered"
      action={
        <Link to={to} className="btn">
          Choose a vehicle
        </Link>
      }
    >
      Pick one of the vehicles this desk keeps.
    </Empty>
  );
}

// ---- vehicle page

export function BikeTypePage() {
  const { slug } = useParams();
  const t = useQuery({ queryKey: ["bike-type", slug], queryFn: () => api<BikeType>(`/bike-types/${slug}`) });
  if (!t.data) return t.isLoading ? <Skeleton rows={2} className="h-40" /> : <ErrorText error={t.error} />;
  const v = t.data;
  return (
    <Page title={v.name} sub={`${CATEGORY[v.category] ?? v.category}. ${v.description}`}>
      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="grid min-h-64 place-items-center rounded-panel border border-line bg-sunk text-ink">
          <Icon name={vehicleIcon(v.category)} size={120} />
        </div>
        <div className="panel p-6">
          <p className="text-[34px] font-extrabold tracking-tight">
            {money(v.hourly_paise)}
            <span className="text-base font-medium text-ink-2"> an hour, at most {money(v.daily_cap_paise)} a day</span>
          </p>
          <table className="board mt-5">
            <tbody>
              {Object.entries(v.specs).map(([k, val]) => (
                <tr key={k}>
                  <td className="w-40 pl-0 text-ink-3 first-letter:uppercase">{k.replaceAll("_", " ")}</td>
                  <td className="pr-0 first-letter:uppercase">{String(val)}</td>
                </tr>
              ))}
              <tr>
                <td className="pl-0 text-ink-3">Late fee</td>
                <td className="pr-0">{money(v.late_fee_per_hour_paise)} for each started hour late</td>
              </tr>
            </tbody>
          </table>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/" className="btn btn-pri">
              Book this vehicle
            </Link>
            {v.manual_slug && (
              <Link to={`/help/${v.manual_slug}`} className="btn">
                Read the guide
              </Link>
            )}
          </div>
        </div>
      </div>
    </Page>
  );
}

// ---- my bookings

const UPCOMING = ["pending_payment", "confirmed", "picked_up"];
const BOOKING_COLS = "grid-cols-[1fr_auto] md:grid-cols-[120px_1.4fr_1.2fr_100px_130px]";

/** Money owed per booking, from the rider's open dues. */
function useDuesByBooking() {
  const dues = useQuery({ queryKey: ["dues"], queryFn: () => api<S["PaymentOut"][]>("/me/dues") });
  const owed = new Map<number, number>();
  for (const d of dues.data ?? [])
    if (d.booking_id) owed.set(d.booking_id, (owed.get(d.booking_id) ?? 0) + d.amount_paise);
  return owed;
}

export function MyBookings() {
  const q = useInfiniteQuery({
    queryKey: ["bookings"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<S["BookingPage"]>(`/bookings?limit=15${pageParam ? `&cursor=${pageParam}` : ""}`),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const owed = useDuesByBooking();
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const groups: [string, Booking[]][] = [
    ["Upcoming", items.filter((b) => UPCOMING.includes(b.status))],
    ["Past and cancelled", items.filter((b) => !UPCOMING.includes(b.status))],
  ].filter(([, list]) => list.length) as [string, Booking[]][];
  return (
    <Page
      title="My bookings"
      sub="Open a booking to see its pass, extend it or cancel it."
      actions={
        <Link to="/" className="btn btn-pri">
          Book a ride
        </Link>
      }
    >
      <ErrorText error={q.error} />
      {q.isLoading && <Skeleton rows={5} className="h-14" />}
      {items.length === 0 && !q.isLoading && !q.error && (
        <Empty
          icon="calendar"
          title="No bookings yet"
          action={
            <Link to="/" className="btn btn-pri">
              Book your first ride
            </Link>
          }
        >
          Pick a desk near you, choose a scooter or motorbike and a time. It takes about a minute.
        </Empty>
      )}
      {groups.length > 0 && (
        <div className="panel px-2 pt-2 pb-1">
          <div className="rows">
            <div className={`rows-head hidden md:grid ${BOOKING_COLS}`} aria-hidden="true">
              <span>Code</span>
              <span>Vehicle and desk</span>
              <span>When</span>
              <span className="text-right">Amount</span>
              <span className="text-right">Status</span>
            </div>
            {groups.map(([group, list]) => (
              <Fragment key={group}>
                <div className="rows-grp">
                  {group}
                  <span>
                    {list.length} {list.length === 1 ? "booking" : "bookings"}
                  </span>
                </div>
                {list.map((b) => (
                  <Link key={b.id} to={`/bookings/${b.id}`} className={BOOKING_COLS}>
                    <span className="t hidden md:block">{b.code}</span>
                    <span className="min-w-0">
                      <b className="font-semibold">{b.bike_type_name}</b>
                      <span className="block truncate text-[13px] text-ink-2">
                        {b.station_name}
                        {b.registration_no && ` · ${b.registration_no}`}
                      </span>
                      <span className="block text-[13px] text-ink-2 md:hidden">
                        {day(b.start_at)} · {when(b.start_at, false)}–{when(b.end_at, false)}
                      </span>
                    </span>
                    <span className="num hidden text-ink-2 md:block">
                      {day(b.start_at)} · {when(b.start_at, false)}–{when(b.end_at, false)}
                    </span>
                    <span className="num hidden text-right font-semibold md:block">
                      {money(b.quoted_paise)}
                      {owed.has(b.id) && (
                        <span className="block text-[13px] font-[650] text-ember">{money(owed.get(b.id))} due</span>
                      )}
                    </span>
                    <span className="flex flex-col items-end gap-0.5 text-right">
                      <Status status={b.status} late={b.overdue} />
                      {owed.has(b.id) && (
                        <span className="text-[13px] font-[650] text-ember md:hidden">{money(owed.get(b.id))} due</span>
                      )}
                    </span>
                  </Link>
                ))}
              </Fragment>
            ))}
          </div>
        </div>
      )}
      {q.hasNextPage && (
        <button className="btn mt-4" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? "Loading…" : "Show older bookings"}
        </button>
      )}
    </Page>
  );
}

// ---- booking: the ticket right after paying, and the booking page afterwards

/** The booking's story so far, in words, then the steps still to come. */
function Progress({ d }: { d: Detail }) {
  const done: [string, string, string?][] = [];
  for (const h of d.history) {
    const extended = h.from_status === h.to_status;
    const label = extended
      ? "Extended"
      : ((
          {
            pending_payment: "Booked",
            confirmed: "Paid",
            picked_up: `Handed over at the ${d.station_name} desk`,
            returned: d.late_minutes ? `Returned, ${lateFor(d.late_minutes)} late` : "Returned",
            cancelled: "Cancelled",
            expired: "Hold ran out before payment",
            no_show: "Not collected",
          } as Record<string, string>
        )[h.to_status] ?? h.to_status);
    done.push([label, when(h.at), extended ? (h.reason ?? undefined) : undefined]);
  }
  const ahead: [string, string][] =
    d.status === "pending_payment"
      ? [
          ["Pay to confirm", `Held till ${when(d.hold_expires_at, false)}`],
          [`Pick up at the ${d.station_name} desk`, when(d.start_at)],
          ["Return", `by ${when(d.end_at)}`],
        ]
      : d.status === "confirmed"
        ? [
            [`Pick up at the ${d.station_name} desk · bring your licence`, when(d.start_at)],
            ["Return", `by ${when(d.end_at)}`],
          ]
        : d.status === "picked_up"
          ? [[`Return to the ${d.station_name} desk`, `by ${when(d.end_at)}`]]
          : [];
  const bad = ["cancelled", "expired", "no_show"].includes(d.status);
  return (
    <ol className="tl">
      {done.map(([label, at, note], i) => (
        <li key={`d${i}`}>
          <span className={`k ${bad && i === done.length - 1 ? "k-bad" : ""}`}>
            <Icon name={bad && i === done.length - 1 ? "close" : "check"} size={13} />
          </span>
          <span>
            <b className="font-semibold">{label}</b>
            {note && <span className="block text-[13px] text-ink-3">{note}</span>}
          </span>
          <span className="num text-[13px] text-ink-3">{at}</span>
        </li>
      ))}
      {ahead.map(([label, at], i) => (
        <li key={`a${i}`}>
          <span className={`k ${i === 0 ? "k-next" : "k-todo"}`} />
          <span className={i === 0 ? "font-semibold" : "text-ink-2"}>{label}</span>
          <span className="num text-[13px] text-ink-3">{at}</span>
        </li>
      ))}
    </ol>
  );
}

function useBookingContext(d: Detail | undefined) {
  const stations = useStations();
  const types = useTypes();
  return {
    desk: stations.data?.find((s) => s.id === d?.station_id),
    type: types.data?.find((t) => t.id === d?.bike_type_id),
  };
}

function Ticket({ d }: { d: Detail }) {
  const { desk, type } = useBookingContext(d);
  return (
    <>
      <Steps at={5} />
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_400px] lg:pt-4">
        <div className="min-w-0">
          <h1 className="md:text-[38px]">You're booked. See you at {d.station_name}.</h1>
          <p className="mt-2 mb-7 text-ink-2">Show this pass at the desk. We've emailed the code to you too.</p>
          <Pass
            b={d}
            ev={type?.category === "electric"}
            helmets={spec(type, "helmets")}
            licence={spec(type, "licence")}
            land
          />
          <div className="mt-6 flex flex-wrap gap-3">
            <button className="btn btn-pri" onClick={() => addToCalendar(d, desk?.address)}>
              <Icon name="calendar-plus" size={18} />
              Add to calendar
            </button>
            <button className="btn" onClick={() => savePass(d, spec(type, "helmets"))}>
              <Icon name="download" size={18} />
              Save pass
            </button>
            <Link to={`/bookings/${d.id}`} className="btn btn-quiet">
              View booking
            </Link>
          </div>
          <hr className="my-8 border-line" />
          <h2 className="mb-3.5">Pickup at the {d.station_name} desk</h2>
          <ol className="numlist">
            <li>
              <b>1.</b> Show this pass and your driving licence.{desk && ` The desk opens at ${hour(desk.opens_at)}.`}
            </li>
            <li>
              <b>2.</b> Check the vehicle over with the staff member
              {spec(type, "helmets") ? ` and take your helmet (${spec(type, "helmets")}).` : "."}
            </li>
            <li>
              <b>3.</b> Return it to the {d.station_name} desk by {when(d.end_at, false)}. A late fee is charged for
              each started hour after a short grace period.
            </li>
          </ol>
        </div>
        <DeskAside desk={desk} name={d.station_name} />
      </div>
    </>
  );
}

function DeskAside({ desk, name }: { desk?: Station; name: string }) {
  return (
    <aside className="min-w-0 lg:mt-1.5">
      {desk && (
        <BaseMap height="h-60 lg:h-[340px]" center={[desk.lat, desk.lng]} zoom={15}>
          <StationDot s={desk} active />
        </BaseMap>
      )}
      <h2 className="mt-4">{name} desk</h2>
      {desk && (
        <p className="mt-1 mb-4 text-sm text-ink-2">
          {desk.address} · open {hour(desk.opens_at)} to {hour(desk.closes_at)}
        </p>
      )}
      {desk && (
        <a className="btn w-full" href={directions(desk.lat, desk.lng)} target="_blank" rel="noreferrer">
          <Icon name="navigation" size={17} />
          Get directions to {name}
        </a>
      )}
    </aside>
  );
}

export function BookingDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const b = useQuery({ queryKey: ["booking", id], queryFn: () => api<Detail>(`/bookings/${id}`) });
  const d = b.data;
  const { desk, type } = useBookingContext(d);
  const cancellable = !!d && ["pending_payment", "confirmed"].includes(d.status);
  const cancelQuote = useQuery({
    queryKey: ["cancel-quote", id, d?.status],
    enabled: cancellable,
    queryFn: () => api<S["CancelQuoteOut"]>(`/bookings/${id}/cancel-quote`),
  });
  const path = useQuery({
    queryKey: ["path", id],
    enabled: d?.status === "returned" || d?.status === "picked_up",
    queryFn: () => api(`/bookings/${id}/path`),
  });
  const [confirming, setConfirming] = useState(false);
  const [newEnd, setNewEnd] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<unknown>(null);

  if (!d) return b.isLoading ? <Skeleton rows={3} className="h-40" /> : <ErrorText error={b.error} />;
  if (params.get("new") === "1" && d.status === "confirmed") return <Ticket d={d} />;

  const reload = () => {
    qc.invalidateQueries({ queryKey: ["booking", id] });
    qc.invalidateQueries({ queryKey: ["dues"] });
    qc.invalidateQueries({ queryKey: ["bookings"] });
  };
  const cancel = async () => {
    setError(null);
    try {
      const r = await api<S["CancelQuoteOut"]>(`/bookings/${d.id}/cancel`, { method: "POST" });
      setConfirming(false);
      setNote(r.refund_paise ? `Cancelled. ${money(r.refund_paise)} is on its way back to you.` : "Cancelled.");
      reload();
    } catch (e) {
      setError(e);
    }
  };
  const extend = async () => {
    setError(null);
    try {
      const r = await api<S["ExtendOut"]>(`/bookings/${d.id}/extend`, {
        method: "POST",
        json: { end: fromLocalInput(newEnd) },
      });
      setNote(
        `Extended to ${when(r.booking.end_at)}.${r.extra_paise ? ` ${money(r.extra_paise)} is added to your dues.` : ""}`,
      );
      setNewEnd("");
      reload();
    } catch (e) {
      setError(e);
    }
  };
  const coords: [number, number][] = (path.data?.coordinates ?? []).map(flip);
  const live = ["pending_payment", "confirmed", "picked_up"].includes(d.status);
  const paid = d.payments.filter((p) => p.status === "succeeded").reduce((n, p) => n + p.amount_paise, 0);

  return (
    <section>
      <Link
        to="/bookings"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 no-underline hover:text-ink"
      >
        <Icon name="arrow-left" size={16} />
        My bookings
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>
            {d.bike_type_name} at {d.station_name}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-3">
            <span className="t">{d.code}</span>
            <Status status={d.status} late={d.overdue} />
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {d.status === "pending_payment" && (
            <Link className="btn btn-pri" to={`/bookings/${d.id}/pay`}>
              Pay {money(d.quoted_paise)}
            </Link>
          )}
          {d.status === "picked_up" && (
            <Link className="btn btn-pri" to={`/ride/${d.id}`}>
              Open the ride
            </Link>
          )}
          {live && (
            <button className="btn" onClick={() => addToCalendar(d, desk?.address)}>
              <Icon name="calendar-plus" size={18} />
              Add to calendar
            </button>
          )}
          {d.status === "confirmed" && (
            <button className="btn" onClick={() => savePass(d, spec(type, "helmets"))}>
              <Icon name="download" size={18} />
              Save pass
            </button>
          )}
          {d.has_receipt && (
            <button className="btn" onClick={() => fetchPdf(d.id)}>
              <Icon name="doc" size={18} />
              Receipt PDF
            </button>
          )}
        </div>
      </div>
      {note && <Notice>{note}</Notice>}
      <ErrorText error={error} />

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-8">
          {!["cancelled", "expired", "no_show"].includes(d.status) && (
            <Pass
              b={d}
              ev={type?.category === "electric"}
              helmets={spec(type, "helmets")}
              licence={live ? spec(type, "licence") : undefined}
            />
          )}
          <section>
            <h2 className="mb-4">Progress</h2>
            <Progress d={d} />
          </section>
          {coords.length > 1 && (
            <section>
              <h2 className="mb-3">Your route · {((path.data?.distance_m ?? 0) / 1000).toFixed(1)} km</h2>
              <BaseMap height="h-80">
                <PathLine coords={coords} />
                <FitLine coords={coords} />
              </BaseMap>
            </section>
          )}
        </div>

        <aside className="min-w-0 space-y-5">
          {["confirmed", "picked_up"].includes(d.status) && (
            <div className="panel p-5">
              <h2 className="text-[17px]">Need it longer?</h2>
              <p className="mt-1 mb-4 text-sm text-ink-2">The extra time is added to your dues, at the same rates.</p>
              <div className="flex flex-wrap items-end gap-3">
                <label className="block min-w-0 flex-1 basis-48">
                  <span className="lbl">New return time</span>
                  <input
                    className="input num"
                    type="datetime-local"
                    step={900}
                    min={toLocalInput(new Date(d.end_at))}
                    value={newEnd}
                    onChange={(e) => setNewEnd(e.target.value)}
                  />
                </label>
                <button className="btn" disabled={!newEnd} onClick={extend}>
                  Extend
                </button>
              </div>
            </div>
          )}
          {cancellable && (
            <div className="panel p-5">
              <h2 className="text-[17px]">Cancel this booking</h2>
              {cancelQuote.data ? (
                <>
                  <p className="mt-1 text-sm text-ink-2">{cancelQuote.data.rule}</p>
                  <p className="mt-2 font-semibold">
                    {d.status === "pending_payment"
                      ? "Nothing has been paid, so nothing is charged."
                      : `You'd get back ${money(cancelQuote.data.refund_paise)} of ${money(cancelQuote.data.paid_paise)}, to the card or UPI you paid with.`}
                  </p>
                </>
              ) : (
                <Skeleton rows={1} className="mt-2 h-10" />
              )}
              {confirming ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  <button className="btn btn-danger btn-pri" onClick={cancel}>
                    {cancelQuote.data?.refund_paise
                      ? `Cancel and refund ${money(cancelQuote.data.refund_paise)}`
                      : "Cancel booking"}
                  </button>
                  <button className="btn btn-quiet" onClick={() => setConfirming(false)}>
                    Keep it
                  </button>
                </div>
              ) : (
                <button
                  className="btn btn-danger mt-4"
                  onClick={() => setConfirming(true)}
                  disabled={!cancelQuote.data}
                >
                  Cancel booking
                </button>
              )}
            </div>
          )}
          <div className="panel p-5">
            <h2 className="mb-4 text-[17px]">Payments</h2>
            <PriceLines snapshot={d.price_snapshot} />
            {d.payments.length > 0 && (
              <div className="mt-4 space-y-2.5 border-t-2 border-dashed border-line-2 pt-4 text-sm">
                {d.payments.map((p) => (
                  <div key={p.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium first-letter:uppercase">
                        {p.description || p.kind.replaceAll("_", " ")}
                      </span>
                      <Status status={p.status} />
                    </span>
                    <span className="num text-right">
                      {money(p.amount_paise)}
                      {p.refunded_paise > 0 && (
                        <span className="block text-ok">−{money(p.refunded_paise)} refunded</span>
                      )}
                    </span>
                  </div>
                ))}
                {paid > 0 && (
                  <div className="rl rl-tot text-base">
                    <span>Paid</span>
                    <span>{money(paid)}</span>
                  </div>
                )}
              </div>
            )}
          </div>
          {live && <DeskAside desk={desk} name={d.station_name} />}
        </aside>
      </div>
    </section>
  );
}

/** The price lines kept on the booking when it was made. Older bookings lack the plain-rate figures, so their
 * lines are shown as they were stored. */
function PriceLines({ snapshot }: { snapshot: Record<string, any> }) {
  if (snapshot?.rates) return <PriceRows quote={snapshot as S["QuoteOut"]} />;
  return (
    <div className="rc">
      {(snapshot?.lines ?? []).map((l: any) => (
        <div key={l.label} className="rl">
          <span>
            {l.label}
            {l.capped && " (day cap)"}
          </span>
          <span>{money(l.amount_paise)}</span>
        </div>
      ))}
      <div className="rl rl-tot">
        <span>Total</span>
        <span>{money(snapshot?.total_paise)}</span>
      </div>
    </div>
  );
}

async function fetchPdf(id: number) {
  const r = await fetch(`/api/v1/bookings/${id}/receipt.pdf`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (r.ok) window.open(URL.createObjectURL(await r.blob()));
}

// ---- step 4: pay

declare global {
  interface Window {
    Razorpay?: any;
  }
}

/** Opens Razorpay Checkout, or in fake mode (no key configured) sends the test payment straight through the webhook path. */
export async function payCheckout(checkout: S["CheckoutOut"]) {
  if (checkout.fake) {
    await api(`/payments/fake/${checkout.order_id}/pay`, { method: "POST" });
    return;
  }
  if (!window.Razorpay) {
    await new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = ok;
      s.onerror = () => fail(new Error("Razorpay's checkout didn't load. Check your connection."));
      document.body.appendChild(s);
    });
  }
  await new Promise<void>((resolve, reject) => {
    new window.Razorpay({
      key: checkout.key_id,
      order_id: checkout.order_id,
      amount: checkout.amount_paise,
      currency: checkout.currency,
      name: "Saal Bikes",
      description: checkout.description,
      theme: { color: "#1c1917" },
      handler: () => resolve(), // only means "paid"; the webhook is what confirms the booking
      modal: { ondismiss: () => reject(new Error("The payment window was closed before paying.")) },
    }).open();
  });
}

export function PayPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const b = useQuery({
    queryKey: ["booking", id],
    queryFn: () => api<Detail>(`/bookings/${id}`),
    refetchInterval: (q) => (q.state.data?.status === "pending_payment" ? 2000 : false),
  });
  const d = b.data;
  const { desk, type } = useBookingContext(d);
  const [now, setNow] = useState(() => Date.now());
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (d?.status === "confirmed") navigate(`/bookings/${id}?new=1`, { replace: true });
  }, [d?.status, id, navigate]);
  if (!d) return b.isLoading ? <Skeleton rows={2} className="h-48 max-w-3xl" /> : <ErrorText error={b.error} />;

  const left = Math.max(0, Math.floor((new Date(d.hold_expires_at ?? 0).getTime() - now) / 1000));
  const expired = d.status === "expired" || (d.status === "pending_payment" && left === 0 && !waiting);
  const pay = async () => {
    setError(null);
    try {
      await payCheckout(await api(`/bookings/${id}/checkout`, { method: "POST" }));
      setWaiting(true);
    } catch (e) {
      setError(e);
    }
  };

  if (expired) {
    return (
      <>
        <Steps at={3} />
        <Empty
          icon="clock"
          title="Your hold ran out"
          action={
            <Link to={`/book/${d.station_id}/${d.bike_type_id}`} className="btn btn-pri">
              Book it again
            </Link>
          }
        >
          We released the {d.bike_type_name} so others could book it. Nothing was charged.
        </Empty>
      </>
    );
  }
  if (d.status !== "pending_payment") {
    return (
      <Empty
        icon="info"
        title={`This booking is ${d.status.replaceAll("_", " ")}`}
        action={
          <Link to={`/bookings/${d.id}`} className="btn">
            Open the booking
          </Link>
        }
      >
        There is nothing left to pay for it.
      </Empty>
    );
  }
  return (
    <>
      <Steps at={3} aside={`${d.station_name} · ${d.bike_type_name}`} />
      <div className="mx-auto max-w-[900px]">
        <h1>Check and pay</h1>
        <p className="mt-2 mb-6 text-ink-2">One last look before you pay.</p>
        <div className="hold mb-6" role="timer" aria-live="off">
          <Icon name="clock" size={19} />
          <span className="flex-1">We're holding this {d.bike_type_name} for you.</span>
          <span className={`clock ${left < 120 ? "text-ember" : ""}`}>
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </span>
        </div>
        <div className="panel overflow-hidden">
          <div className="cells grid-cols-2 p-6 md:grid-cols-[1fr_1fr_1.2fr_1.2fr] md:p-7">
            <div className="cell">
              <small>Desk</small>
              <b>{d.station_name}</b>
              {desk && <div className="text-sm text-ink-3">till {hour(desk.closes_at)}</div>}
            </div>
            <div className="cell">
              <small>Vehicle</small>
              <b>{d.bike_type_name}</b>
              {type && <div className="text-sm text-ink-3">{CATEGORY[type.category] ?? type.category}</div>}
            </div>
            <div className="cell">
              <small>Pick up</small>
              <b className="num">
                {day(d.start_at)}, {when(d.start_at, false)}
              </b>
            </div>
            <div className="cell">
              <small>Return by</small>
              <b className="num">
                {day(d.end_at)}, {when(d.end_at, false)}
              </b>
            </div>
          </div>
          <div className="border-t-2 border-dashed border-line-2 bg-sunk p-6 md:px-7">
            <PriceLines snapshot={d.price_snapshot} />
          </div>
        </div>
        {error != null && (
          <ErrorText>
            The payment didn't go through: {error instanceof Error ? error.message : "something went wrong"} You can try
            again while the hold lasts.
          </ErrorText>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <p className="min-w-64 flex-1 text-sm text-ink-2">
            Bring your original driving licence to the desk. UPI, cards and netbanking go through Razorpay's checkout.
          </p>
          <button className="btn btn-pri btn-lg" disabled={!left || waiting} onClick={pay}>
            <Icon name="credit-card" size={18} />
            {waiting ? "Confirming your payment…" : `Pay ${money(d.quoted_paise)} with Razorpay`}
          </button>
        </div>
        <p className="hint mt-4">Test mode: use Razorpay's test cards or UPI success@razorpay. No real money moves.</p>
      </div>
    </>
  );
}

// ---- dues

export function Dues() {
  const qc = useQueryClient();
  const dues = useQuery({
    queryKey: ["dues"],
    queryFn: () => api<S["PaymentOut"][]>("/me/dues"),
    refetchInterval: 5000,
  });
  const history = useQuery({ queryKey: ["payments"], queryFn: () => api<S["PaymentOut"][]>("/me/payments") });
  const [error, setError] = useState<unknown>(null);
  const [paying, setPaying] = useState<number | null>(null);
  const pay = async (pid: number) => {
    setError(null);
    setPaying(pid);
    try {
      await payCheckout(await api(`/payments/${pid}/checkout`, { method: "POST" }));
      qc.invalidateQueries({ queryKey: ["payments"] });
    } catch (e) {
      setError(e);
    } finally {
      setPaying(null);
    }
  };
  const cleared = (history.data ?? []).filter((p) => p.kind !== "rental" && p.status === "succeeded");
  return (
    <Page
      title="Dues"
      sub="Late fees and extensions are never charged to your card on their own. Pay them here; new bookings wait until they're cleared."
    >
      <ErrorText error={error} />
      {dues.isLoading && <Skeleton rows={2} className="h-24" />}
      {dues.data?.length === 0 && (
        <p className="note note-ok">
          <Icon name="check" size={17} />
          <span>
            <b>Nothing to pay.</b> Late returns and extensions show up here if you ever have one.
          </span>
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {dues.data?.map((d) => (
          <div key={d.id} className="panel flex flex-wrap items-center gap-4 p-5">
            <div className="min-w-0 flex-1">
              {d.booking_code && (
                <Link to={`/bookings/${d.booking_id}`} className="t text-ink-2">
                  {d.booking_code}
                </Link>
              )}
              <div className="mt-1 font-semibold first-letter:uppercase">
                {d.description || d.kind.replaceAll("_", " ")}
              </div>
              <div className="text-sm text-ink-3">Added {day(d.created_at)}</div>
            </div>
            <span className="text-[19px] font-bold tabular-nums">{money(d.amount_paise)}</span>
            <button className="btn btn-pri" onClick={() => pay(d.id)} disabled={paying != null}>
              {paying === d.id ? "Opening checkout…" : `Pay ${money(d.amount_paise)}`}
            </button>
          </div>
        ))}
      </div>
      {cleared.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3">Cleared</h2>
          <div className="panel overflow-x-auto px-2 pt-3 pb-1">
            <table className="board min-w-[560px]">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>What for</th>
                  <th>Paid</th>
                  <th className="r">Amount</th>
                </tr>
              </thead>
              <tbody>
                {cleared.map((p) => (
                  <tr key={p.id}>
                    <td className="t">{p.booking_code ?? "–"}</td>
                    <td className="first-letter:uppercase">{p.description || p.kind.replaceAll("_", " ")}</td>
                    <td className="text-ink-2">{day(p.paid_at ?? p.created_at)}</td>
                    <td className="r num">{money(p.amount_paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </Page>
  );
}
