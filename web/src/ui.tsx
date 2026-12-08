import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { api, ApiError, money, when, type S } from "./api";
import { useAuth } from "./auth";
import { ChatPanel } from "./chat";

/** Inner SVG of each icon, copied from Lucide (ISC licence) and, for motorbike and moped, Tabler (MIT licence).
 * Static strings from this file only: Icon renders them as markup, so never put user input here. */
export const ICONS: Record<string, string> = {
  search: "<path d='m21 21-4.34-4.34' /> <circle cx='11' cy='11' r='8' />",
  calendar:
    "<path d='M8 2v4' /> <path d='M16 2v4' /> <rect width='18' height='18' x='3' y='4' rx='2' /> <path d='M3 10h18' /> <path d='M8 14h.01' /> <path d='M12 14h.01' /> <path d='M16 14h.01' /> <path d='M8 18h.01' /> <path d='M12 18h.01' /> <path d='M16 18h.01' />",
  chart: "<path d='M3 3v16a2 2 0 0 0 2 2h16' /> <path d='M18 17V9' /> <path d='M13 17V5' /> <path d='M8 17v-3' />",
  wallet:
    "<path d='M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1' /> <path d='M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4' />",
  help: "<circle cx='12' cy='12' r='10' /> <path d='M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' /> <path d='M12 17h.01' />",
  chat: "<path d='M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719' />",
  desk: "<rect width='8' height='4' x='8' y='2' rx='1' ry='1' /> <path d='M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' /> <path d='M12 11h4' /> <path d='M12 16h4' /> <path d='M8 11h.01' /> <path d='M8 16h.01' />",
  map: "<path d='M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z' /> <path d='M15 5.764v15' /> <path d='M9 3.236v15' />",
  home: "<path d='M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' /> <path d='M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' />",
  users:
    "<path d='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' /> <path d='M16 3.128a4 4 0 0 1 0 7.744' /> <path d='M22 21v-2a4 4 0 0 0-3-3.87' /> <circle cx='9' cy='7' r='4' />",
  doc: "<path d='M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' /> <path d='M14 2v4a2 2 0 0 0 2 2h4' /> <path d='M10 9H8' /> <path d='M16 13H8' /> <path d='M16 17H8' />",
  flag: "<path d='M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528' />",
  gear: "<path d='M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915' /> <circle cx='12' cy='12' r='3' />",
  user: "<path d='M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' /> <circle cx='12' cy='7' r='4' />",
  menu: "<path d='M4 5h16' /> <path d='M4 12h16' /> <path d='M4 19h16' />",
  close: "<path d='M18 6 6 18' /> <path d='m6 6 12 12' />",
  logout: "<path d='m16 17 5-5-5-5' /> <path d='M21 12H9' /> <path d='M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' />",
  sun: "<circle cx='12' cy='12' r='4' /> <path d='M12 2v2' /> <path d='M12 20v2' /> <path d='m4.93 4.93 1.41 1.41' /> <path d='m17.66 17.66 1.41 1.41' /> <path d='M2 12h2' /> <path d='M20 12h2' /> <path d='m6.34 17.66-1.41 1.41' /> <path d='m19.07 4.93-1.41 1.41' />",
  moon: "<path d='M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401' />",
  "arrow-right": "<path d='M5 12h14' /> <path d='m12 5 7 7-7 7' />",
  "chevron-down": "<path d='m6 9 6 6 6-6' />",
  check: "<path d='M20 6 9 17l-5-5' />",
  clock: "<path d='M12 6v6l4 2' /> <circle cx='12' cy='12' r='10' />",
  navigation: "<polygon points='3 11 22 2 13 21 11 13 3 11' />",
  download: "<path d='M12 15V3' /> <path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' /> <path d='m7 10 5 5 5-5' />",
  "calendar-plus":
    "<path d='M16 19h6' /> <path d='M16 2v4' /> <path d='M19 16v6' /> <path d='M21 12.598V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.5' /> <path d='M3 10h18' /> <path d='M8 2v4' />",
  "credit-card": "<rect width='20' height='14' x='2' y='5' rx='2' /> <line x1='2' x2='22' y1='10' y2='10' />",
  pin: "<path d='M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0' /> <circle cx='12' cy='10' r='3' />",
  locate:
    "<line x1='2' x2='5' y1='12' y2='12' /> <line x1='19' x2='22' y1='12' y2='12' /> <line x1='12' x2='12' y1='2' y2='5' /> <line x1='12' x2='12' y1='19' y2='22' /> <circle cx='12' cy='12' r='7' /> <circle cx='12' cy='12' r='3' />",
  shield:
    "<path d='M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' /> <path d='m9 12 2 2 4-4' />",
  refresh:
    "<path d='M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' /> <path d='M21 3v5h-5' /> <path d='M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' /> <path d='M8 16H3v5' />",
  upload: "<path d='M12 3v12' /> <path d='m17 8-5-5-5 5' /> <path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' />",
  "arrow-left": "<path d='m12 19-7-7 7-7' /> <path d='M19 12H5' />",
  alert:
    "<path d='m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' /> <path d='M12 9v4' /> <path d='M12 17h.01' />",
  offline:
    "<path d='M12 20h.01' /> <path d='M8.5 16.429a5 5 0 0 1 7 0' /> <path d='M5 12.859a10 10 0 0 1 5.17-2.69' /> <path d='M19 12.859a10 10 0 0 0-2.007-1.523' /> <path d='M2 8.82a15 15 0 0 1 4.177-2.643' /> <path d='M22 8.82a15 15 0 0 0-11.288-3.764' /> <path d='m2 2 20 20' />",
  table:
    "<path d='M12 3v18' /> <rect width='18' height='18' x='3' y='3' rx='2' /> <path d='M3 9h18' /> <path d='M3 15h18' />",
  info: "<circle cx='12' cy='12' r='10' /> <path d='M12 16v-4' /> <path d='M12 8h.01' />",
  plus: "<path d='M5 12h14' /> <path d='M12 5v14' />",
  motorbike:
    "<path d='M2 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0' /> <path d='M16 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0' /> <path d='M7.5 14h5l4 -4h-10.5m1.5 4l4 -4' /> <path d='M13 6h2l1.5 3l2 4' />",
  moped:
    "<path d='M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0' /> <path d='M5 16v1a2 2 0 0 0 4 0v-5h-3a3 3 0 0 0 -3 3v1h10a6 6 0 0 1 5 -4v-5a2 2 0 0 0 -2 -2h-1' /> <path d='M6 9l3 0' />",
};

