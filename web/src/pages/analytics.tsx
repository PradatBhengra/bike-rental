import { useQuery } from "@tanstack/react-query";
import { useState, type ReactElement, type ReactNode } from "react";
import { Link } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api, hour, money } from "../api";
import { Empty, ErrorText, Icon, Page, Seg, Skeleton, Updated } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 18 }, (_, i) => i + 5); // desks open roughly 5 am to 10 pm
const rupees = (paise: number) => Math.round(paise / 100);
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const axisRupees = (n: number) => `₹${compact.format(n)}`;
const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00+05:30`).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  });
const hourName = (h: number) => hour(`${h}:00`);
const AXIS = { fontSize: 12, tickLine: false, axisLine: false } as const;
const MARK = "var(--color-act)"; // ink in light mode, gold in dark: one series needs no other colour

/** The hover card for every chart: what the mark is, then its value, in text colours. */
function Tip({ active, payload, title, value }: any) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="tip">
      <div className="text-ink-3">{title(row)}</div>
      <b className="num">{value(row)}</b>
    </div>
  );
}

/** A chart with a Chart / Table switch; the table carries the same numbers for screen readers and for copying. */
function ChartCard({
  title,
  sub,
  controls,
  head,
  rows,
  height = "h-64",
  loading = false,
  children,
}: {
  title: string;
  sub?: ReactNode;
  controls?: ReactNode;
  head: string[];
  rows: (string | number)[][];
  height?: string;
  loading?: boolean;
  children: ReactElement;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <section className="panel min-w-0 p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px]">{title}</h2>
          {sub && <p className="mt-0.5 text-sm text-ink-3">{sub}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {controls}
          <Seg
            label={`${title}: show as`}
            value={view}
            options={[
              ["chart", "Chart"],
              ["table", "Table"],
            ]}
            onChange={setView}
          />
        </div>
      </div>
      {loading ? (
        <div className={`skeleton ${height}`} aria-busy="true" aria-label="Loading" />
      ) : rows.length === 0 ? (
        <p className={`grid place-items-center text-sm text-ink-3 ${height}`}>Nothing to show for this period yet.</p>
      ) : view === "chart" ? (
        <div className={height} aria-hidden="true">
          <ResponsiveContainer>{children}</ResponsiveContainer>
        </div>
      ) : (
        <div className={`overflow-auto ${height}`}>
          <table className="board">
            <thead>
              <tr>
                {head.map((h, i) => (
                  <th key={h} className={i ? "r" : ""}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j} className={j ? "r num" : ""}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Columns({
  data,
  x,
  y,
  title,
  value,
  tick,
  money: isMoney = false,
  average,
}: {
  data: any[];
  x: string;
  y: string;
  title: (row: any) => string;
  value: (row: any) => string;
  tick?: (v: any) => string;
  money?: boolean;
  average?: { at: number; label: string };
}) {
  return (
    <BarChart data={data} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
      <CartesianGrid vertical={false} />
      <XAxis dataKey={x} {...AXIS} tickFormatter={tick} interval="preserveStartEnd" />
      <YAxis {...AXIS} allowDecimals={false} tickFormatter={isMoney ? axisRupees : undefined} width={48} />
      <Tooltip cursor={{ fill: "var(--color-sunk)" }} content={(p) => <Tip {...p} title={title} value={value} />} />
      <Bar dataKey={y} fill={MARK} radius={[4, 4, 0, 0]} maxBarSize={28} />
      {average && (
        <ReferenceLine
          y={average.at}
          stroke="var(--color-ink-3)"
          strokeDasharray="5 4"
          ifOverflow="extendDomain"
          label={({ viewBox }: any) => (
            // haloed in the card colour so it stays readable where it crosses a bar
            <text
              x={viewBox.x + viewBox.width - 4}
              y={viewBox.y - 6}
              textAnchor="end"
              fontSize={12}
              fontWeight={600}
              fill="var(--color-ink-2)"
              stroke="var(--color-surface)"
              strokeWidth={4}
              paintOrder="stroke"
            >
              {average.label}
            </text>
          )}
        />
      )}
    </BarChart>
  );
}

// ---- the rider's spending

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function PeriodSeg({ value, onChange }: { value: "week" | "month"; onChange: (v: "week" | "month") => void }) {
  return (
    <Seg
      label="Spending per"
      value={value}
      options={[
        ["week", "Week"],
        ["month", "Month"],
      ]}
      onChange={onChange}
    />
  );
}

export function MyAnalytics() {
  const [groupBy, setGroupBy] = useState<"bike_type" | "station">("bike_type");
  const [period, setPeriod] = useState<"week" | "month">("week");
  const summary = useQuery({ queryKey: ["summary"], queryFn: () => api("/me/analytics/summary") });
  const weeks = useQuery({
    queryKey: ["spend", "week"],
    queryFn: () => api<any[]>("/me/analytics/spend?group_by=week"),
  });
  const months = useQuery({
    queryKey: ["spend", "month"],
    queryFn: () => api<any[]>("/me/analytics/spend?group_by=month"),
    enabled: period === "month",
  });
  const groups = useQuery({
    queryKey: ["spend", groupBy],
    queryFn: () => api<any[]>(`/me/analytics/spend?group_by=${groupBy}`),
  });
  const habits = useQuery({ queryKey: ["habits"], queryFn: () => api("/me/analytics/habits") });
  const fees = useQuery({ queryKey: ["fees"], queryFn: () => api("/me/analytics/fees") });
  const s = summary.data;

  if (summary.isLoading) return <Skeleton rows={3} className="h-32" />;
  if (!s) return <ErrorText error={summary.error} />;
  if (!s.rides) {
    return (
      <Page title="My spending">
        <Empty
          icon="chart"
          title="No rides yet"
          action={
            <Link to="/" className="btn btn-pri">
              Book a ride
            </Link>
          }
        >
          Your spending, distances and favourite desks show up here after your first ride.
        </Empty>
      </Page>
    );
  }
  const monthRows = (months.data ?? []).map((m) => ({ ...m, rupees: rupees(m.amount_paise) }));
  const weekRows = (weeks.data ?? []).map((w) => ({ ...w, rupees: rupees(w.amount_paise) }));
  // every week counts, ride or not: the API sends quiet weeks as zero
  const weekly = weekRows.length ? weekRows.reduce((n, w) => n + w.amount_paise, 0) / weekRows.length : null;
  const groupRows = (groups.data ?? []).map((g) => ({ ...g, rupees: rupees(g.amount_paise) }));
  const byHour = habits.data?.by_hour ?? [];
  const byDay = (habits.data?.by_weekday ?? []).map((d: any) => ({ ...d, day: DAYS[d.weekday - 1] }));
  const unpaid = fees.data?.unpaid_dues_paise ?? 0;
  return (
    <Page title="My spending">
      <p className="-mt-2 mb-6 max-w-[70ch] text-[17px] text-ink-2">
        <b className="text-ink">{s.rides}</b> {s.rides === 1 ? "ride" : "rides"} and{" "}
        <b className="text-ink">{Math.round(s.ride_minutes / 60)} hours</b> on the road, for{" "}
        <b className="text-ink">{money(s.net_spend_paise)}</b>
        {s.refund_paise > 0 && ` after ${money(s.refund_paise)} in refunds`}. {money(s.this_month_paise)} this month,{" "}
        {money(s.last_month_paise)} last month
        {weekly != null && (
          <>
            , and <b className="text-ink">{money(Math.round(weekly / 100) * 100)} a week</b> on average over the last 12
            weeks
          </>
        )}
        .
      </p>
      <dl className="panel cells mb-6 grid-cols-2 p-5 md:grid-cols-3 lg:grid-cols-6">
        <div className="cell">
          <small>Distance</small>
          <b className="num">{(s.distance_m / 1000).toFixed(1)} km</b>
        </div>
        <div className="cell">
          <small>Average ride</small>
          <b className="num">{s.avg_ride_minutes} min</b>
        </div>
        <div className="cell">
          <small>Longest ride</small>
          <b className="num">{s.longest_ride_minutes ?? 0} min</b>
        </div>
        <div className="cell">
          <small>Favourite desk</small>
          <b>{s.favourite_station ?? "–"}</b>
        </div>
        <div className="cell">
          <small>Favourite vehicle</small>
          <b>{s.favourite_bike_type ?? "–"}</b>
        </div>
        <div className="cell">
          <small>Late fees</small>
          <b className="num">{money(s.late_fee_paise)}</b>
          {unpaid > 0 ? (
            <Link to="/me/dues" className="duelink mt-0.5 block text-[13px]">
              {money(unpaid)} unpaid
            </Link>
          ) : (
            <span className="mt-0.5 block text-[13px] text-ink-3">All paid</span>
          )}
        </div>
      </dl>
      <div className="grid gap-5 lg:grid-cols-2">
        {period === "week" ? (
          <ChartCard
            title="Spend by week"
            sub={weekly != null && `${money(Math.round(weekly / 100) * 100)} a week on average, last 12 weeks`}
            controls={<PeriodSeg value={period} onChange={setPeriod} />}
            loading={weeks.isLoading}
            head={["Week of", "Spent", "Rides"]}
            rows={weekRows.map((w) => [shortDay(w.label), money(w.amount_paise), w.rides])}
          >
            <Columns
              data={weekRows}
              x="label"
              y="rupees"
              money
              tick={shortDay}
              title={(r) => `Week of ${shortDay(r.label)}`}
              value={(r) => `${money(r.amount_paise)} · ${r.rides} ${r.rides === 1 ? "ride" : "rides"}`}
              average={weekly != null ? { at: rupees(weekly), label: "Average" } : undefined}
            />
          </ChartCard>
        ) : (
          <ChartCard
            title="Spend by month"
            sub="Last 12 months"
            controls={<PeriodSeg value={period} onChange={setPeriod} />}
            loading={months.isLoading}
            head={["Month", "Spent"]}
            rows={monthRows.map((m) => [m.label, money(m.amount_paise)])}
          >
            <Columns
              data={monthRows}
              x="label"
              y="rupees"
              money
              title={(r) => r.label}
              value={(r) => money(r.amount_paise)}
            />
          </ChartCard>
        )}
        <ChartCard
          title={groupBy === "bike_type" ? "Spend by vehicle" : "Spend by desk"}
          controls={
            <Seg
              label="Group spending by"
              value={groupBy}
              options={[
                ["bike_type", "Vehicle"],
                ["station", "Desk"],
              ]}
              onChange={setGroupBy}
            />
          }
          loading={groups.isLoading}
          head={[groupBy === "bike_type" ? "Vehicle" : "Desk", "Spent"]}
          rows={groupRows.map((g) => [g.label, money(g.amount_paise)])}
        >
          <BarChart layout="vertical" data={groupRows} margin={{ top: 0, right: 8, left: 0, bottom: 0 }}>
            <XAxis type="number" {...AXIS} tickFormatter={axisRupees} />
            <YAxis type="category" dataKey="label" {...AXIS} width={130} />
            <Tooltip
              cursor={{ fill: "var(--color-sunk)" }}
              content={(p) => <Tip {...p} title={(r: any) => r.label} value={(r: any) => money(r.amount_paise)} />}
            />
            <Bar dataKey="rupees" fill={MARK} radius={[0, 4, 4, 0]} maxBarSize={22} />
          </BarChart>
        </ChartCard>
        <ChartCard
          title="When you start rides"
          loading={habits.isLoading}
          head={["Hour", "Rides"]}
          rows={byHour.filter((h: any) => h.rides).map((h: any) => [hourName(h.hour), h.rides])}
        >
          <Columns
            data={byHour}
            x="hour"
            y="rides"
            tick={hourName}
            title={(r) => `From ${hourName(r.hour)}`}
            value={(r) => `${r.rides} ${r.rides === 1 ? "ride" : "rides"}`}
          />
        </ChartCard>
        <ChartCard
          title="Rides by weekday"
          loading={habits.isLoading}
          head={["Day", "Rides"]}
          rows={byDay.map((d: any) => [d.day, d.rides])}
        >
          <Columns
            data={byDay}
            x="day"
            y="rides"
            title={(r) => r.day}
            value={(r) => `${r.rides} ${r.rides === 1 ? "ride" : "rides"}`}
          />
        </ChartCard>
      </div>
      {fees.data && (fees.data.fees.length > 0 || fees.data.refunds.length > 0) && (
        <details className="group panel mt-6">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-panel px-5 py-4 hover:bg-sunk [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <b className="text-[17px]">Fees and refunds</b>
              <span className="block text-sm text-ink-3">
                {[
                  fees.data.fees.length && plural(fees.data.fees.length, "fee"),
                  fees.data.refunds.length && plural(fees.data.refunds.length, "refund"),
                ]
                  .filter(Boolean)
                  .join(" and ")}{" "}
                in the last 12 months
              </span>
            </span>
            <span className="text-sm font-semibold text-ink-2 group-open:hidden">Show</span>
            <span className="hidden text-sm font-semibold text-ink-2 group-open:inline">Hide</span>
            <Icon name="chevron-down" size={18} className="text-ink-3 transition-transform group-open:rotate-180" />
          </summary>
          <div className="rc border-t border-line px-5 pt-2 pb-4">
            {fees.data.fees.map((f: any) => (
              <div key={`f${f.id}`} className="rl">
                <span className="first-letter:uppercase">
                  {f.description}
                  {f.status === "due" && <span className="ml-2 text-[13px] font-semibold text-ember">unpaid</span>}
                </span>
                <span>{money(f.amount_paise)}</span>
              </div>
            ))}
            {fees.data.refunds.map((r: any, i: number) => (
              <div key={`r${i}`} className="rl">
                <span>
                  Refund for <span className="t">{r.booking_code}</span>
                  {r.reason && <span className="text-ink-3"> · {r.reason}</span>}
                </span>
                <span className="text-ok">−{money(r.amount_paise)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </Page>
  );
}

// ---- the admin's day

/** Pickups by weekday and hour as one saffron hue mixed into the page: more pickups, deeper colour. */
function PeakHours({ data }: { data: any[] }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [at, setAt] = useState<[number, number] | null>(null);
  const count = (d: number, h: number) => data.find((p) => p.day_of_week === d && p.hour === h)?.pickups ?? 0;
  const max = Math.max(1, ...data.map((p) => p.pickups));
  const shade = (n: number) =>
    n
      ? `color-mix(in oklab, var(--color-sel) ${Math.round(15 + (85 * n) / max)}%, var(--color-sunk))`
      : "var(--color-sunk)";
  return (
    <section className="panel min-w-0 p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px]">Busiest hours</h2>
          <p className="mt-0.5 text-sm text-ink-3">Pickups by weekday and hour, all time.</p>
        </div>
        <Seg
          label="Busiest hours: show as"
          value={view}
          options={[
            ["chart", "Chart"],
            ["table", "Table"],
          ]}
          onChange={setView}
        />
      </div>
      {view === "chart" ? (
        <>
          <p className="mb-2 h-5 text-sm" aria-hidden="true">
            {at ? (
              <>
                <b>
                  {DAYS[at[0] - 1]} {hourName(at[1])}
                </b>{" "}
                <span className="text-ink-2">· {count(at[0], at[1])} pickups</span>
              </>
            ) : (
              <span className="text-ink-3">Point at a square to see its count.</span>
            )}
          </p>
          <div className="overflow-x-auto" aria-hidden="true">
            <div
              className="grid min-w-[560px] grid-cols-[36px_repeat(18,minmax(0,1fr))] gap-[3px]"
              onMouseLeave={() => setAt(null)}
            >
              {DAYS.map((name, i) => (
                <div key={name} className="contents">
                  <span className="self-center text-[12px] text-ink-3">{name}</span>
                  {HOURS.map((h) => (
                    <span
                      key={h}
                      className={`h-7 rounded-[4px] ${at?.[0] === i + 1 && at?.[1] === h ? "ring-2 ring-ink" : ""}`}
                      style={{ background: shade(count(i + 1, h)) }}
                      onMouseEnter={() => setAt([i + 1, h])}
                    />
                  ))}
                </div>
              ))}
              <span />
              {HOURS.map((h) => (
                <span key={h} className="text-center text-[11px] text-ink-3">
                  {h % 3 === 0 ? hourName(h).replace(" ", "") : ""}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-[12px] text-ink-3" aria-hidden="true">
            Fewer
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <i key={f} className="h-3 w-5 rounded-[3px]" style={{ background: shade(f * max) }} />
            ))}
            More · busiest hour {max} pickups
          </div>
        </>
      ) : (
        <div className="overflow-x-auto">
          <table className="board min-w-[760px] text-[13px]">
            <thead>
              <tr>
                <th>Day</th>
                {HOURS.map((h) => (
                  <th key={h} className="r">
                    {hourName(h).replace(" ", "")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((name, i) => (
                <tr key={name}>
                  <td>{name}</td>
                  {HOURS.map((h) => (
                    <td key={h} className="r num">
                      {count(i + 1, h) || ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AdminDashboard() {
  const [days, setDays] = useState(30);
  const overview = useQuery({
    queryKey: ["overview"],
    queryFn: () => api("/admin/analytics/overview"),
    refetchInterval: 60000,
  });
  const revenue = useQuery({
    queryKey: ["revenue", days],
    queryFn: () => api<any[]>(`/admin/analytics/revenue?days=${days}`),
  });
  const stations = useQuery({
    queryKey: ["station-report", days],
    queryFn: () => api<any[]>(`/admin/analytics/stations?days=${days}`),
  });
  const peak = useQuery({ queryKey: ["peak"], queryFn: () => api<any[]>("/admin/analytics/peak-hours") });
  const o = overview.data;
  const revenueRows = (revenue.data ?? []).map((d) => ({ ...d, rupees: rupees(d.revenue_paise) }));
  const total = revenueRows.reduce((n, d) => n + d.revenue_paise, 0);

  return (
    <Page
      title="Today"
      actions={
        <Seg
          label="Period for the charts"
          value={days}
          options={[7, 30, 90].map((d) => [d, `${d} days`] as [number, string])}
          onChange={setDays}
        />
      }
    >
      {overview.isLoading && <Skeleton rows={1} className="h-16" />}
      <ErrorText error={overview.error} />
      {o && (
        <div className="-mt-2 mb-6 space-y-3">
          <p className="max-w-[78ch] text-[17px] text-ink-2">
            <b className="text-ink">{o.rides_now}</b> {o.rides_now === 1 ? "ride is" : "rides are"} out now
            {o.overdue_now > 0 && (
              <>
                ,{" "}
                <Link to="/admin/bookings?filter=late" className="font-semibold text-ember">
                  {o.overdue_now} late
                </Link>
              </>
            )}
            . <b className="text-ink">{o.pickups_today}</b> pickups today and{" "}
            <b className="text-ink">{money(o.revenue_30d_paise)}</b> taken in the last 30 days.{" "}
            {o.bikes - o.bikes_in_maintenance} of {o.bikes} vehicles can be rented
            {o.bikes_in_maintenance > 0 && `; ${o.bikes_in_maintenance} in maintenance`}.{" "}
            <Updated at={overview.dataUpdatedAt} />
          </p>
          {o.dead_jobs > 0 && (
            <p className="note note-bad text-sm">
              <Icon name="alert" size={17} />
              <span>
                {o.dead_jobs} background {o.dead_jobs === 1 ? "job" : "jobs"} failed for good (emails, refunds or
                reminders).{" "}
                <Link to="/admin/system" className="link text-inherit">
                  Review and retry
                </Link>
              </span>
            </p>
          )}
        </div>
      )}

      <div className="space-y-5">
        <ChartCard
          title="Net revenue per day"
          loading={revenue.isLoading}
          sub={revenue.data ? `${money(total)} over the last ${days} days, after refunds.` : undefined}
          head={["Day", "Net revenue"]}
          rows={revenueRows.map((d) => [shortDay(d.day), money(d.revenue_paise)])}
          height="h-72"
        >
          <LineChart data={revenueRows} margin={{ top: 8, right: 8, left: -4, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="day" {...AXIS} tickFormatter={shortDay} minTickGap={24} />
            <YAxis {...AXIS} tickFormatter={axisRupees} width={52} />
            <Tooltip
              cursor={{ stroke: "var(--color-line-2)", strokeWidth: 1 }}
              content={(p) => (
                <Tip {...p} title={(r: any) => shortDay(r.day)} value={(r: any) => money(r.revenue_paise)} />
              )}
            />
            <Line
              dataKey="rupees"
              stroke={MARK}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5, fill: MARK, stroke: "var(--color-surface)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ChartCard>

        <section className="panel overflow-x-auto px-2 pt-3 pb-1">
          <h2 className="mb-2 px-3 text-[17px]">Desks, last {days} days</h2>
          {stations.isLoading && <Skeleton rows={4} className="h-10" />}
          <table className="board min-w-[760px]">
            <thead>
              <tr>
                <th>Desk</th>
                <th className="r">Vehicles</th>
                <th className="r">Pickups</th>
                <th className="r">Revenue</th>
                <th className="r">In use</th>
                <th className="r">No-shows</th>
                <th className="r">Late returns</th>
                <th className="r">Cancelled</th>
              </tr>
            </thead>
            <tbody>
              {stations.data?.map((s) => (
                <tr key={s.station_id}>
                  <td className="font-semibold">{s.name}</td>
                  <td className="r num">{s.bikes}</td>
                  <td className="r num">{s.pickups}</td>
                  <td className="r num">{money(s.revenue_paise)}</td>
                  <td className="r num">{s.utilisation_pct ?? 0}%</td>
                  <td className="r num">{s.no_show_pct ?? 0}%</td>
                  <td className={`r num ${(s.late_return_pct ?? 0) >= 20 ? "font-semibold text-ember" : ""}`}>
                    {s.late_return_pct ?? 0}%
                  </td>
                  <td className="r num">{s.cancellations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {peak.isLoading ? <Skeleton rows={1} className="h-64" /> : <PeakHours data={peak.data ?? []} />}
      </div>
    </Page>
  );
}
