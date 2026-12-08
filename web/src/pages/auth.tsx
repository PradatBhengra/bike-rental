import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, type S } from "../api";
import { home, useAuth } from "../auth";
import { BaseMap, MapNote, StationDot } from "../map";
import { ErrorText, Field, Icon, Notice, Page } from "../ui";

/** The form on the left; on wide screens, the desks it leads to on the right. */
function Shell({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  const stations = useQuery({ queryKey: ["stations", null], queryFn: () => api<S["StationOut"][]>("/stations") });
  return (
    <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,440px)_1fr] lg:pt-6">
      <section className="mx-auto w-full max-w-[440px] lg:mx-0">
        <h1>{title}</h1>
        {sub && <p className="mt-2 text-ink-2">{sub}</p>}
        <div className="mt-7">{children}</div>
      </section>
      <BaseMap
        height="hidden lg:block lg:h-[560px]"
        zoom={12}
        overlay={
          stations.data && (
            <MapNote>{stations.data.length} desks across Ranchi. You pick up and return at the same one.</MapNote>
          )
        }
      >
        {stations.data?.map((s) => (
          <StationDot key={s.id} s={s} />
        ))}
      </BaseMap>
    </div>
  );
}

function useSubmit<T>(run: () => Promise<T>) {
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return { submit, error, busy };
}

export function Login() {
  const { start } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { submit, error, busy } = useSubmit(async () => {
    const session = await api("/auth/login", { method: "POST", json: { email, password } });
    start(session);
    navigate(params.get("next") || home(session.user.role));
  });
  return (
    <Shell title="Log in" sub="Book a scooter or motorbike, see your pass and pay dues.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </Field>
        <Field
          label={
            <span className="flex justify-between">
              Password
              <Link to="/forgot-password" className="link text-sm font-medium">
                Forgot it?
              </Link>
            </span>
          }
        >
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        <ErrorText error={error} />
        <button className="btn btn-pri btn-lg w-full" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
      <p className="mt-5 text-sm text-ink-2">
        New here?{" "}
        <Link to="/signup" className="link">
          Create an account
        </Link>
      </p>
      <p className="hint mt-8 border-t border-line pt-4">
        Demo accounts: asha@example.com / rider12345 · admin@saalbikes.test / admin12345
      </p>
    </Shell>
  );
}