export function Icon({ name, className = "h-5 w-5", size }: { name: string; className?: string; size?: number }) {
  return (
    <svg
      className={size ? undefined : className}
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      aria-hidden="true"
      style={size ? { flex: "none" } : undefined}
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }}
    />
  );
}

/** The glyph for a vehicle category: moped for scooters, motorbike for the rest. */
export const vehicleIcon = (category?: string) =>
  category === "scooter" || category === "electric" ? "moped" : "motorbike";

type NavItem = [to: string, label: string, icon: string];

export const NAV: Record<string, NavItem[]> = {
  customer: [
    ["/", "Book", "search"],
    ["/bookings", "My bookings", "calendar"],
    ["/me/analytics", "Spending", "chart"],
    ["/help", "Help", "help"],
  ],
  staff: [
    ["/staff", "Desk", "desk"],
    ["/staff/bikes", "Station vehicles", "motorbike"],
    ["/admin/map", "Live map", "map"],
    ["/help", "Help", "help"],
  ],
  admin: [
    ["/admin", "Today", "home"],
    ["/admin/map", "Live map", "map"],
    ["/admin/bookings", "Bookings", "calendar"],
    ["/admin/users", "Users", "users"],
    ["/admin/documents", "Help documents", "doc"],
    ["/admin/chat-review", "Chat review", "flag"],
    ["/admin/system", "System", "gear"],
  ],
};

/** The thumb-reach bar on phones. Admin has too many sections for one, so it uses only the menu. */
export const TABS: Record<string, NavItem[]> = {
  customer: [
    ["/", "Book", "search"],
    ["/bookings", "Bookings", "calendar"],
    ["/help", "Help", "help"],
    ["/me", "Account", "user"],
  ],
  staff: [
    ["/staff", "Desk", "desk"],
    ["/staff/bikes", "Vehicles", "motorbike"],
    ["/admin/map", "Map", "map"],
    ["/me", "Account", "user"],
  ],
};

