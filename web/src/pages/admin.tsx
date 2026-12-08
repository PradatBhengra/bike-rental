import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useDeferredValue, useEffect, useState, type FormEvent } from "react";
import { Marker, Tooltip } from "react-leaflet";
import Markdown from "react-markdown";
import { Link, useParams, useSearchParams } from "react-router";
import { api, day, money, when } from "../api";
import { BaseMap, flip, FlyTo, MapNote, openLive, PathLine, ridePin, StationDot } from "../map";
import { Empty, ErrorText, Icon, Page, Plate, Seg, Skeleton, Status, Updated } from "../ui";

function SearchBox({
  value,
  onChange,
  label,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  placeholder: string;
}) {
  return (
    <label className="has-icon block min-w-0 flex-1 basis-60 sm:max-w-sm">
      <Icon name="search" size={18} />
      <span className="sr-only">{label}</span>
      <input
        className="input"
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

const span = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

// ---- live map

export function LiveMap() {
  const snap = useQuery({ queryKey: ["fleet"], queryFn: () => api("/admin/fleet/live"), refetchInterval: 30000 });
  const [pos, setPos] = useState<Record<number, [number, number]>>({});
  useEffect(() => {
    let close = () => {};
    openLive("fleet", (m) => {
      if (m.type === "point") setPos((p) => ({ ...p, [m.booking_id]: [m.lat, m.lng] }));
      else snap.refetch();
    }).then((c) => (close = c));
    return () => close();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const [tab, setTab] = useState<"rides" | "upcoming">("rides");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const rides: any[] = snap.data?.rides ?? [];
  const upcoming: any[] = snap.data?.upcoming ?? [];
  const stations: any[] = snap.data?.stations ?? [];
  const where = (r: any): [number, number] | null => pos[r.booking_id] ?? (r.lat ? [r.lat, r.lng] : null);
  const stationAt = (id: number): [number, number] | null => {
    const s = stations.find((x) => x.id === id);
    return s ? [s.lat, s.lng] : null;
  };
  const minutes = (iso: string) => Math.round((new Date(iso).getTime() - now) / 60000);
  const needle = q.trim().toLowerCase();
  const shown = (
    tab === "rides" ? [...rides].sort((a, b) => minutes(a.due_back) - minutes(b.due_back)) : upcoming
  ).filter(
    (r) => !needle || [r.registration_no, r.rider, r.code, r.model].some((v) => v?.toLowerCase().includes(needle)),
  );
  const chosen = [...rides, ...upcoming].find((r) => r.booking_id === selected);
  const focus = chosen ? (rides.includes(chosen) && where(chosen)) || stationAt(chosen.station_id) : null;
  const late = rides.filter((r) => minutes(r.due_back) < 0).length;

  return (
    <Page
      title="Live map"
      sub={
        <>
          {rides.length} out{late > 0 && <span className="font-semibold text-ember">, {late} late</span>} ·{" "}
          {upcoming.length} pickups in the next 24 hours · <Updated at={snap.dataUpdatedAt} />
        </>
      }
    >
      <div className="grid items-start gap-5 lg:grid-cols-[400px_1fr]">
        <div className="panel order-2 flex max-h-[72vh] min-h-0 flex-col overflow-hidden lg:order-1">
          <div className="space-y-3 border-b border-line p-3">
            <Seg
              label="Ride list"
              value={tab}
              options={[
                ["rides", "On ride", rides.length],
                ["upcoming", "Upcoming", upcoming.length],
              ]}
              onChange={setTab}
            />
            <SearchBox value={q} onChange={setQ} label="Search rides" placeholder="Plate, rider or booking code" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {snap.isLoading && <Skeleton rows={5} className="h-16" />}
            <ErrorText error={snap.error} />
            {!snap.isLoading && shown.length === 0 && (
              <p className="p-4 text-sm text-ink-3">
                {needle
                  ? "Nothing matches that search."
                  : tab === "rides"
                    ? "No rides out right now."
                    : "No pickups in the next 24 hours."}
              </p>
            )}
            <div className="rows">
              {shown.map((r) => {
                const left = minutes(tab === "rides" ? r.due_back : r.starts_at);
                const isLate = tab === "rides" && left < 0;
                const fix = r.recorded_at ? Math.max(0, -minutes(r.recorded_at)) : null;
                return (
                  <button
                    key={r.booking_id}
                    type="button"
                    onClick={() => setSelected(r.booking_id)}
                    aria-pressed={selected === r.booking_id}
                    className="grid-cols-[1fr_auto]"
                  >
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        {r.registration_no ? (
                          <Plate no={r.registration_no} ev={r.category === "electric"} />
                        ) : (
                          <span className="t">{r.bike_code}</span>
                        )}
                        <b className="font-semibold">{r.model}</b>
                      </span>
                      <span className="mt-1 block text-sm text-ink-2">
                        {r.rider}
                        {r.rider_phone && ` · ${r.rider_phone}`}
                      </span>
                      <span className="block text-[13px] text-ink-3">
                        {r.station_name} ·{" "}
                        {tab === "rides" ? `due ${when(r.due_back, false)}` : `pickup ${when(r.starts_at)}`}
                        {tab === "rides" &&
                          ` · ${fix == null ? "no GPS" : fix < 1 ? "GPS now" : `GPS ${span(fix)} ago`}`}
                      </span>
                    </span>
                    <span className="self-start text-right text-[13px]">
                      {tab === "upcoming" ? (
                        <span className="text-ink-2">in {span(Math.max(0, left))}</span>
                      ) : isLate ? (
                        <Status status="picked_up" late={-left} />
                      ) : (
                        <span className="text-ink-2">{span(left)} left</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
        <div className="order-1 lg:order-2">
          <BaseMap
            height="h-[50vh] lg:h-[72vh]"
            overlay={
              <MapNote>
                <span className="flex items-center gap-1.5">
                  <i className="h-2.5 w-2.5 rounded-full bg-ink" /> On ride
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="h-2.5 w-2.5 rounded-full bg-ember" /> Late
                </span>
                <span className="flex items-center gap-1.5">
                  <i className="h-2.5 w-2.5 rounded-full bg-sel ring-2 ring-ink" /> Chosen
                </span>
              </MapNote>
            }
          >
            {stations.map((s) => (
              <StationDot key={s.id} s={s} />
            ))}
            {rides.map((r) => {
              const at = where(r);
              const isLate = minutes(r.due_back) < 0;
              const on = selected === r.booking_id;
              return at ? (
                <Marker
                  key={r.booking_id}
                  position={at}
                  icon={ridePin(r.category, { late: isLate, selected: on })}
                  zIndexOffset={on ? 1000 : isLate ? 500 : 0}
                  eventHandlers={{
                    click: () => {
                      setTab("rides");
                      setSelected(r.booking_id);
                    },
                  }}
                >
                  <Tooltip>
                    {r.registration_no ?? r.bike_code} · {r.model}
                    <br />
                    {r.rider} · due {when(r.due_back, false)}
                  </Tooltip>
                </Marker>
              ) : null;
            })}
            <FlyTo at={focus} />
          </BaseMap>
        </div>
      </div>
    </Page>
  );
}

// ---- bookings

// The moves an admin can make from each status; mirrors ALLOWED in api/app/bookings/states.py.
const NEXT: Record<string, [string, string][]> = {
  pending_payment: [
    ["confirmed", "Confirmed (paid)"],
    ["expired", "Expired"],
    ["cancelled", "Cancelled"],
  ],
  confirmed: [
    ["picked_up", "Handed over"],
    ["cancelled", "Cancelled"],
    ["no_show", "Not collected"],
  ],
  picked_up: [["returned", "Returned"]],
};

const FILTERS: [key: string, label: string, status: string | null][] = [
  ["all", "All", null],
  ["pending", "Awaiting payment", "pending_payment"],
  ["confirmed", "Confirmed", "confirmed"],
  ["riding", "On ride", "picked_up"],
  ["late", "Late", "picked_up"],
  ["returned", "Returned", "returned"],
  ["cancelled", "Cancelled", "cancelled"],
];

function StatusForm({ b, onDone, onClose }: { b: any; onDone: () => void; onClose: () => void }) {
  const moves = NEXT[b.status];
  const [to, setTo] = useState(moves[0][0]);
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState(100);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/bookings/${b.id}/status`, {
        method: "POST",
        json: { status: to, reason: reason.trim(), refund_pct: refund },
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
        <label className="block w-48">
          <span className="lbl">Change to</span>
          <select className="input" value={to} onChange={(e) => setTo(e.target.value)}>
            {moves.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {to === "cancelled" && b.status === "confirmed" && (
          <label className="block w-32">
            <span className="lbl">Refund %</span>
            <input
              className="input num"
              type="number"
              min={0}
              max={100}
              value={refund}
              onChange={(e) => setRefund(Math.max(0, Math.min(100, Number(e.target.value))))}
            />
          </label>
        )}
        <label className="block min-w-60 flex-1">
          <span className="lbl">Reason, kept in the audit log</span>
          <input
            className="input"
            value={reason}
            minLength={3}
            maxLength={300}
            required
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button className="btn btn-pri" disabled={busy || reason.trim().length < 3}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
      <ErrorText error={error} />
    </form>
  );
}

export function AdminBookings() {
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.find(([key]) => key === params.get("filter")) ?? FILTERS[0];
  const [q, setQ] = useState("");
  const search = useDeferredValue(q.trim());
  const [open, setOpen] = useState<number | null>(null);
  const list = useInfiniteQuery({
    queryKey: ["admin-bookings", filter[2], search],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api(
        `/admin/bookings?limit=30${filter[2] ? `&status=${filter[2]}` : ""}${search ? `&q=${encodeURIComponent(search)}` : ""}${pageParam ? `&cursor=${pageParam}` : ""}`,
      ),
    getNextPageParam: (last: any) => last.next_cursor ?? undefined,
  });
  // shortcut: "Late" filters each page of on-ride bookings in the browser; add an overdue filter to the API if rides out at once grow past a few hundred.
  const items: any[] = (list.data?.pages.flatMap((p: any) => p.items) ?? []).filter(
    (b) => filter[0] !== "late" || b.overdue,
  );
  const setFilter = (key: string) => {
    setOpen(null);
    setParams(key === "all" ? {} : { filter: key }, { replace: true });
  };

  return (
    <Page title="Bookings">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Seg
          label="Show bookings"
          value={filter[0]}
          options={FILTERS.map(([key, label]) => [key, label] as [string, string])}
          onChange={setFilter}
        />
        <SearchBox value={q} onChange={setQ} label="Search bookings" placeholder="Code, email or name" />
      </div>
      <ErrorText error={list.error} />
      {list.isLoading && <Skeleton rows={6} className="h-12" />}
      {!list.isLoading && items.length === 0 && (
        <Empty icon="search" title="No bookings here">
          {search ? "Nothing matches that search." : "No booking has this status right now."}
        </Empty>
      )}
      {items.length > 0 && (
        <div className="panel overflow-x-auto px-2 pt-3 pb-1">
          <table className="board min-w-[900px]">
            <thead>
              <tr>
                <th>Code</th>
                <th>Rider</th>
                <th>Vehicle and desk</th>
                <th>When</th>
                <th className="r">Amount</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((b) => (
                <Fragment key={b.id}>
                  <tr className={open === b.id ? "open sel" : b.overdue && filter[0] !== "late" ? "late" : ""}>
                    <td className="t">{b.code}</td>
                    <td>
                      <b className="block font-semibold">{b.customer_name}</b>
                      <span className="text-[13px] text-ink-3">{b.customer_email}</span>
                    </td>
                    <td>
                      {b.bike_type_name}
                      <span className="block text-[13px] text-ink-3">
                        {b.station_name}
                        {b.registration_no && ` · ${b.registration_no}`}
                      </span>
                    </td>
                    <td className="num whitespace-nowrap text-ink-2">
                      {day(b.start_at)}
                      <span className="block text-[13px]">
                        {when(b.start_at, false)}–{when(b.end_at, false)}
                      </span>
                    </td>
                    <td className="r num">{money(b.quoted_paise)}</td>
                    <td>
                      <Status status={b.status} late={b.overdue} />
                    </td>
                    <td className="r">
                      {NEXT[b.status] && (
                        <button
                          className="btn btn-sm"
                          aria-expanded={open === b.id}
                          onClick={() => setOpen(open === b.id ? null : b.id)}
                        >
                          Change status
                        </button>
                      )}
                    </td>
                  </tr>
                  {open === b.id && (
                    <tr className="detail">
                      <td colSpan={7}>
                        <StatusForm
                          b={b}
                          onClose={() => setOpen(null)}
                          onDone={() => {
                            setOpen(null);
                            qc.invalidateQueries({ queryKey: ["admin-bookings"] });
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
      {list.hasNextPage && (
        <button className="btn mt-4" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
          {list.isFetchingNextPage ? "Loading…" : "Show older bookings"}
        </button>
      )}
    </Page>
  );
}

// ---- users

const ROLES: [string, string][] = [
  ["all", "All"],
  ["customer", "Riders"],
  ["staff", "Staff"],
  ["admin", "Admins"],
];

export function Users() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("all");
  const search = useDeferredValue(q.trim());
  const users = useQuery({
    queryKey: ["users", search, role],
    queryFn: () =>
      api(
        `/admin/users?limit=200${search ? `&q=${encodeURIComponent(search)}` : ""}${role !== "all" ? `&role=${role}` : ""}`,
      ),
  });
  const stations = useQuery({ queryKey: ["stations", null], queryFn: () => api("/stations") });
  const [error, setError] = useState<unknown>(null);
  const patch = (id: number, json: object) =>
    api(`/admin/users/${id}`, { method: "PATCH", json }).then(() => {
      setError(null);
      qc.invalidateQueries({ queryKey: ["users"] });
    }, setError);
  const list: any[] = users.data ?? [];
  return (
    <Page title="Users" sub="Riders with dues can't book again until they pay them.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Seg label="Show" value={role} options={ROLES} onChange={setRole} />
        <SearchBox value={q} onChange={setQ} label="Search users" placeholder="Name, email or phone" />
      </div>
      <ErrorText error={error} />
      {users.isLoading && <Skeleton rows={6} className="h-12" />}
      {!users.isLoading && list.length === 0 && <Empty icon="users" title="No one matches that search" />}
      {list.length > 0 && (
        <div className="panel overflow-x-auto px-2 pt-3 pb-1">
          <table className="board min-w-[860px]">
            <thead>
              <tr>
                <th>Name</th>
                <th className="r">Rides</th>
                <th className="r">Dues</th>
                <th>Role</th>
                <th>Desk</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id}>
                  <td>
                    <b className="block font-semibold">
                      {u.full_name}
                      {u.blocked_at && <span className="st st-bad ml-2 text-[13px]">Blocked</span>}
                    </b>
                    <span className="text-[13px] text-ink-3">
                      {u.email}
                      {u.phone && ` · ${u.phone}`}
                    </span>
                  </td>
                  <td className="r num">{u.role === "customer" ? u.rides : "–"}</td>
                  <td className={`r num ${u.dues_paise ? "font-semibold text-ember" : "text-ink-3"}`}>
                    {u.dues_paise ? money(u.dues_paise) : "–"}
                  </td>
                  <td>
                    <select
                      className="input w-32 py-1.5"
                      aria-label={`Role for ${u.full_name}`}
                      value={u.role}
                      onChange={(e) =>
                        patch(u.id, {
                          role: e.target.value,
                          staff_station_id: e.target.value === "staff" ? stations.data?.[0]?.id : null,
                        })
                      }
                    >
                      <option value="customer">Rider</option>
                      <option value="staff">Staff</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td>
                    {u.role === "staff" ? (
                      <select
                        className="input w-44 py-1.5"
                        aria-label={`Desk for ${u.full_name}`}
                        value={u.staff_station_id ?? ""}
                        onChange={(e) => patch(u.id, { staff_station_id: +e.target.value })}
                      >
                        {stations.data?.map((s: any) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-ink-3">–</span>
                    )}
                  </td>
                  <td className="r">
                    <button
                      className={`btn btn-sm ${u.blocked_at ? "" : "btn-danger"}`}
                      onClick={() => patch(u.id, { blocked: !u.blocked_at })}
                    >
                      {u.blocked_at ? "Unblock" : "Block"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

// ---- help documents

export function Documents() {
  const qc = useQueryClient();
  const docs = useQuery({ queryKey: ["admin-docs"], queryFn: () => api("/admin/documents"), refetchInterval: 5000 });
  const [error, setError] = useState<unknown>(null);
  const [uploading, setUploading] = useState(false);
  const [queued, setQueued] = useState<number[]>([]);
  const upload = async (file: File) => {
    const body = new FormData();
    body.append("file", file);
    setUploading(true);
    setError(null);
    try {
      await api("/admin/documents", { method: "POST", body });
      qc.invalidateQueries({ queryKey: ["admin-docs"] });
    } catch (e) {
      setError(e);
    } finally {
      setUploading(false);
    }
  };
  const reindex = (id: number) =>
    api(`/admin/documents/${id}/reindex`, { method: "POST" }).then(() => setQueued((q) => [...q, id]), setError);
  return (
    <Page
      title="Help documents"
      sub="The help pages and the chat assistant both read these. A new version replaces the old one once it is indexed."
      actions={
        <label className="btn btn-pri cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus">
          <Icon name="upload" size={17} />
          {uploading ? "Uploading…" : "Upload a .md file"}
          <input
            type="file"
            accept=".md"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              if (e.target.files?.[0]) upload(e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
      }
    >
      <ErrorText error={error} />
      {docs.isLoading && <Skeleton rows={6} className="h-12" />}
      {docs.data && (
        <div className="panel overflow-x-auto px-2 pt-3 pb-1">
          <table className="board min-w-[760px]">
            <thead>
              <tr>
                <th>Title</th>
                <th>Type</th>
                <th>Live</th>
                <th>Latest</th>
                <th className="r">Chunks</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {docs.data.map((d: any) => (
                <tr key={d.id}>
                  <td>
                    <Link className="link font-semibold" to={`/help/${d.slug}`}>
                      {d.title}
                    </Link>
                  </td>
                  <td className="text-ink-2 first-letter:uppercase">{d.doc_type.replaceAll("_", " ")}</td>
                  <td className="num">v{d.active_version}</td>
                  <td className="num">
                    v{d.latest_version} <Status status={d.latest_status} />
                  </td>
                  <td className="r num">{d.chunks}</td>
                  <td className="r">
                    <button className="btn btn-sm" disabled={queued.includes(d.id)} onClick={() => reindex(d.id)}>
                      {queued.includes(d.id) ? "Queued" : "Re-index"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

// ---- chat review

const pct = (v: unknown) => (typeof v === "number" ? `${Math.round(v * 100)}%` : "–");

/** Why an answer was flagged, in words: the codes come from the chat loop and the feedback route. */
const FLAG_REASON: Record<string, string> = {
  thumbs_down: "Rider said not helpful",
  invalid_citation: "Cited a help page that doesn't exist",
  no_citation: "Searched the help pages, cited none",
};
const EVAL_KIND: Record<string, string> = { retrieval: "Help search", tools: "Tool choice" };

function EvalResult({ run }: { run: any }) {
  const m = run.metrics ?? {};
  if (m.cases == null) return <span className="text-ink-3">Still running</span>;
  if (run.kind === "retrieval")
    return (
      <>
        {m.passed} of {m.cases} questions found the right page in the top 5 ({pct(m.recall_at_5)})
        {typeof m.mrr === "number" && <span className="text-ink-3"> · rank score {m.mrr.toFixed(2)} of 1</span>}
      </>
    );
  if (run.kind === "tools")
    return (
      <>
        {m.passed} of {m.cases} questions got the right tool ({pct(m.accuracy)})
      </>
    );
  return (
    <>
      {Object.entries(m)
        .map(([k, v]) => `${k.replaceAll("_", " ")} ${String(v)}`)
        .join(" · ")}
    </>
  );
}

type FlagStatus = "open" | "reviewed" | "dismissed";

export function ChatReview() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<FlagStatus>("open");
  const flagged = useQuery({
    queryKey: ["flagged", status],
    queryFn: () => api<any[]>(`/admin/flagged?status=${status}`),
  });
  const runs = useQuery({ queryKey: ["eval-runs"], queryFn: () => api<any[]>("/admin/eval-runs") });
  const [error, setError] = useState<unknown>(null);
  const review = (id: number, next: FlagStatus) =>
    api(`/admin/flagged/${id}`, { method: "PATCH", json: { status: next } }).then(
      () => qc.invalidateQueries({ queryKey: ["flagged"] }),
      setError,
    );
  return (
    <Page title="Chat review" sub="Answers from the assistant that a person should look at.">
      <section className="panel mb-8 p-5" aria-labelledby="how-review-works">
        <h2 id="how-review-works" className="mb-3 text-[17px]">
          How this works
        </h2>
        <dl className="grid gap-x-8 gap-y-3 md:grid-cols-[200px_1fr]">
          <dt className="font-semibold">Why an answer is here</dt>
          <dd className="max-w-[75ch] text-ink-2">
            A rider tapped <b className="text-ink">Not helpful</b>, the answer cited a help page that doesn't exist, or
            the assistant searched the help pages and cited none of them.
          </dd>
          <dt className="font-semibold">What to do</dt>
          <dd className="max-w-[75ch] text-ink-2">
            The assistant answers only from the <Link to="/admin/documents">help documents</Link>. If the answer was
            wrong, fix or add the page there, then mark it <b className="text-ink">Reviewed</b>. If it was fine,{" "}
            <b className="text-ink">Dismiss</b> it.
          </dd>
          <dt className="font-semibold">Test runs</dt>
          <dd className="max-w-[75ch] text-ink-2">
            Each run asks the help search a fixed set of questions with known answers and counts how often the right
            page comes back in the top 5. A drop after editing documents means the search got worse.
          </dd>
        </dl>
      </section>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px]">Answers</h2>
        <Seg
          label="Show answers"
          value={status}
          options={[
            ["open", "To review"],
            ["reviewed", "Reviewed"],
            ["dismissed", "Dismissed"],
          ]}
          onChange={setStatus}
        />
      </div>
      <ErrorText error={error || flagged.error} />
      {flagged.isLoading && <Skeleton rows={2} className="h-32" />}
      {flagged.data?.length === 0 &&
        (status === "open" ? (
          <Empty icon="check" title="Nothing to review">
            Answers show up here when a rider taps Not helpful or the assistant's sources don't check out.
          </Empty>
        ) : (
          <Empty icon="chat" title={`Nothing ${status} yet`}>
            Answers you mark {status === "reviewed" ? "Reviewed" : "Dismiss"} move here.
          </Empty>
        ))}
      <div className="space-y-4">
        {flagged.data?.map((f: any) => (
          <article key={f.id} className="panel p-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-3">
              <span className="chip">{FLAG_REASON[f.reason] ?? f.reason.replaceAll("_", " ")}</span>
              <span>{when(f.created_at)}</span>
              {f.model && <span>· {f.model}</span>}
            </div>
            <div className="mt-4 grid gap-x-6 gap-y-1 md:grid-cols-[140px_1fr]">
              <div className="text-[13px] font-semibold text-ink-3 md:pt-0.5">Rider asked</div>
              <p className="font-semibold">{f.question ?? "–"}</p>
              <div className="mt-3 text-[13px] font-semibold text-ink-3 md:mt-0 md:pt-0.5">Assistant answered</div>
              <p className="max-w-[75ch] text-[15px] whitespace-pre-wrap text-ink-2">{f.answer}</p>
              <div className="mt-3 text-[13px] font-semibold text-ink-3 md:mt-0 md:pt-0.5">Looked up</div>
              <p className="text-[15px] text-ink-2">
                {f.tools
                  .map((t: any) => t.tool.replaceAll("_", " ") + (t.status === "ok" ? "" : ` (${t.status})`))
                  .join(", ") || "Nothing"}
              </p>
            </div>
            {status === "open" && (
              <div className="mt-4 flex gap-2 border-t border-line pt-4">
                <button className="btn btn-sm" onClick={() => review(f.id, "reviewed")}>
                  <Icon name="check" size={16} />
                  Reviewed
                </button>
                <button className="btn btn-sm btn-quiet" onClick={() => review(f.id, "dismissed")}>
                  Dismiss
                </button>
              </div>
            )}
          </article>
        ))}
      </div>

      <h2 className="mt-10 text-[17px]">Test runs</h2>
      <p className="mt-1 mb-3 text-sm text-ink-3">Newest first.</p>
      {runs.isLoading && <Skeleton rows={2} className="h-10" />}
      {runs.data?.length === 0 ? (
        <p className="text-sm text-ink-3">
          None yet. Run <code className="t">python -m app.eval retrieval</code> in the API container to add one.
        </p>
      ) : (
        runs.data && (
          <div className="panel overflow-x-auto px-2 pt-3 pb-1">
            <table className="board min-w-[680px]">
              <thead>
                <tr>
                  <th>Started</th>
                  <th>Test</th>
                  <th>Result</th>
                  <th>Model</th>
                </tr>
              </thead>
              <tbody>
                {runs.data.map((r: any) => (
                  <tr key={r.id}>
                    <td className="num whitespace-nowrap text-ink-2">{when(r.started_at)}</td>
                    <td className="whitespace-nowrap">{EVAL_KIND[r.kind] ?? r.kind}</td>
                    <td>
                      <EvalResult run={r} />
                    </td>
                    <td className="text-[13px] text-ink-3">{r.model}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </Page>
  );
}

// ---- system

/** What each setting means, in the words of the desk. Keys the server adds later fall back to raw JSON. */
type Rule = { group: string; name: string; help: string; unit?: [one: string, many: string]; max?: number };
const RULES: Record<string, Rule> = {
  min_booking_minutes: {
    group: "Booking",
    name: "Shortest booking",
    unit: ["min", "min"],
    help: "Riders can't book for less.",
  },
  max_booking_hours: {
    group: "Booking",
    name: "Longest booking",
    unit: ["hour", "hours"],
    help: "Riders can't book for longer.",
  },
  max_advance_days: {
    group: "Booking",
    name: "Book ahead",
    unit: ["day", "days"],
    help: "How far ahead a rider can book.",
  },
  hold_minutes: {
    group: "Booking",
    name: "Payment hold",
    unit: ["min", "min"],
    help: "How long a rider has to pay before the vehicle is let go.",
  },
  max_unpaid_holds: {
    group: "Booking",
    name: "Unpaid bookings at once",
    help: "How many unpaid bookings one rider can hold.",
  },
  early_pickup_minutes: {
    group: "Pickup and return",
    name: "Early pickup",
    unit: ["min", "min"],
    help: "How long before the booked start the desk can hand over.",
  },
  late_grace_minutes: {
    group: "Pickup and return",
    name: "Late grace",
    unit: ["min", "min"],
    help: "Returns this late or less pay no late fee.",
  },
  no_show_after_minutes: {
    group: "Pickup and return",
    name: "No-show after",
    unit: ["min", "min"],
    help: "An uncollected booking is marked a no-show this long after its start.",
  },
  no_show_refund_pct: {
    group: "Pickup and return",
    name: "No-show refund",
    unit: ["%", "%"],
    max: 100,
    help: "Share of the payment given back after a no-show.",
  },
  refund_tiers: {
    group: "Cancelling",
    name: "Cancellation refunds",
    help: "What a rider gets back, by how early they cancel.",
  },
  chat_messages_per_hour: {
    group: "Assistant",
    name: "Questions per hour",
    help: "How many questions one rider can ask the assistant in an hour.",
  },
};
type Tier = { pct: number; min_hours_before: number };
const byHours = (tiers: Tier[]) => [...tiers].sort((a, b) => b.min_hours_before - a.min_hours_before);

function settingText(s: any) {
  const rule = RULES[s.key];
  if (s.key === "refund_tiers")
    return byHours(s.value)
      .map((t) =>
        t.min_hours_before > 0
          ? `${t.pct}% back if cancelled ${t.min_hours_before} h or more before`
          : t.pct
            ? `${t.pct}% after that`
            : "nothing after that",
      )
      .join(", ");
  if (typeof s.value !== "number" || !rule) return JSON.stringify(s.value);
  if (!rule.unit) return String(s.value);
  return rule.unit[0] === "%" ? `${s.value}%` : `${s.value} ${s.value === 1 ? rule.unit[0] : rule.unit[1]}`;
}

function useSave(key: string, onDone: () => void) {
  const [error, setError] = useState<unknown>(null);
  const save = (value: unknown) =>
    api(`/admin/settings/${key}`, { method: "PUT", json: { value } }).then(onDone, setError);
  return [save, error] as const;
}

const SAVED_NOTE = "Takes effect straight away, and goes in the audit log.";

function FormButtons({ bad, onClose }: { bad: boolean; onClose: () => void }) {
  return (
    <div className="flex gap-2">
      <button className="btn btn-pri btn-sm" disabled={bad}>
        Save
      </button>
      <button type="button" className="btn btn-quiet btn-sm" onClick={onClose}>
        Cancel
      </button>
    </div>
  );
}

function NumberForm({ s, rule, onDone, onClose }: { s: any; rule: Rule; onDone: () => void; onClose: () => void }) {
  const [text, setText] = useState(String(s.value));
  const [save, error] = useSave(s.key, onDone);
  const n = Number(text);
  const range = rule.max != null ? `from 0 to ${rule.max}` : "of 0 or more";
  const bad = text.trim() === "" || !Number.isInteger(n) || n < 0 || (rule.max != null && n > rule.max);
  const id = `setting-${s.key}`;
  return (
    <form
      className="mt-3 rounded-[12px] bg-sunk p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!bad) save(n);
      }}
    >
      <label htmlFor={id} className="lbl">
        New value
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2">
          <input
            id={id}
            className="input w-28"
            type="number"
            inputMode="numeric"
            min={0}
            max={rule.max}
            step={1}
            value={text}
            aria-invalid={bad}
            aria-describedby={`${id}-hint`}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
          {rule.unit && <span className="text-ink-2">{n === 1 ? rule.unit[0] : rule.unit[1]}</span>}
        </span>
        <FormButtons bad={bad} onClose={onClose} />
      </div>
      <p id={`${id}-hint`} className={`hint ${bad ? "text-bad" : ""}`}>
        {bad ? `Enter a whole number ${range}.` : SAVED_NOTE}
      </p>
      <ErrorText error={error} />
    </form>
  );
}

function TiersForm({ s, onDone, onClose }: { s: any; onDone: () => void; onClose: () => void }) {
  const [rows, setRows] = useState(() =>
    byHours(s.value).map((t) => ({ pct: String(t.pct), hours: String(t.min_hours_before) })),
  );
  const [save, error] = useSave(s.key, onDone);
  const whole = (v: string, max = Infinity) => v.trim() !== "" && Number.isInteger(+v) && +v >= 0 && +v <= max;
  const bad =
    !rows.every((r) => whole(r.pct, 100) && whole(r.hours)) ||
    rows.some((r, i) => i > 0 && +r.hours >= +rows[i - 1].hours);
  const set = (i: number, field: "pct" | "hours", v: string) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [field]: v } : r)));
  return (
    <form
      className="mt-3 space-y-2.5 rounded-[12px] bg-sunk p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!bad) save(rows.map((r) => ({ pct: +r.pct, min_hours_before: +r.hours })));
      }}
    >
      {rows.map((r, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 text-ink-2">
          <input
            className="input w-20"
            type="number"
            min={0}
            max={100}
            value={r.pct}
            aria-label={`Refund percentage, tier ${i + 1}`}
            onChange={(e) => set(i, "pct", e.target.value)}
          />
          % back
          {i < rows.length - 1 || +r.hours > 0 ? (
            <>
              if cancelled
              <input
                className="input w-20"
                type="number"
                min={0}
                value={r.hours}
                aria-label={`Hours before the start, tier ${i + 1}`}
                onChange={(e) => set(i, "hours", e.target.value)}
              />
              h or more before
            </>
          ) : (
            " after that"
          )}
        </div>
      ))}
      <p className={`hint ${bad ? "text-bad" : ""}`}>
        {bad
          ? "Use whole numbers, percentages up to 100, and fewer hours on each line than the one above."
          : SAVED_NOTE}
      </p>
      <ErrorText error={error} />
      <FormButtons bad={bad} onClose={onClose} />
    </form>
  );
}

/** For a setting this page has no words for: edit the JSON, which has to keep its type. */
function JsonForm({ s, onDone, onClose }: { s: any; onDone: () => void; onClose: () => void }) {
  const [text, setText] = useState(JSON.stringify(s.value, null, 2));
  const [save, error] = useSave(s.key, onDone);
  let parsed: unknown;
  let bad = "";
  try {
    parsed = JSON.parse(text);
    if (typeof parsed !== typeof s.value || Array.isArray(parsed) !== Array.isArray(s.value)) {
      bad = `This setting has to stay ${Array.isArray(s.value) ? "a list" : `a ${typeof s.value}`}.`;
    }
  } catch {
    bad = "That isn't valid JSON yet.";
  }
  const id = `setting-${s.key}`;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!bad) save(parsed);
      }}
      className="mt-3 rounded-[12px] bg-sunk p-4"
    >
      <label className="block">
        <span className="lbl">New value (JSON)</span>
        <textarea
          id={id}
          className="input t min-h-24 font-mono text-[13px]"
          rows={Math.min(10, text.split("\n").length + 1)}
          value={text}
          aria-invalid={!!bad}
          aria-describedby={`${id}-hint`}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <p id={`${id}-hint`} className={`hint ${bad ? "text-bad" : ""}`}>
        {bad || SAVED_NOTE}
      </p>
      <ErrorText error={error} />
      <div className="mt-3">
        <FormButtons bad={!!bad} onClose={onClose} />
      </div>
    </form>
  );
}

function SettingRow({
  s,
  open,
  onToggle,
  onDone,
}: {
  s: any;
  open: boolean;
  onToggle: () => void;
  onDone: () => void;
}) {
  const rule = RULES[s.key];
  const long = s.key === "refund_tiers" || !rule;
  const form =
    s.key === "refund_tiers" ? (
      <TiersForm s={s} onDone={onDone} onClose={onToggle} />
    ) : rule && typeof s.value === "number" ? (
      <NumberForm s={s} rule={rule} onDone={onDone} onClose={onToggle} />
    ) : (
      <JsonForm s={s} onDone={onDone} onClose={onToggle} />
    );
  return (
    <div className="px-3 py-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{rule?.name ?? <span className="t">{s.key}</span>}</div>
          {long && <p className="mt-0.5 text-[15px] text-ink-2">{settingText(s)}</p>}
          {rule && <p className="mt-0.5 text-[13px] text-ink-3">{rule.help}</p>}
        </div>
        {!long && <b className="num pt-px whitespace-nowrap">{settingText(s)}</b>}
        <button className="btn btn-sm btn-quiet -my-1" aria-expanded={open} onClick={onToggle}>
          {open ? "Close" : "Change"}
        </button>
      </div>
      {open && form}
    </div>
  );
}

export function System() {
  const qc = useQueryClient();
  const jobs = useQuery({ queryKey: ["jobs"], queryFn: () => api("/admin/jobs?status=dead") });
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api<any[]>("/admin/settings") });
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const retry = (id: number) => api(`/admin/jobs/${id}/retry`, { method: "POST" }).then(() => jobs.refetch(), setError);
  const failed: any[] = jobs.data?.items ?? [];
  const order = Object.keys(RULES);
  const group = (name: string) =>
    (settings.data ?? [])
      .filter((s) => (RULES[s.key]?.group ?? "Other") === name)
      .sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const panel = (name: string) =>
    group(name).length > 0 && (
      <section key={name} className="panel px-2 pt-3 pb-1">
        <h2 className="px-3 text-[17px]">{name}</h2>
        <div className="divide-y divide-line">
          {group(name).map((s) => (
            <SettingRow
              key={s.key}
              s={s}
              open={open === s.key}
              onToggle={() => setOpen(open === s.key ? null : s.key)}
              onDone={() => {
                setOpen(null);
                qc.invalidateQueries({ queryKey: ["settings"] });
              }}
            />
          ))}
        </div>
      </section>
    );
  return (
    <Page
      title="System"
      sub="The rules the site runs on, and background jobs that failed. A change takes effect straight away."
    >
      <ErrorText error={error || settings.error} />
      {settings.isLoading ? (
        <Skeleton rows={4} className="h-14" />
      ) : (
        // three columns on wide screens; below that the column wrappers dissolve into a two-column grid
        <div className="grid items-start gap-5 lg:grid-cols-2 xl:grid-cols-3">
          <div className="contents xl:flex xl:flex-col xl:gap-5">{panel("Booking")}</div>
          <div className="contents xl:flex xl:flex-col xl:gap-5">
            {panel("Pickup and return")}
            {panel("Assistant")}
          </div>
          <div className="contents xl:flex xl:flex-col xl:gap-5">
            {panel("Cancelling")}
            {panel("Other")}
            <section id="jobs" className="panel p-5">
              <h2 className="text-[17px]">Failed background jobs</h2>
              <p className="mt-1 mb-4 text-sm text-ink-3">
                Emails, refunds and reminders that gave up after their retries.
              </p>
              {jobs.isLoading && <Skeleton rows={2} className="h-16" />}
              {jobs.data && failed.length === 0 && (
                <p className="note note-ok text-sm">
                  <Icon name="check" size={17} />
                  <span>Nothing has failed.</span>
                </p>
              )}
              <div className="space-y-3">
                {failed.map((j) => (
                  <div key={j.id} className="rounded-[12px] border border-line p-4">
                    <div className="flex items-center justify-between gap-3">
                      <span>
                        <b className="font-semibold first-letter:uppercase">{j.kind.replaceAll("_", " ")}</b>{" "}
                        <span className="t text-ink-3">#{j.id}</span>
                      </span>
                      <button className="btn btn-sm" onClick={() => retry(j.id)}>
                        <Icon name="refresh" size={15} />
                        Retry
                      </button>
                    </div>
                    {j.last_error && (
                      <pre className="mt-2 overflow-x-auto rounded-md bg-sunk p-2.5 text-[12px] whitespace-pre-wrap text-ink-2">
                        {j.last_error.slice(-300)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </Page>
  );
}

// ---- help

const DOC_GROUPS: [string, string][] = [
  ["policy", "Rules and policies"],
  ["manual", "Vehicle guides"],
  ["riding", "Riding tips"],
  ["route", "Routes around Ranchi"],
  ["station", "Desks"],
  ["repair", "Repairs and breakdowns"],
  ["error_codes", "Error codes"],
];

export function HelpIndex() {
  const docs = useQuery({
    queryKey: ["docs"],
    queryFn: () => api<{ slug: string; title: string; doc_type: string }[]>("/docs"),
  });
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = (docs.data ?? []).filter((d) => !needle || d.title.toLowerCase().includes(needle));
  const known = DOC_GROUPS.map(([t]) => t);
  const groups: [string, typeof shown][] = [
    ...DOC_GROUPS.map(([type, name]) => [name, shown.filter((d) => d.doc_type === type)] as [string, typeof shown]),
    ["Other", shown.filter((d) => !known.includes(d.doc_type))],
  ].filter(([, list]) => list.length) as [string, typeof shown][];
  return (
    <Page
      title="Help"
      sub="Rules, vehicle guides and routes. The chat assistant answers from these same pages."
      actions={
        <div className="w-full sm:w-80">
          <SearchBox value={q} onChange={setQ} label="Search help" placeholder="Search help, like “late fee”" />
        </div>
      }
    >
      <ErrorText error={docs.error} />
      {docs.isLoading && <Skeleton rows={6} className="h-11" />}
      {docs.data && groups.length === 0 && (
        <Empty icon="search" title={`Nothing called “${q}”`}>
          Try a shorter word, or ask the assistant.
        </Empty>
      )}
      <div className="gap-x-8 md:columns-2 xl:columns-3">
        {groups.map(([name, list]) => (
          <section key={name} className="mb-5 min-w-0 break-inside-avoid">
            <h2 className="mb-1 px-3.5 text-[15px]">{name}</h2>
            <div className="rows">
              {list.map((d) => (
                <Link key={d.slug} to={`/help/${d.slug}`} className="grid-cols-[1fr_auto]">
                  <span className="font-medium">{d.title}</span>
                  <Icon name="arrow-right" size={16} className="text-ink-3" />
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Page>
  );
}

export function HelpPage() {
  const { slug } = useParams();
  const doc = useQuery({ queryKey: ["doc", slug], queryFn: () => api(`/docs/${slug}`) });
  useEffect(() => {
    if (doc.data && location.hash)
      document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }, [doc.data]);
  if (!doc.data) return doc.isLoading ? <Skeleton rows={4} className="h-24" /> : <ErrorText error={doc.error} />;
  const route = doc.data.route_geojson?.coordinates.map(flip);
  const sections: any[] = doc.data.sections;
  const headed = sections.filter((s) => s.section_no !== "0");
  return (
    <section>
      <Link
        to="/help"
        className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 no-underline hover:text-ink"
      >
        <Icon name="arrow-left" size={16} />
        All help
      </Link>
      <h1 className="mb-6 max-w-[30ch]">{doc.data.title}</h1>
      <div className={`grid items-start gap-10 ${headed.length > 3 ? "lg:grid-cols-[minmax(0,70ch)_240px]" : ""}`}>
        <article className="min-w-0 space-y-8">
          {route && (
            <BaseMap center={route[0]} zoom={14} height="h-72">
              <PathLine coords={route} />
            </BaseMap>
          )}
          {sections.map((s) => (
            <section key={s.anchor} id={s.anchor} className="scroll-mt-24 rounded-[12px] target:bg-sel-soft target:p-4">
              {s.section_no !== "0" && (
                <h2 className="mb-2.5">
                  <span className="mr-2 font-mono text-[15px] text-ink-3">§{s.section_no}</span>
                  {s.heading}
                </h2>
              )}
              <div className="space-y-3 text-[16px] leading-relaxed text-ink-2 [&_a]:font-semibold [&_a]:text-ink [&_a]:underline [&_blockquote]:rounded-r-[10px] [&_blockquote]:border-l-4 [&_blockquote]:border-sel [&_blockquote]:bg-sel-soft [&_blockquote]:px-4 [&_blockquote]:py-2 [&_code]:rounded [&_code]:bg-sunk [&_code]:px-1 [&_code]:font-mono [&_code]:text-[14px] [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:text-ink [&_table]:w-full [&_td]:border-b [&_td]:border-line [&_td]:py-2 [&_td]:pr-3 [&_th]:border-b [&_th]:border-line-2 [&_th]:py-2 [&_th]:pr-3 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-5">
                <Markdown>{s.body}</Markdown>
              </div>
            </section>
          ))}
        </article>
        {headed.length > 3 && (
          <nav aria-label="On this page" className="sticky top-24 hidden lg:block">
            <h2 className="mb-2 text-[13px] font-semibold text-ink-3">On this page</h2>
            <ol className="space-y-1 border-l-2 border-line text-sm">
              {headed.map((s) => (
                <li key={s.anchor}>
                  <a
                    href={`#${s.anchor}`}
                    className="-ml-0.5 block border-l-2 border-transparent py-1 pl-3 text-ink-2 no-underline hover:border-ink hover:text-ink"
                  >
                    {s.heading}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        )}
      </div>
    </section>
  );
}