export function Signup() {
  const { start } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", email: "", password: "" });
  const { submit, error, busy } = useSubmit(async () => {
    start(await api("/auth/signup", { method: "POST", json: form }));
    navigate("/");
  });
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  return (
    <Shell title="Create an account" sub="You'll need it to book, and to show your pass at the desk.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name, as on your driving licence">
          <input className="input" autoComplete="name" value={form.full_name} onChange={set("full_name")} required />
        </Field>
        <Field label="Email">
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={set("email")}
            required
          />
        </Field>
        <Field label="Password" hint="8 characters or more.">
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={set("password")}
            minLength={8}
            required
          />
        </Field>
        <ErrorText error={error} />
        <button className="btn btn-pri btn-lg w-full" disabled={busy}>
          {busy ? "Creating your account…" : "Create account"}
        </button>
      </form>
      <p className="mt-5 text-sm text-ink-2">
        Have an account?{" "}
        <Link to="/login" className="link">
          Log in
        </Link>
      </p>
      <p className="hint mt-8 border-t border-line pt-4">
        We email a confirmation link. In development it lands in Mailpit at /mail.
      </p>
    </Shell>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const [state, setState] = useState<"working" | "done" | unknown>("working");
  useEffect(() => {
    api("/auth/verify-email", { method: "POST", json: { token: params.get("token") } }).then(
      () => setState("done"),
      (e) => setState(e),
    );
  }, [params]);
  return (
    <Shell title="Confirm your email">
      {state === "working" ? (
        <p className="text-ink-2">Checking the link…</p>
      ) : state === "done" ? (
        <Notice>Your email is confirmed.</Notice>
      ) : (
        <ErrorText error={state} />
      )}
      <Link to="/" className="btn mt-4">
        Go to Saal Bikes
      </Link>
    </Shell>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { submit, error, busy } = useSubmit(async () => {
    await api("/auth/password-reset", { method: "POST", json: { email } });
    setSent(true);
  });
  return (
    <Shell title="Reset your password" sub={!sent && "We'll email you a link to choose a new one."}>
      {sent ? (
        <Notice>If that email has an account, a reset link is on its way. It works for 1 hour.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <input
              className="input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <ErrorText error={error} />
          <button className="btn btn-pri btn-lg w-full" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
      <Link to="/login" className="link mt-5 inline-block text-sm">
        Back to log in
      </Link>
    </Shell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const { submit, error, busy } = useSubmit(async () => {
    await api("/auth/password-reset/confirm", { method: "POST", json: { token: params.get("token"), password } });
    setDone(true);
  });
  return (
    <Shell title="Choose a new password">
      {done ? (
        <>
          <Notice>Password changed.</Notice>
          <Link to="/login" className="btn btn-pri">
            Log in
          </Link>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="New password" hint="8 characters or more.">
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </Field>
          <ErrorText error={error} />
          <button className="btn btn-pri btn-lg w-full" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
        </form>
      )}
    </Shell>
  );
}

// ---- account

function Row({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line py-4 last:border-b-0">
      <div className="min-w-0 flex-1 basis-60">
        <div className="font-semibold">{title}</div>
        {sub && <div className="mt-0.5 text-sm text-ink-2">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

const ROLE_NAME: Record<string, string> = { customer: "Rider", staff: "Desk staff", admin: "Admin" };

export function Account() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({ full_name: user?.full_name ?? "", phone: user?.phone ?? "" });
  const [pw, setPw] = useState({ current_password: "", new_password: "" });
  const [note, setNote] = useState("");
  const [forgetting, setForgetting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const save = useSubmit(async () => {
    setUser(
      await api("/me", { method: "PATCH", json: { full_name: profile.full_name, phone: profile.phone || null } }),
    );
    setNote("Profile saved.");
  });
  const change = useSubmit(async () => {
    await api("/me/password", { method: "POST", json: pw });
    setPw({ current_password: "", new_password: "" });
    setNote("Password changed.");
  });
  if (!user) return null;
  const act = (run: () => Promise<unknown>, done: string) =>
    run().then(() => {
      setError(null);
      setNote(done);
    }, setError);
  const toggleConsent = () =>
    api("/me", { method: "PATCH", json: { tracking_consent: !user.tracking_consent } }).then(setUser, setError);
  const rider = user.role === "customer";

  return (
    <Page title="Account" sub={`${user.email} · ${ROLE_NAME[user.role] ?? user.role}`}>
      {note && <Notice>{note}</Notice>}
      <ErrorText error={error} />
      <div className="grid max-w-5xl items-start gap-6 lg:grid-cols-2 xl:max-w-none xl:grid-cols-[1fr_1fr_1.2fr]">
        <form onSubmit={save.submit} className="panel space-y-4 p-6">
          <h2 className="text-[17px]">Profile</h2>
          <Field label="Full name">
            <input
              className="input"
              autoComplete="name"
              value={profile.full_name}
              onChange={(e) => setProfile({ ...profile, full_name: e.target.value })}
              required
            />
          </Field>
          <Field label="Phone" hint="Desk staff see it on your bookings, so they can reach you.">
            <input
              className="input"
              type="tel"
              autoComplete="tel"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
            />
          </Field>
          <ErrorText error={save.error} />
          <button className="btn btn-pri" disabled={save.busy}>
            {save.busy ? "Saving…" : "Save profile"}
          </button>
        </form>

        <form onSubmit={change.submit} className="panel space-y-4 p-6">
          <h2 className="text-[17px]">Password</h2>
          <Field label="Current password">
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={pw.current_password}
              onChange={(e) => setPw({ ...pw, current_password: e.target.value })}
              required
            />
          </Field>
          <Field label="New password" hint="8 characters or more.">
            <input
              className="input"
              type="password"
              autoComplete="new-password"
              value={pw.new_password}
              onChange={(e) => setPw({ ...pw, new_password: e.target.value })}
              minLength={8}
              required
            />
          </Field>
          <ErrorText error={change.error} />
          <button className="btn" disabled={change.busy}>
            {change.busy ? "Changing…" : "Change password"}
          </button>
        </form>

        <section className="panel px-6 py-2 lg:col-span-2 xl:col-span-1">
          <Row
            title="Email"
            sub={
              user.email_verified_at ? (
                <>
                  {user.email} · <span className="text-ok">confirmed</span>
                </>
              ) : (
                `${user.email} · not confirmed yet`
              )
            }
          >
            {!user.email_verified_at && (
              <button
                className="btn btn-sm"
                onClick={() =>
                  act(() => api("/auth/resend-verification", { method: "POST" }), "Confirmation link sent.")
                }
              >
                Resend confirmation link
              </button>
            )}
          </Row>
          {rider && (
            <>
              <Row
                title={<span id="consent-label">Share my location on rides</span>}
                sub={
                  <>
                    Only during a ride, and only while the ride page is open.{" "}
                    <Link to="/help/privacy-tracking" className="link font-medium text-inherit">
                      How we use it
                    </Link>
                  </>
                }
              >
                <button
                  role="switch"
                  aria-checked={!!user.tracking_consent}
                  aria-labelledby="consent-label"
                  className="switch"
                  onClick={toggleConsent}
                />
              </Row>
              <Row title="Stored routes" sub="The routes of your past rides, shown on each booking.">
                {forgetting ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">Delete all of them?</span>
                    <button
                      className="btn btn-sm btn-danger btn-pri"
                      onClick={() =>
                        act(() => api("/me/ride-paths", { method: "DELETE" }), "Your stored routes are deleted.").then(
                          () => setForgetting(false),
                        )
                      }
                    >
                      Delete
                    </button>
                    <button className="btn btn-sm btn-quiet" onClick={() => setForgetting(false)}>
                      Keep them
                    </button>
                  </span>
                ) : (
                  <button className="btn btn-sm btn-danger" onClick={() => setForgetting(true)}>
                    Delete my routes
                  </button>
                )}
              </Row>
              <Row title="Spending" sub="What you've spent, and when you ride.">
                <Link to="/me/analytics" className="btn btn-sm">
                  Open
                  <Icon name="arrow-right" size={15} />
                </Link>
              </Row>
              <Row title="Dues" sub="Late fees and extensions waiting to be paid.">
                <Link to="/me/dues" className="btn btn-sm">
                  Open
                  <Icon name="arrow-right" size={15} />
                </Link>
              </Row>
            </>
          )}
          <Row title="Log out" sub="On this device.">
            <button
              className="btn btn-sm"
              onClick={async () => {
                navigate("/login", { replace: true }); // before the user clears, or the guard adds ?next=/me
                await logout();
              }}
            >
              <Icon name="logout" size={15} />
              Log out
            </button>
          </Row>
        </section>
      </div>
    </Page>
  );
}