/** "Book" stays lit through the whole booking flow, not only on its first step. */
export const isOn = (to: string, path: string) =>
  to === "/"
    ? path === "/" || path.startsWith("/book/")
    : // "/admin" and "/staff" are home pages with their siblings below them, so they light only on themselves
      path === to || (to !== "/admin" && to !== "/staff" && path.startsWith(`${to}/`));

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/** A ticket with a perforation: the mark of a company whose product is a pass to show at a desk. */
function Brand({ label = true }: { label?: boolean }) {
  return (
    <Link
      to="/"
      className="flex shrink-0 items-center gap-2.5 rounded-lg text-[19px] font-extrabold tracking-[-0.025em] whitespace-nowrap no-underline"
      aria-label="Saal Bikes, home"
    >
      <svg width="24" height="17" viewBox="0 0 24 17" aria-hidden="true">
        <path
          d="M3 1h18a2 2 0 0 1 2 2v3.2a2.3 2.3 0 0 0 0 4.6V14a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2v-3.2a2.3 2.3 0 0 0 0-4.6V3a2 2 0 0 1 2-2z"
          fill="var(--color-sel)"
        />
        <path d="M16 3.5v10" stroke="var(--color-page)" strokeWidth="1.6" strokeDasharray="1.6 1.8" />
      </svg>
      {label && <span>Saal Bikes</span>}
    </Link>
  );
}

function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full border border-line-2 bg-sunk font-bold ${small ? "h-7 w-7 text-[11px]" : "h-8 w-8 text-xs"}`}
    >
      {initials(name)}
    </span>
  );
}

/** Flips data-theme on <html> and remembers the choice; index.html applies it before first paint. */
function ThemeToggle({ label = false }: { label?: boolean }) {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const flip = () => {
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // private mode: the theme still switches, it just isn't remembered
    }
    setDark(!dark);
  };
  const name = dark ? "Switch to light theme" : "Switch to dark theme";
  return label ? (
    <button onClick={flip} className="btn btn-quiet btn-sm justify-start px-2.5">
      <Icon name={dark ? "sun" : "moon"} size={18} />
      {dark ? "Light theme" : "Dark theme"}
    </button>
  ) : (
    <button onClick={flip} aria-label={name} title={name} className="iconbtn">
      <Icon name={dark ? "sun" : "moon"} size={19} />
    </button>
  );
}

function SideLink({ item: [to, label, icon], path }: { item: NavItem; path: string }) {
  const on = isOn(to, path);
  return (
    <Link
      to={to}
      aria-current={on ? "page" : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-[9px] px-3 no-underline transition-colors hover:bg-sunk ${on ? "font-bold text-ink" : "font-[550] text-ink-2"}`}
    >
      <Icon name={icon} size={18} />
      <span className="flex-1">{label}</span>
      {on && <span className="h-[7px] w-[7px] rounded-full bg-sel" aria-hidden="true" />}
    </Link>
  );
}

/** The rider's money owed and any ride in progress, shown in the header and the phone bar. */
function useRiderState(enabled: boolean) {
  const dues = useQuery({
    queryKey: ["dues"],
    enabled,
    queryFn: () => api<S["PaymentOut"][]>("/me/dues"),
    refetchInterval: 60000,
  });
  const ride = useQuery({
    queryKey: ["active-ride"],
    enabled,
    queryFn: () => api<S["BookingPage"]>("/bookings?status=picked_up&limit=1"),
    refetchInterval: 60000,
  });
  return {
    owed: dues.data?.reduce((n, d) => n + d.amount_paise, 0) ?? 0,
    ride: ride.data?.items[0] ?? null,
  };
}

