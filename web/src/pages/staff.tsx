import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useState, type FormEvent } from "react";
import { api, ApiError, day, money, when, type S } from "../api";
import { Empty, ErrorText, Icon, lateFor, Notice, Page, Plate, Seg, Skeleton, Status, Updated } from "../ui";

type DeskBooking = S["DeskBookingOut"];
type Bike = S["StationBikeOut"];

const DESK_COLS = "grid-cols-[1fr_auto] md:grid-cols-[112px_1.2fr_1.3fr_128px_120px]";
const lateBy = (b: DeskBooking) => Math.max(0, (Date.now() - new Date(b.end_at).getTime()) / 60000);

/** Hand over or check in, right under the row it belongs to. */
function DeskAction({
  b,
  licence,
  onDone,
  onClose,
}: {
  b: DeskBooking;
  licence?: string;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [odometer, setOdometer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const go = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (b.status === "confirmed") {
        await api(`/staff/bookings/${b.code}/pickup`, { method: "POST" });
        onDone(`${b.code} handed over: ${b.bike_type_name}${b.registration_no ? ` ${b.registration_no}` : ""}.`);
      } else {
        const r = await api<S["ReturnOut"]>(`/staff/bookings/${b.code}/return`, {
          method: "POST",
          json: { note: note.trim() || null, odometer_km: odometer ? Number(odometer) : null },
        });
        onDone(
          r.late_fee_paise
            ? `${b.code} checked in ${lateFor(r.late_minutes)} late. A late fee of ${money(r.late_fee_paise)} is added to the rider's dues.`
            : `${b.code} checked in on time.`,
        );
      }
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  if (b.status === "confirmed") {
    return (
      <div className="block cursor-default rounded-b-[10px] bg-sel-soft px-4 pt-1 pb-4">
        <p className="note mb-3 text-sm">
          <Icon name="shield" size={17} />
          <span>
            Check {b.customer_name}'s original driving licence{licence ? ` (${licence})` : ""} and photo ID, then walk
            round the vehicle with them.
          </span>
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-pri" disabled={busy} onClick={() => go()}>
            {busy ? "Handing over…" : `Hand over ${b.registration_no ?? b.bike_type_name}`}
          </button>
          <button className="btn btn-quiet" onClick={onClose}>
            Not now
          </button>
        </div>
        <ErrorText error={error} />
      </div>
    );
  }
  return (
    <form onSubmit={go} className="block cursor-default rounded-b-[10px] bg-sel-soft px-4 pt-1 pb-4">
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <label className="block">
          <span className="lbl">Odometer (km)</span>
          <input
            className="input num"
            type="number"
            inputMode="decimal"
            min={0}
            value={odometer}
            onChange={(e) => setOdometer(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="lbl">Condition</span>
          <input
            className="input"
            maxLength={500}
            placeholder="All fine, or what needs fixing"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      </div>
      {b.overdue && (
        <p className="mt-3 text-sm font-semibold text-ember">
          {lateFor(lateBy(b))} late. The late fee is worked out and added to the rider's dues when you check it in.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-pri" disabled={busy}>
          {busy ? "Checking in…" : "Check in"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
      <ErrorText error={error} />
    </form>
  );
}

function DeskList({
  title,
  list,
  empty,
  selected,
  onSelect,
  action,
}: {
  title: string;
  list: DeskBooking[];
  empty: string;
  selected: number | null;
  onSelect: (id: number | null) => void;
  action: (b: DeskBooking) => React.ReactNode;
}) {
  return (
    <section className="panel min-w-0 px-2 pt-3 pb-1">
      <h2 className="mb-2 px-3 text-[17px]">
        {title} <span className="font-medium text-ink-3">· {list.length}</span>
      </h2>
      {list.length === 0 ? (
        <p className="px-3 pt-1 pb-4 text-sm text-ink-3">{empty}</p>
      ) : (
        <div className="rows">
          <div className={`rows-head hidden md:grid ${DESK_COLS}`} aria-hidden="true">
            <span>Code</span>
            <span>Rider</span>
            <span>Vehicle</span>
            <span>Time</span>
            <span className="text-right">Status</span>
          </div>
          {list.map((b) => (
            <Fragment key={b.id}>
              <button
                type="button"
                className={DESK_COLS}
                aria-pressed={selected === b.id}
                aria-expanded={selected === b.id}
                onClick={() => onSelect(selected === b.id ? null : b.id)}
              >
                <span className="t hidden md:block">{b.code}</span>
                <span className="min-w-0">
                  <b className="font-semibold">{b.customer_name}</b>
                  <span className="block text-[13px] text-ink-3">
                    <span className="md:hidden">{b.code} · </span>
                    {b.customer_phone ?? "no phone"}
                  </span>
                </span>
                <span className="hidden min-w-0 md:block">
                  {b.bike_type_name}
                  {b.registration_no && (
                    <span className="mt-1 block">
                      <Plate no={b.registration_no} />
                    </span>
                  )}
                </span>
                <span className="num hidden text-ink-2 md:block">
                  {when(b.start_at, false)}–{when(b.end_at, false)}
                </span>
                <span className="text-right">
                  <Status status={b.status} late={b.overdue ? lateBy(b) : undefined} />
                </span>
              </button>
              {selected === b.id && action(b)}
            </Fragment>
          ))}
        </div>
      )}
    </section>
  );
}

export function Desk() {
  const qc = useQueryClient();
  const [date, setDate] = useState("");
  const [today] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  const desk = useQuery({
    queryKey: ["desk", date],
    queryFn: () => api<S["DeskOut"]>(`/staff/desk${date ? `?date=${date}` : ""}`),
    refetchInterval: 15000,
  });
  const types = useQuery({ queryKey: ["bike-types"], queryFn: () => api<S["BikeTypeOut"][]>("/bike-types") });
  const [code, setCode] = useState("");
  const [found, setFound] = useState<DeskBooking | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<unknown>(null);
  const pickups = desk.data?.pickups ?? [];
  // Late rides first, then whoever is due back soonest.
  const out = [...(desk.data?.out ?? [])].sort(
    (a, b) => Number(!!b.overdue) - Number(!!a.overdue) || Date.parse(a.end_at) - Date.parse(b.end_at),
  );
  const late = out.filter((b) => b.overdue).length;
  const licence = (b: DeskBooking) =>
    types.data?.find((t) => t.id === b.bike_type_id)?.specs?.licence as string | undefined;

  const select = (id: number | null) => {
    setSelected(id);
    setMessage("");
  };
  const done = (text: string) => {
    setMessage(text);
    setSelected(null);
    setFound(null);
    setCode("");
    qc.invalidateQueries({ queryKey: ["desk"] });
    qc.invalidateQueries({ queryKey: ["staff-bikes"] });
  };
  const action = (b: DeskBooking) => (
    <DeskAction key={`a${b.id}`} b={b} licence={licence(b)} onDone={done} onClose={() => setSelected(null)} />
  );
  const lookup = async (e: FormEvent) => {
    e.preventDefault();
    const wanted = code.trim().toUpperCase();
    if (!wanted) return;
    setError(null);
    setMessage("");
    setFound(null);
    const here = [...pickups, ...out].find((b) => b.code === wanted);
    if (here) {
      setSelected(here.id);
      document
        .getElementById(`desk-${here.status === "confirmed" ? "pickups" : "out"}`)
        ?.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }
    try {
      const b = await api<DeskBooking>(`/staff/bookings/${encodeURIComponent(wanted)}`);
      setFound(b);
      setSelected(b.id);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 404
          ? new ApiError(404, { detail: `No booking ${wanted} at this desk.` })
          : err,
      );
    }
  };

  return (
    <Page
      title={desk.data ? `${desk.data.station_name} desk` : "Desk"}
      sub={
        desk.data && (
          <>
            {pickups.length} to hand over{date ? ` on ${day(`${date}T12:00:00+05:30`)}` : " today"}, {out.length} out
            {late > 0 && <b className="font-semibold text-ember">, {late} late</b>}, {desk.data.returned_today} back
            today. <Updated at={desk.dataUpdatedAt} />
          </>
        )
      }
      actions={
        <>
          <form onSubmit={lookup} className="flex items-end gap-2">
            <label className="block w-60">
              <span className="lbl">Booking code</span>
              <span className="has-icon">
                <Icon name="search" size={18} />
                <input
                  className="input font-mono uppercase"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="BK-XXXXXX"
                  autoComplete="off"
                  spellCheck={false}
                />
              </span>
            </label>
            <button className="btn">Find</button>
          </form>
          <label className="block">
            <span className="lbl">Day</span>
            <input
              className="input w-auto"
              type="date"
              value={date || today}
              onChange={(e) => setDate(e.target.value === today ? "" : e.target.value)}
            />
          </label>
        </>
      }
    >
      {message && <Notice>{message}</Notice>}
      <ErrorText error={error} />
      {found && (
        <div className="mb-5">
          <DeskList
            title="Found"
            list={[found]}
            empty=""
            selected={selected}
            onSelect={select}
            action={(b) => (["confirmed", "picked_up"].includes(b.status) ? action(b) : null)}
          />
        </div>
      )}
      {desk.isLoading && <Skeleton rows={4} className="h-14" />}
      <ErrorText error={desk.error} />
      {desk.data && (
        <div className="grid gap-5">
          <div id="desk-out" className="scroll-mt-24">
            <DeskList
              title="Out now"
              list={out}
              empty="Nothing is out."
              selected={selected}
              onSelect={select}
              action={action}
            />
          </div>
          <div id="desk-pickups" className="scroll-mt-24">
            <DeskList
              title="To hand over"
              list={pickups}
              empty={date ? "No pickups booked for this day." : "No more pickups today."}
              selected={selected}
              onSelect={select}
              action={action}
            />
          </div>
        </div>
      )}
    </Page>
  );
}

// ---- the desk's vehicles

/** Why a vehicle is going out of service or coming back, asked on the row itself. */
function ServiceForm({ b, onDone, onClose }: { b: Bike; onDone: () => void; onClose: () => void }) {
  const back = b.status === "maintenance";
  const [reason, setReason] = useState(back ? "Repaired" : "");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api(`/staff/bikes/${b.id}`, {
        method: "PATCH",
        json: { status: back ? "available" : "maintenance", reason: reason.trim() },
      });
      onDone();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} className="rounded-[12px] bg-sunk p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-60 flex-1">
          <span className="lbl">{back ? "What was done" : "What's wrong with it"}</span>
          <input
            className="input"
            autoFocus
            required
            minLength={3}
            maxLength={200}
            placeholder={back ? "" : "Flat rear tyre, brake pads worn…"}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button className={`btn btn-pri ${back ? "" : "btn-danger"}`} disabled={busy || reason.trim().length < 3}>
          {back ? "Back in service" : "Take out of service"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
      <ErrorText error={error} />
    </form>
  );
}

const FLEET: [string, string, (b: Bike) => boolean][] = [
  ["all", "All", () => true],
  ["free", "At the desk", (b) => b.status === "available" && !b.out_with],
  ["out", "Out", (b) => !!b.out_with],
  ["maintenance", "Out of service", (b) => b.status === "maintenance"],
];

export function StationBikes() {
  const qc = useQueryClient();
  const bikes = useQuery({ queryKey: ["staff-bikes"], queryFn: () => api<Bike[]>("/staff/bikes") });
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<number | null>(null);
  const list = bikes.data ?? [];
  const test = FLEET.find(([key]) => key === filter)![2];
  const shown = list.filter(test);
  return (
    <Page title="Station vehicles" sub="Take a vehicle out of service and it stops being offered for new bookings.">
      <div className="mb-4">
        <Seg
          label="Show vehicles"
          value={filter}
          options={FLEET.map(([key, label, t]) => [key, label, list.filter(t).length] as [string, string, number])}
          onChange={(v) => {
            setFilter(v);
            setOpen(null);
          }}
        />
      </div>
      <ErrorText error={bikes.error} />
      {bikes.isLoading && <Skeleton rows={6} className="h-12" />}
      {bikes.data && shown.length === 0 && <Empty icon="motorbike" title="No vehicles here" />}
      {shown.length > 0 && (
        <div className="panel overflow-x-auto px-2 pt-3 pb-1">
          <table className="board min-w-[720px]">
            <thead>
              <tr>
                <th>Vehicle</th>
                <th>Type</th>
                <th>Where</th>
                <th className="r">Odometer</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((b) => (
                <Fragment key={b.id}>
                  <tr className={open === b.id ? "open sel" : ""}>
                    <td>
                      <span className="flex flex-wrap items-center gap-2">
                        {b.registration_no && <Plate no={b.registration_no} />}
                        <span className="t text-ink-3">{b.code}</span>
                      </span>
                    </td>
                    <td>{b.bike_type_name}</td>
                    <td>
                      {b.out_with ? (
                        <span className="text-ink-2">
                          <Status status="picked_up">Out on {b.out_with}</Status>
                          <span className="block text-[13px] text-ink-3">due {when(b.due_back, false)}</span>
                        </span>
                      ) : b.status === "available" ? (
                        <Status status="available">At the desk</Status>
                      ) : (
                        <Status status={b.status} />
                      )}
                    </td>
                    <td className="r num whitespace-nowrap">{Math.round(b.odometer_km).toLocaleString("en-IN")} km</td>
                    <td className="r">
                      {(b.status === "maintenance" || (b.status === "available" && !b.out_with)) && (
                        <button
                          className={`btn btn-sm whitespace-nowrap ${b.status === "available" ? "btn-quiet" : ""}`}
                          aria-expanded={open === b.id}
                          onClick={() => setOpen(open === b.id ? null : b.id)}
                        >
                          {b.status === "available" ? "Out of service" : "Back in service"}
                        </button>
                      )}
                    </td>
                  </tr>
                  {open === b.id && (
                    <tr className="detail">
                      <td colSpan={5}>
                        <ServiceForm
                          b={b}
                          onClose={() => setOpen(null)}
                          onDone={() => {
                            setOpen(null);
                            qc.invalidateQueries({ queryKey: ["staff-bikes"] });
                          }}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
