import { day, money, when } from "./api";
import { calendarFile, download } from "./booking";
import { Icon, Plate } from "./ui";

export type PassBooking = {
  id: number;
  code: string;
  status: string;
  start_at: string;
  end_at: string;
  quoted_paise: number;
  station_name: string;
  bike_type_name: string;
  registration_no?: string | null;
};

/** Long desk names step down in size so "Birsa Munda Airport" still fits its cell. */
const bigSize = (name: string) => (name.length <= 9 ? undefined : name.length <= 15 ? "34px" : "27px");

/**
 * The booking as a boarding pass: labelled cells split by a perforation, and a stub with the code the desk asks for.
 * `land` plays the paid stamp once, the first time the pass is shown after paying.
 */
export function Pass({
  b,
  ev = false,
  helmets,
  licence,
  land = false,
}: {
  b: PassBooking;
  ev?: boolean;
  helmets?: string;
  licence?: string;
  land?: boolean;
}) {
  const paid = ["confirmed", "picked_up", "returned"].includes(b.status);
  return (
    <article className={`pass ${land ? "pass-land" : ""}`} aria-label={`Pass for booking ${b.code}`}>
      <div className="pass-body">
        <div className="cells grid-cols-1 sm:grid-cols-[1.5fr_1fr]">
          <div className="cell min-w-0">
            <small>From desk</small>
            <span className="big" style={{ fontSize: bigSize(b.station_name) }}>
              {b.station_name}
            </span>
          </div>
          <div className="cell">
            <small>Vehicle</small>
            <b>{b.bike_type_name}</b>
            {b.registration_no && (
              <div className="mt-1.5">
                <Plate no={b.registration_no} ev={ev} />
              </div>
            )}
          </div>
        </div>
        <div className="perf" />
        <div className="cells grid-cols-2 sm:grid-cols-3">
          <div className="cell">
            <small>Pick up</small>
            <b className="num">
              {day(b.start_at)}, {when(b.start_at, false)}
            </b>
          </div>
          <div className="cell">
            <small>Return by</small>
            <b className="num">
              {day(b.end_at) === day(b.start_at) ? when(b.end_at, false) : `${day(b.end_at)}, ${when(b.end_at, false)}`}
            </b>
          </div>
          {helmets && (
            <div className="cell">
              <small>Helmets</small>
              <b className="first-letter:uppercase">{helmets}</b>
            </div>
          )}
        </div>
        {licence && (
          <p className="note mt-6 text-sm">
            <Icon name="shield" size={18} />
            <span>Bring your original driving licence: {licence}. The desk checks it before handing over.</span>
          </p>
        )}
      </div>
      <div className="stub">
        <small className="text-[13px] text-ink-3">Show this code at the desk</small>
        <span className="code">{b.code}</span>
        {paid ? (
          <span className={`stamp ${land ? "stamp-land" : ""}`}>
            Paid
            <small>{money(b.quoted_paise)}</small>
          </span>
        ) : (
          <span className="text-sm font-[650]">{money(b.quoted_paise)} to pay</span>
        )}
      </div>
    </article>
  );
}

/** Downloads the booking as a calendar event. */
export function addToCalendar(b: PassBooking, address?: string) {
  const ics = calendarFile({ ...b, address, url: `${location.origin}/bookings/${b.id}` });
  download(`saal-${b.code}.ics`, new Blob([ics], { type: "text/calendar" }));
}

/**
 * Draws the pass on a canvas and downloads it as a PNG, so it opens without signal at the desk. Always the light
 * palette: a saved picture is often printed or shown in a bright room.
 */
export async function savePass(b: PassBooking, helmets?: string) {
  await Promise.all([
    document.fonts.load('800 40px "Schibsted Grotesk"'),
    document.fonts.load('600 20px "Schibsted Grotesk"'),
    document.fonts.load('700 30px "Martian Mono"'),
  ]).catch(() => {}); // the system font draws the same text if these fail
  const W = 1000,
    H = 440,
    S = 2,
    STUB = 740;
  const canvas = Object.assign(document.createElement("canvas"), { width: W * S, height: H * S });
  const g = canvas.getContext("2d")!;
  g.scale(S, S);
  const sans = (weight: number, size: number) => `${weight} ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
  const mono = (size: number) => `700 ${size}px "Martian Mono", ui-monospace, monospace`;
  const text = (
    s: string,
    x: number,
    y: number,
    font: string,
    colour = "#1c1917",
    align: CanvasTextAlign = "left",
    max?: number,
  ) => {
    g.font = font;
    g.fillStyle = colour;
    g.textAlign = align;
    g.fillText(s, x, y, max); // max squeezes a long name rather than letting it run into the next column
  };

  g.fillStyle = "#fbfaf8";
  g.fillRect(0, 0, W, H);
  g.beginPath();
  g.roundRect(20, 20, W - 40, H - 40, 26);
  g.fillStyle = "#ffffff";
  g.fill();
  g.strokeStyle = "#d9d3cb";
  g.lineWidth = 2;
  g.stroke();

  // stub
  g.save();
  g.beginPath();
  g.roundRect(STUB, 20, W - 20 - STUB, H - 40, [0, 26, 26, 0]);
  g.fillStyle = "#f3f1ec";
  g.fill();
  g.restore();
  g.setLineDash([7, 7]);
  g.beginPath();
  g.moveTo(STUB, 40);
  g.lineTo(STUB, H - 40);
  g.moveTo(60, 200);
  g.lineTo(STUB - 40, 200);
  g.stroke();
  g.setLineDash([]);
  for (const y of [20, H - 20]) {
    g.beginPath();
    g.arc(STUB, y, 13, 0, Math.PI * 2);
    g.fillStyle = "#fbfaf8";
    g.fill();
  }

  text("From desk", 60, 82, sans(500, 17), "#6f6862");
  const name = b.station_name.toUpperCase();
  text(name, 60, 150, sans(800, name.length > 12 ? 42 : 60), "#1c1917", "left", 390);
  text("Vehicle", 470, 82, sans(500, 17), "#6f6862");
  text(b.bike_type_name, 470, 112, sans(650, 22), "#1c1917", "left", 250);
  if (b.registration_no) {
    g.font = mono(15);
    const w = g.measureText(b.registration_no).width + 22;
    g.beginPath();
    g.roundRect(470, 128, w, 32, 6);
    g.fillStyle = "#141414";
    g.fill();
    text(b.registration_no, 481, 150, mono(15), "#facc15");
  }

  const cells: [string, string][] = [
    ["Pick up", `${day(b.start_at)}, ${when(b.start_at, false)}`],
    ["Return by", `${day(b.end_at)}, ${when(b.end_at, false)}`],
  ];
  if (helmets) cells.push(["Helmets", helmets]);
  cells.forEach(([label, value], i) => {
    text(label, 60 + i * 225, 250, sans(500, 17), "#6f6862");
    text(value, 60 + i * 225, 280, sans(650, 19), "#1c1917", "left", 210);
  });
  text("Saal Bikes · show your original driving licence with this pass", 60, 370, sans(500, 15), "#6f6862");

  const mid = STUB + (W - 20 - STUB) / 2;
  text("Show this code", mid, 150, sans(500, 16), "#6f6862", "center");
  text(b.code, mid, 196, mono(26), "#1c1917", "center");
  text(`${money(b.quoted_paise)} paid`, mid, 240, sans(650, 18), "#92400e", "center");

  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  if (blob) download(`saal-pass-${b.code}.png`, blob);
}