export function Layout() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const [chatOpen, setChatOpen] = useState(false);
  const [drawerOn, setDrawerOn] = useState<string | null>(null); // the page the menu was opened on
  const drawer = drawerOn === pathname;
  const setDrawer = (open: boolean) => setDrawerOn(open ? pathname : null);
  const role = user?.role ?? "";
  const ops = role === "staff" || role === "admin";
  const isCustomer = role === "customer";
  const { owed, ride } = useRiderState(isCustomer);
  const tabs = TABS[role];
  const riderNav: NavItem[] = user
    ? [
        ...NAV.customer.slice(0, 2),
        ...(ride ? [[`/ride/${ride.id}`, "On a ride", "navigation"] as NavItem] : []),
        ...NAV.customer.slice(2),
      ]
    : [["/help", "Help", "help"]];
  const showRideBar = isCustomer && ride && !pathname.startsWith("/ride/");

  // A new page starts at its top; the plain router keeps the old scroll position otherwise.
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setDrawerOn(null);
      setChatOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const dueLink = owed > 0 && (
    <Link to="/me/dues" className="duelink">
      <Icon name="wallet" size={16} />
      <span className="hidden sm:inline">Clear {money(owed)} dues</span>
      <span className="sm:hidden">{money(owed)} due</span>
    </Link>
  );

  return (
    <div
      className={`frame min-h-screen md:flex ${ops ? "ops" : ""} ${tabs ? "tabs" : ""} ${showRideBar ? "ridebar" : ""}`}
    >
      <a href="#main" className="skip">
        Skip to content
      </a>

      {/* Staff and admin, desktop: a quiet sidebar on the page ground */}
      {ops && user && (
        <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-0.5 border-r border-line px-3.5 py-[18px] md:flex">
          <div className="px-2.5 pt-1.5 pb-1">
            <Brand />
          </div>
          <div className="mb-4 px-2.5 text-[13px] text-ink-3">{role === "admin" ? "Admin" : "Station desk"}</div>
          <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
            {NAV[role].map((item) => (
              <SideLink key={item[0]} item={item} path={pathname} />
            ))}
          </nav>
          <ThemeToggle label />
          <div className="mt-2 flex items-center gap-2 border-t border-line px-1 pt-3">
            <Link
              to="/me"
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 no-underline hover:bg-sunk"
            >
              <Avatar name={user.full_name} small />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{user.full_name}</span>
                <span className="block text-xs text-ink-3 capitalize">{role}</span>
              </span>
            </Link>
            <button onClick={logout} className="iconbtn" aria-label="Log out" title="Log out">
              <Icon name="logout" size={18} />
            </button>
          </div>
        </aside>
      )}

      <div className="min-w-0 flex-1">
        <header className={`sticky top-0 z-30 border-b border-line bg-page/95 backdrop-blur ${ops ? "md:hidden" : ""}`}>
          <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-2 px-4 md:h-16 md:gap-7 md:px-8">
            {ops && (
              <button
                onClick={() => setDrawer(true)}
                className="iconbtn -ml-2"
                aria-label="Open menu"
                aria-expanded={drawer}
              >
                <Icon name="menu" size={21} />
              </button>
            )}
            <Brand />
            {!ops && (
              <nav aria-label="Main" className="hidden h-16 items-stretch gap-6 md:flex">
                {riderNav.map(([to, label]) => {
                  const on = isOn(to, pathname);
                  return (
                    <Link
                      key={to}
                      to={to}
                      aria-current={on ? "page" : undefined}
                      className={`relative flex items-center no-underline transition-colors hover:text-ink ${on ? "font-[650] text-ink after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-sm after:bg-ink dark:after:bg-sel" : "font-medium text-ink-2"}`}
                    >
                      {label === "On a ride" && (
                        <span className="mr-2 h-2 w-2 rounded-full bg-sel" aria-hidden="true" />
                      )}
                      {label}
                    </Link>
                  );
                })}
              </nav>
            )}
            <div className="ml-auto flex items-center gap-1.5 md:gap-3">
              {dueLink}
              {isCustomer && (
                <button
                  onClick={() => setChatOpen(!chatOpen)}
                  aria-expanded={chatOpen}
                  className={`btn btn-sm px-2.5 sm:px-3 ${chatOpen ? "btn-pri" : ""}`}
                >
                  <Icon name="chat" size={16} />
                  <span className="sr-only sm:not-sr-only">Ask Saal</span>
                </button>
              )}
              <ThemeToggle />
              {!ops &&
                (user ? (
                  <Link
                    to="/me"
                    className="hidden items-center gap-2 font-medium whitespace-nowrap text-ink-2 no-underline hover:text-ink md:flex"
                  >
                    <Avatar name={user.full_name} />
                    <span className="hidden lg:inline">{user.full_name}</span>
                  </Link>
                ) : (
                  <Link to="/login" className="btn btn-pri btn-sm">
                    Log in
                  </Link>
                ))}
            </div>
          </div>
        </header>

        <main
          id="main"
          tabIndex={-1}
          className={`mx-auto max-w-[1320px] px-4 pt-6 outline-none md:px-8 md:pt-8 ${tabs ? (showRideBar ? "pb-[9.5rem]" : "pb-[5.5rem]") : "pb-6"} md:pb-8`}
        >
          <Outlet />
        </main>
      </div>

      {/* Phone menu for staff and admin: every section for the role */}
      {drawer && user && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            className="absolute inset-0 bg-black/40"
            onClick={() => setDrawer(false)}
            aria-label="Close menu"
            tabIndex={-1}
          />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-0.5 bg-page p-4 shadow-pop">
            <div className="mb-4 flex items-center justify-between">
              <Brand />
              <button onClick={() => setDrawer(false)} className="iconbtn" aria-label="Close menu" autoFocus>
                <Icon name="close" size={20} />
              </button>
            </div>
            <nav aria-label="Menu" className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
              {NAV[role]?.map((item) => (
                <SideLink key={item[0]} item={item} path={pathname} />
              ))}
            </nav>
            <div className="flex items-center gap-2 border-t border-line pt-3">
              <Avatar name={user.full_name} small />
              <span className="flex-1 truncate text-sm font-semibold">{user.full_name}</span>
              <button onClick={logout} className="btn btn-sm">
                <Icon name="logout" size={16} />
                Log out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phones: the ride in progress, one tap away, above the tab bar */}
      {showRideBar && (
        <Link
          to={`/ride/${ride.id}`}
          className="fixed inset-x-3 bottom-[76px] z-30 flex items-center gap-3 rounded-xl bg-act px-4 py-3 text-on-act no-underline shadow-pop md:hidden"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-sel" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-sm">
            <b>On a ride</b> · {ride.bike_type_name} · back by {when(ride.end_at, false)}
          </span>
          <Icon name="arrow-right" size={18} />
        </Link>
      )}

      {tabs && (
        <nav
          aria-label="Quick"
          className="fixed inset-x-0 bottom-0 z-30 grid h-16 grid-cols-4 border-t border-line-2 bg-surface/95 px-2 backdrop-blur md:hidden"
        >
          {tabs.map(([to, label, icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to !== "/"}
              className={() =>
                `relative flex min-h-11 flex-col items-center justify-center gap-1 text-[11.5px] no-underline transition-colors ${isOn(to, pathname) ? "font-bold text-ink before:absolute before:top-0 before:h-0.5 before:w-8 before:rounded-full before:bg-sel" : "font-medium text-ink-3"}`
              }
            >
              <Icon name={icon} size={21} />
              {label}
            </NavLink>
          ))}
        </nav>
      )}

      {isCustomer && chatOpen && (
        <div
          className="fixed inset-x-0 top-14 bottom-0 z-40 flex flex-col border-line-2 bg-surface shadow-pop md:top-16 md:left-auto md:w-[440px] md:border-l"
          role="dialog"
          aria-label="Ask Saal"
        >
          <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
            <div className="flex-1">
              <h2 className="text-[17px]">Ask Saal</h2>
              <p className="text-[13px] text-ink-3">Answers come from Saal's help pages and your bookings</p>
            </div>
            <Link to="/chat" className="btn btn-quiet btn-sm" onClick={() => setChatOpen(false)}>
              All chats
            </Link>
            <button onClick={() => setChatOpen(false)} className="iconbtn" aria-label="Close Ask Saal">
              <Icon name="close" size={20} />
            </button>
          </div>
          <ChatPanel />
        </div>
      )}
    </div>
  );
}

