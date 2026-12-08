import L from "leaflet";
import type { StyleSpecification } from "maplibre-gl";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { api, getToken } from "./api";
import { Icon, ICONS, vehicleIcon } from "./ui";

export const RANCHI: [number, number] = [23.37, 85.325];

const pins = new Map<string, L.DivIcon>();

/** A round pin with the vehicle's icon: moped for scooters, motorbike otherwise; ember when late, saffron and bigger
 * when selected. Cached so a re-render hands Leaflet the same icon object instead of rebuilding every marker. */
export function ridePin(
  category: string | undefined,
  { late = false, selected = false }: { late?: boolean; selected?: boolean },
) {
  const glyph = vehicleIcon(category);
  const key = `${glyph}${late}${selected}`;
  let pin = pins.get(key);
  if (!pin) {
    const size = selected ? 38 : 30;
    const [fill, ink, ring] = late
      ? ["#c2410c", "#ffffff", "#ffffff"]
      : selected
        ? ["#f59e0b", "#1c1917", "#1c1917"]
        : ["var(--color-ink)", "var(--color-page)", "var(--color-page)"];
    pin = L.divIcon({
      className: "ride-pin", // replaces Leaflet's default white .leaflet-div-icon box
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;background:${fill};color:${ink};border:${selected ? 3 : 2}px solid ${ring};box-shadow:0 2px 6px rgb(0 0 0 / .35);box-sizing:border-box"><svg width="${selected ? 22 : 17}" height="${selected ? 22 : 17}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[glyph]}</svg></span>`,
    });
    pins.set(key, pin);
  }
  return pin;
}

/** Reports when the tiles fail (offline, or the tile server refuses) so the map can say so. */
function TileWatch({ onFail }: { onFail: (failed: boolean) => void }) {
  const errors = useRef(0);
  useMapEvents({
    tileerror: () => {
      errors.current += 1;
      if (errors.current === 4) onFail(true); // one bad tile is noise; several mean the map is not coming
    },
    tileload: () => {
      errors.current = 0;
      onFail(false);
    },
  });
  return null;
}

/** OpenFreeMap's vector styles, repainted in the site's paper (light) and night (dark) tones. */
const STYLES: Record<"light" | "dark", [string, [string, string, string][]]> = {
  light: [
    "https://tiles.openfreemap.org/styles/positron",
    [
      ["background", "background-color", "#f6f1e7"],
      ["landuse_residential", "fill-color", "#efe8dc"],
      ["park", "fill-color", "#e4e6d8"],
      ["landcover_wood", "fill-color", "#e4e6d8"],
      ["water", "fill-color", "#d5dde0"],
      ["building", "fill-color", "#e8dfd1"],
    ],
  ],
  dark: [
    "https://tiles.openfreemap.org/styles/dark",
    [
      ["background", "background-color", "#1c1711"],
      ["water", "fill-color", "#120f0b"],
    ],
  ],
};
const styles = new Map<string, Promise<StyleSpecification>>();
const SKIP = ["highway-shield-non-us", "highway-shield-us-interstate", "road_shield_us"];

function loadStyle(theme: "light" | "dark") {
  let style = styles.get(theme);
  if (!style) {
    const [url, paint] = STYLES[theme];
    style = fetch(url).then(async (r) => {
      if (!r.ok) throw new Error(`Map style ${r.status}`);
      const spec: StyleSpecification = await r.json();
      // US road shields: their filters never match outside the US and only fill the console with warnings
      spec.layers = spec.layers.filter((l) => !SKIP.includes(l.id));
      for (const layer of spec.layers)
        for (const [id, prop, value] of paint)
          if (layer.id === id && "paint" in layer) (layer.paint as Record<string, unknown>)[prop] = value;
      return spec;
    });
    style.catch(() => styles.delete(theme)); // a failed fetch is retried next time
    styles.set(theme, style);
  }
  return style;
}

const watchTheme = (onChange: () => void) => {
  const watcher = new MutationObserver(onChange);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watcher.disconnect();
};
const useDark = () => useSyncExternalStore(watchTheme, () => document.documentElement.dataset.theme === "dark");

/** MapLibre and its Leaflet bridge, loaded on first use. MapLibre finds its worker next to its own file, which the
 * bundler moves, so the worker is bundled separately and its address handed over. */
let mapLibre: Promise<typeof import("@maplibre/maplibre-gl-leaflet").maplibreGL> | undefined;
function loadMapLibre() {
  mapLibre ??= Promise.all([
    import("maplibre-gl"),
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
    import("@maplibre/maplibre-gl-leaflet"),
    import("maplibre-gl/dist/maplibre-gl.css"),
  ]).then(([gl, worker, bridge]) => {
    gl.setWorkerUrl(worker.default);
    return bridge.maplibreGL;
  });
  mapLibre.catch(() => (mapLibre = undefined)); // try again on the next map
  return mapLibre;
}

/**
 * The vector base map, drawn by MapLibre under Leaflet's markers. Loaded on first use to keep it out of the main
 * bundle. Without WebGL it reports `raster` so the map falls back to picture tiles.
 */
function VectorBase({ onFail, onRaster }: { onFail: (failed: boolean) => void; onRaster: (raster: boolean) => void }) {
  const map = useMap();
  const dark = useDark();
  useEffect(() => {
    let layer: L.Layer | undefined;
    let gone = false;
    (async () => {
      const loaded = await Promise.all([loadMapLibre(), loadStyle(dark ? "dark" : "light")]).catch(() => null);
      if (gone) return;
      if (!loaded) return onFail(true);
      const [maplibreGL, style] = loaded;
      try {
        const gl = maplibreGL({ style }).addTo(map);
        layer = gl;
        let errors = 0;
        gl.getMaplibreMap().on("error", () => {
          if (++errors === 4) onFail(true); // one bad tile is noise; several mean the map is not coming
        });
        gl.getMaplibreMap().on("idle", () => {
          errors = 0;
          onFail(false);
        });
      } catch {
        onRaster(true); // no WebGL in this browser
      }
    })();
    return () => {
      gone = true;
      layer?.remove();
    };
  }, [map, dark, onFail, onRaster]);
  return null;
}

/** The base map: vector tiles from OpenFreeMap, OpenStreetMap picture tiles where WebGL is missing. */
export function BaseMap({
  children,
  center = RANCHI,
  zoom = 13,
  height = "h-96",
  className = "",
  overlay,
}: {
  children?: ReactNode;
  center?: [number, number];
  zoom?: number;
  height?: string;
  className?: string;
  overlay?: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const [raster, setRaster] = useState(false);
  const [attempt, setAttempt] = useState(0);
  return (
    <div className={`relative overflow-hidden rounded-panel border border-line ${height} ${className}`}>
      <MapContainer center={center} zoom={zoom} className="h-full w-full" scrollWheelZoom>
        {raster ? (
          <>
            <TileLayer
              key={attempt}
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            />
            <TileWatch onFail={setFailed} />
          </>
        ) : (
          <VectorBase key={attempt} onFail={setFailed} onRaster={setRaster} />
        )}
        {children}
      </MapContainer>
      {overlay}
      {failed && (
        <div className="absolute inset-0 z-[500] grid place-items-center bg-sunk/90 p-6 text-center" role="status">
          <div className="max-w-xs">
            <Icon name="offline" size={26} className="mx-auto mb-2 text-ink-3" />
            <p className="font-semibold">The map didn't load.</p>
            <p className="mt-1 text-sm text-ink-2">Everything else on this page still works.</p>
            <button
              className="btn btn-sm mt-3"
              onClick={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              <Icon name="refresh" size={16} />
              Try again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A small legend laid over a map's lower-left corner. */
export function MapNote({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute bottom-10 left-3 z-[400] sm:bottom-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-page/90 px-2.5 py-1.5 text-[13px] font-[550]">
      {children}
    </div>
  );
}

/** Flies to a chosen point, zoomed in; re-runs only when the point changes. */
export function FlyTo({ at, zoom = 15 }: { at: [number, number] | null; zoom?: number }) {
  const map = useMap();
  const [lat, lng] = at ?? [null, null];
  useEffect(() => {
    if (lat != null && lng != null) map.flyTo([lat, lng], Math.max(map.getZoom(), zoom), { duration: 0.6 });
  }, [lat, lng, map, zoom]);
  return null;
}

/** Keeps the map on a moving point. */
export function Follow({ at }: { at: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (at) map.panTo(at);
  }, [at, map]);
  return null;
}

export function FitLine({ coords }: { coords: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (coords.length > 1) map.fitBounds(coords, { padding: [30, 30] });
  }, [coords, map]);
  return null;
}

/** GeoJSON is [lng, lat]; Leaflet wants [lat, lng]. Mixing them up puts Ranchi in the sea. */
export const flip = (c: number[]): [number, number] => [c[1], c[0]];

/** A desk: ink dot, saffron when chosen, grey when nothing is free there. */
export function StationDot({ s, onClick, active }: { s: any; onClick?: () => void; active?: boolean }) {
  const empty = s.free_bikes === 0;
  return (
    <CircleMarker
      center={[s.lat, s.lng]}
      radius={active ? 11 : 8}
      pathOptions={{
        color: active ? "var(--color-ink)" : "var(--color-page)",
        weight: active ? 3 : 2,
        fillColor: active ? "var(--color-sel)" : empty ? "#a8a29e" : "var(--color-ink)",
        fillOpacity: 1,
      }}
      eventHandlers={onClick ? { click: onClick } : undefined}
    >
      <Tooltip>
        <b>{s.name}</b>
        {s.free_bikes != null && <div>{s.free_bikes ? `${s.free_bikes} vehicles free now` : "None free now"}</div>}
      </Tooltip>
    </CircleMarker>
  );
}

/** The rider's own position: a blue dot with a white ring, as on every phone map. */
export function YouDot({ at }: { at: [number, number] }) {
  return (
    <CircleMarker
      center={at}
      radius={7}
      pathOptions={{ color: "#ffffff", weight: 3, fillColor: "#2563eb", fillOpacity: 1 }}
    >
      <Tooltip>You are here</Tooltip>
    </CircleMarker>
  );
}

export function PathLine({ coords }: { coords: [number, number][] }) {
  return coords.length > 1 ? <Polyline positions={coords} pathOptions={{ color: "#c2410c", weight: 4 }} /> : null;
}

/** Opens the tracking WebSocket with a one-time ticket and calls onMessage for each push. */
export async function openLive(channel: string, onMessage: (m: any) => void): Promise<() => void> {
  if (!getToken()) return () => {};
  const { ticket } = await api("/ws-ticket", { method: "POST" });
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const ws = new WebSocket(`${proto}://${location.host}/ws?ticket=${ticket}`);
  ws.onopen = () => ws.send(JSON.stringify({ subscribe: channel }));
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  return () => ws.close();
}

/** Length in km of a [lat, lng] line, along the ground. */
export function lineKm(line: [number, number][]) {
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const rad = Math.PI / 180;
    const h =
      Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
      Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
    total += 2 * 6371 * Math.asin(Math.sqrt(h));
  }
  return total;
}