export function Page({
  title,
  sub,
  actions,
  children,
  hideTitle = false,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  hideTitle?: boolean;
}) {
  return (
    <section>
      {hideTitle ? (
        <h1 className="sr-only">{title}</h1>
      ) : (
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
          <div className="min-w-0">
            <h1>{title}</h1>
            {sub && <p className="mt-2 max-w-[62ch] text-ink-2">{sub}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** The five booking steps. Phones get a one-line version with progress bars. */
export function Steps({ at, aside }: { at: number; aside?: ReactNode }) {
  const names = ["Station", "Vehicle", "Time", "Pay", "Ticket"];
  return (
    <nav aria-label="Booking steps">
      <ol className="steps hidden sm:flex">
        {names.map((n, i) => (
          <li key={n} className="contents">
            {i > 0 && <span className="stepsep" aria-hidden="true" />}
            <span
              className={`step ${i < at ? "step-done" : i === at ? "step-on" : ""}`}
              aria-current={i === at ? "step" : undefined}
            >
              <b>{i < at ? <Icon name="check" size={14} /> : i + 1}</b>
              {n}
              {i < at && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        ))}
        {aside && <li className="aside">{aside}</li>}
      </ol>
      {at < 5 && (
        <div className="-mx-4 mb-6 border-b border-line px-4 pb-3 sm:hidden">
          <div className="mb-2 flex justify-between text-[13px]">
            <b>
              Step {at + 1} of 5 · {names[at]}
            </b>
            {names[at + 1] && <span className="text-ink-3">Next: {names[at + 1]}</span>}
          </div>
          <div className="grid grid-cols-5 gap-1" aria-hidden="true">
            {names.map((n, i) => (
              <span key={n} className={`h-1 rounded-sm ${i < at ? "bg-act" : i === at ? "bg-sel" : "bg-line-2"}`} />
            ))}
          </div>
        </div>
      )}
    </nav>
  );
}

export function ErrorText({ error, children }: { error?: unknown; children?: ReactNode }) {
  if (!error && !children) return null;
  const message = children ?? (error instanceof ApiError ? error.message : "Something went wrong. Try again.");
  return (
    <p role="alert" className="note note-bad my-3 text-sm">
      <Icon name="alert" size={17} />
      <span>{message}</span>
    </p>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="note note-ok mb-4 text-sm">
      <Icon name="check" size={17} />
      <span>{children}</span>
    </p>
  );
}

export function Field({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="hint block">{hint}</span>}
    </label>
  );
}

/** Words for every status the API sends, each with its dot colour. */
const STATUS: Record<string, [word: string, tone: string]> = {
  pending_payment: ["Awaiting payment", "go"],
  confirmed: ["Confirmed", "ok"],
  picked_up: ["On ride", "go"],
  returned: ["Returned", "off"],
  cancelled: ["Cancelled", "off"],
  expired: ["Expired", "off"],
  no_show: ["No-show", "bad"],
  due: ["Due", "late"],
  pending: ["Pending", "go"],
  succeeded: ["Paid", "ok"],
  failed: ["Failed", "bad"],
  available: ["Available", "ok"],
  maintenance: ["Out of service", "bad"],
  retired: ["Retired", "off"],
  executed: ["Done", "ok"],
  active: ["Active", "ok"],
  blocked: ["Blocked", "bad"],
};

export function Status({ status, late, children }: { status: string; late?: number | boolean; children?: ReactNode }) {
  if (late) {
    return <span className="st st-late">{typeof late === "number" ? `${lateFor(late)} late` : "Late"}</span>;
  }
  const [word, tone] = STATUS[status] ?? [status.replaceAll("_", " "), "off"];
  return <span className={`st st-${tone} first-letter:uppercase`}>{children ?? word}</span>;
}

/** "25 min" or "1 h 5 min" */
export function lateFor(minutes: number) {
  const m = Math.max(1, Math.round(minutes));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
}

/** A registration number drawn as an Indian rental plate: yellow on black, green for electric vehicles. */
export function Plate({ no, ev = false, lg = false }: { no: string; ev?: boolean; lg?: boolean }) {
  return (
    <span className={`plate${ev ? " plate-ev" : ""}${lg ? " plate-lg" : ""}`} aria-label={`Registration ${no}`}>
      {no}
    </span>
  );
}

export function Empty({
  icon = "info",
  title,
  children,
  action,
}: {
  icon?: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon name={icon} size={24} />
      <h2 className="text-[17px]">{title}</h2>
      {children && <p className="text-[15px]">{children}</p>}
      {action}
    </div>
  );
}

/** Placeholder rows while the first load is in flight. */
export function Skeleton({ rows = 3, className = "h-14" }: { rows?: number; className?: string }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`skeleton ${className}`} />
      ))}
    </div>
  );
}

/** When a polled list last came back from the server: "Updated 11:55". */
export function Updated({ at }: { at: number }) {
  if (!at) return null;
  return (
    <span className="text-[13px] whitespace-nowrap text-ink-3">
      Updated{" "}
      {new Date(at).toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })}
    </span>
  );
}

/** One choice out of a few, as pressed buttons (filters, lengths, chart or table). */
export function Seg<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [value: T, label: ReactNode, count?: number][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text, count]) => (
        <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
          {count != null && <span className="count">{count}</span>}
        </button>
      ))}
    </div>
  );
}
