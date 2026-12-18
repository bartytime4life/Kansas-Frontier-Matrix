"use client";
import { useCallback, useState, useMemo, useId } from "react";
import {
  solarPositionAt,
  currentKansasCalendarDay,
  kansasLocalDayInterval,
} from "./daylight-layer";
import type { WindArrowFrame } from "./wind-arrow-data";
import "./vertical-atlas.css";

const modes = ["Ground", "Earth", "Air", "Space"] as const;
const rad = Math.PI / 180;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
type Props = {
  lat: number;
  lon: number;
  at: number;
  profile: readonly { distanceMiles: number; elevationMeters: number }[];
  wind: WindArrowFrame | null;
  state: string;
  present: boolean;
  enabled: boolean;
  start?: () => void;
  globe: () => void;
  toggle: () => void;
  retry: () => void;
};
function Globe({
  lat,
  lon,
  delta,
  sub,
}: {
  lat: number;
  lon: number;
  delta: number;
  sub: number;
}) {
  // Orthographic projection in the local east, north, up basis.
  const a = lat * rad,
    c = Math.cos(a),
    s = Math.sin(a);
  const project = useCallback(
    (l: number, b: number) => {
      const u = (l - lon) * rad,
        v = b * rad,
        x = Math.cos(v) * Math.cos(u),
        z = Math.sin(v);
      return [
        160 + 76 * Math.cos(v) * Math.sin(u),
        88 - 76 * (c * z - s * x),
        s * z + c * x,
      ];
    },
    [lon, s, c],
  );
  const grid = useMemo(() => {
    function line(points: number[][]) {
      let visible = false;
      return points
        .map(([x, y, d]) => {
          const cmd = visible ? "L" : "M";
          visible = d >= 0;
          return visible ? cmd + x.toFixed(1) + " " + y.toFixed(1) : "";
        })
        .join("");
    }
    return (
      range(12)
        .map((i) => line(range(91).map((j) => project(i * 30, j * 2 - 90))))
        .join("") +
      range(11)
        .map((i) => line(range(181).map((j) => project(j * 2, i * 15 - 75))))
        .join("")
    );
  }, [project]);
  const [x, y, z] = project(sub, delta);
  // In sun-aligned coordinates the terminator is x = -z sqrt(1-y²).
  const rim = range(101).map((i) => {
    const t = (i * Math.PI) / 100;
    return [-76 * z * Math.sin(t), 76 * Math.cos(t)].join(",");
  });
  return (
    <>
      <circle cx="160" cy="88" r="76" fill="#0a203b" stroke="#86eaff" />
      <g
        transform={`translate(160 88) rotate(${Math.atan2(y - 88, x - 160) / rad})`}
      >
        <path d={"M" + rim.join(" L") + " A76 76 0 0 1 0 76Z"} fill="#15778b" />
        <polyline
          points={rim.join(" ")}
          fill="none"
          stroke="#ffda87"
          strokeWidth="2"
        />
      </g>
      <path
        d={grid}
        fill="none"
        stroke="#9beaff"
        opacity=".48"
        strokeWidth=".65"
      />
      {z > 0 && (
        <g>
          <circle cx={x} cy={y} r="11" fill="#ffda87" opacity=".32" />
          <circle cx={x} cy={y} r="4" fill="#ffda87" />
        </g>
      )}
      <circle cx="160" cy="88" r="7" stroke="#fff" fill="none" />
      <circle cx="160" cy="88" r="3" fill="white" />
      <rect x="9" y="35" width="19" height="6" fill="#15778b" />
      <rect
        x="275"
        y="131"
        width="19"
        height="6"
        stroke="#658bad"
        fill="#0a203b"
      />
      <text x="8" y="28" fill="#77ede2">
        DAY
      </text>
      <text x="274" y="154">
        NIGHT
      </text>
    </>
  );
}
export function AtlasDisclosure(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="explorer-secondary"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Explore ground, Earth, air &amp; space</summary>
      {open && <VerticalAtlas {...p} />}
    </details>
  );
}
export function VerticalAtlas(p: Props) {
  const [mode, setMode] = useState<(typeof modes)[number]>("Earth");
  const [minute, setMinute] = useState<number | null>(null);
  const [point, setPoint] = useState(0),
    [sample, setSample] = useState(0);
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const [month, setMonth] = useState("");
  const sceneDay = useMemo(
    () => currentKansasCalendarDay(new Date(p.at)),
    [p.at],
  );
  const day = month ? sceneDay.slice(0, 5) + month + "-15" : sceneDay;
  const { startMs, durationMs } = useMemo(
    () => kansasLocalDayInterval(day),
    [day],
  );
  const steps = Math.round(durationMs / 60000);
  const m =
    minute === null
      ? month
        ? Math.floor(steps / 2)
        : Math.floor((p.at - startMs) / 60000)
      : Math.min(minute, steps - 1);
  const time = startMs + m * 60000;
  const solar = mode === "Earth" || mode === "Space";
  const sun = useMemo(() => {
    try {
      return solar ? solarPositionAt(time, p.lat, p.lon) : null;
    } catch {
      return null;
    }
  }, [solar, time, p.lat, p.lon]);
  const track = useMemo(() => {
    if (mode !== "Space") return [];
    try {
      return range(97).map(
        (i) =>
          solarPositionAt(startMs + (durationMs * i) / 96, p.lat, p.lon)
            .elevationDegrees,
      );
    } catch {
      return [];
    }
  }, [mode, startMs, durationMs, p.lat, p.lon]);
  const wind = p.present && p.enabled && p.state === "READY" ? p.wind : null;
  const rows = wind?.samples ?? [];
  const data = p.profile;
  const ground = mode === "Ground";
  const n = ground ? data.length : rows.length;
  const index = Math.max(0, Math.min(n - 1, ground ? sample : point));
  let title = "",
    value = "",
    note = "",
    chart = null;
  const coord = (lat: number, lon: number) =>
    lat.toFixed(2) + "° lat · " + lon.toFixed(2) + "° lon";
  if (solar) {
    title = mode === "Earth" ? "Daylight on Earth" : "Solar path";
    if (sun) {
      const el = sun.elevationDegrees;
      value =
        el.toFixed(1) +
        "° elevation · " +
        sun.azimuthDegrees.toFixed(1) +
        "° azimuth";
      note =
        "NREL SPA · " +
        coord(p.lat, p.lon) +
        " · " +
        new Date(time).toISOString().slice(0, 16).replace("T", " ") +
        " UTC";
      if (mode === "Earth") {
        chart = (
          <Globe
            lat={p.lat}
            lon={p.lon}
            delta={sun.declinationDegrees}
            sub={sun.subsolarLongitudeDegrees}
          />
        );
        note +=
          " · White dot marks map center. Gold curve marks the day/night boundary. A gold dot marks the point directly under the Sun when visible.";
      } else if (track.length) {
        const x = 24 + (272 * m) / steps,
          y = 88 - el * 0.78;
        chart = (
          <>
            {track.slice(0, -1).map((a, i) => (
              <rect
                key={i}
                x={24 + (i * 272) / 96}
                y="12"
                width={272 / 96}
                height="151"
                fill={a > 0 ? "#faba52" : a > -6 ? "#b58ed9" : "#08182a"}
                opacity={a > 0 ? 0.11 : a > -6 ? 0.22 : 0.36}
              />
            ))}
            <path d="M24 88H296" stroke="#d8effb" strokeDasharray="3 4" />
            <text x="4" y="84">
              0°
            </text>
            <path
              d={
                "M" +
                track
                  .map((v, i) => 24 + (i * 272) / 96 + "," + (88 - v * 0.78))
                  .join(" L")
              }
              fill="none"
              stroke="#ffcb76"
              strokeWidth="2.5"
            />
            <path d={`M${x} 12V163`} stroke="#ffdc86" opacity=".45" />
            <circle cx={x} cy={y} r="16" fill="#ffd06b" opacity=".18" />
            <circle cx={x} cy={y} r="6" fill="#ffde8b" />
            <text x="24" y="172">
              00h
            </text>
            <text x="296" y="172" textAnchor="end">
              Next 00h CT
            </text>
          </>
        );
        note +=
          " · Dashed line marks the horizon. Shading samples daylight, civil twilight and darker hours at 1/96-day intervals.";
      }
    } else note = "Solar calculation unavailable.";
  } else if (ground) {
    title = "Terrain transect";
    note =
      "Draw a line, finish it and choose Preview display profile in Terrain investigation.";
    if (n) {
      const heights = data.map((d) => d.elevationMeters),
        low = Math.min(...heights),
        high = Math.max(...heights);
      const d = data[index];
      const delta = d.elevationMeters - data[0].elevationMeters;
      value =
        d.elevationMeters.toFixed(1) +
        " m · " +
        d.distanceMiles.toFixed(2) +
        " mi · " +
        (delta > 0 ? "+" : "") +
        delta.toFixed(1) +
        " m from first";
      note =
        "Last renderer preview · unexaggerated samples only. Vertical scale fits the range. Missing readings are omitted.";
      chart = (
        <>
          {data.map((v, i) => {
            const x =
                26 + (268 * v.distanceMiles) / (data[n - 1].distanceMiles || 1),
              y = 136 - (105 * (v.elevationMeters - low)) / (high - low || 1);
            return (
              <g data-point="" key={i} onClick={() => setSample(i)}>
                <path
                  d={`M${x} 150V${y}`}
                  stroke={i === index ? "#ffd785" : "#53cfbf"}
                  strokeWidth="3"
                />
                <circle
                  cx={x}
                  cy={y}
                  r={i === index ? 5 : 3}
                  fill={i === index ? "#ffd785" : "#baffeb"}
                />
              </g>
            );
          })}
          <text x="12" y="18">
            {high.toFixed(1)} m max
          </text>
          <text x="12" y="170">
            {low.toFixed(1)} m min
          </text>
        </>
      );
    }
  } else {
    title = "Wind at 10 meters";
    note = !p.present
      ? "Return to the present to view forecasts."
      : !p.enabled
        ? "Enable wind to load the Kansas forecast."
        : p.state === "ERROR"
          ? "Forecast unavailable. Check the Kansas extent."
          : "Waiting for forecast samples.";
    if (wind && n) {
      const w = rows[index];
      value =
        w.speedMetersPerSecond === 0
          ? "Calm"
          : (w.speedMetersPerSecond * 2.23694).toFixed(1) +
            " mph toward " +
            (Math.round(w.windToDegrees) % 360) +
            "°";
      note =
        wind.model +
        " · valid " +
        wind.validTimeUtc +
        " · " +
        coord(w.latitude, w.longitude) +
        ". North up. Arrows show travel direction.";
      const fastest = Math.max(...rows.map((row) => row.speedMetersPerSecond));
      note += " Ring size compares speeds within this frame.";
      const lats = rows.map((r) => r.latitude),
        lons = rows.map((r) => r.longitude);
      const pos = (v: number, a: number[]) =>
        Math.max(...a) === Math.min(...a)
          ? 0.5
          : (v - Math.min(...a)) / (Math.max(...a) - Math.min(...a));
      chart = (
        <>
          {rows.map((v, i) => (
            <g
              key={i}
              data-point=""
              onClick={() => setPoint(i)}
              transform={`translate(${22 + 276 * pos(v.longitude, lons)} ${152 - 128 * pos(v.latitude, lats)}) rotate(${v.windToDegrees})`}
            >
              {v.speedMetersPerSecond > 0 && (
                <circle
                  r={10 + (9 * v.speedMetersPerSecond) / fastest}
                  fill="#4aabc4"
                  fillOpacity={0.06 + (0.28 * v.speedMetersPerSecond) / fastest}
                  stroke="#6bd2df"
                  strokeOpacity=".65"
                />
              )}
              <circle r="10" fill={i === index ? "#ffcc77" : "transparent"} />
              {v.speedMetersPerSecond === 0 ? (
                <circle r="2" fill={i === index ? "#162234" : "white"} />
              ) : (
                <path
                  d="M0 7V-6M-4 -2L0 -7 4 -2"
                  fill="none"
                  strokeWidth="2"
                  stroke={i === index ? "#102339" : "#7fe5ff"}
                />
              )}
            </g>
          ))}
        </>
      );
    }
  }
  return (
    <div className="kfm-va" data-vertical-atlas="">
      <div role="group" aria-label="Explore by realm">
        {modes.map((v) => (
          <button
            type="button"
            key={v}
            aria-pressed={mode === v}
            onClick={() => setMode(v)}
          >
            {v}
          </button>
        ))}
      </div>
      <strong>{title}</strong>
      {solar && (
        <div role="group" aria-label="Seasonal study on the 15th">
          {["Jan", "Apr", "Jul", "Oct"].map((label, i) => {
            const selected = String(i * 3 + 1).padStart(2, "0");
            return (
              <button
                key={label}
                type="button"
                aria-pressed={month === selected}
                onClick={() => {
                  setMonth(selected);
                  setMinute(Math.min(1439, m));
                }}
              >
                {label} 15
              </button>
            );
          })}
        </div>
      )}
      {chart && (
        <svg
          viewBox="0 0 320 180"
          role="img"
          aria-label={title + " · " + value}
        >
          <defs>
            <radialGradient id={id}>
              <stop stopColor="#194568" />
              <stop offset="1" stopColor="#061222" />
            </radialGradient>
          </defs>
          <rect width="320" height="180" rx="10" fill={`url(#${id})`} />
          {solar &&
            range(68).map((i) => (
              <circle
                key={i}
                cx={(i * 139) % 320}
                cy={(i * i * 37 + 7 * i) % 179}
                r={i % 3 ? 0.6 : 1}
                fill="#d4edff"
                opacity=".55"
              />
            ))}
          {chart}
        </svg>
      )}
      {value && <b>{value}</b>}
      {chart && (solar || n > 1) && (
        <label>
          {solar
            ? new Date(time).toLocaleTimeString("en-US", {
                timeZone: "America/Chicago",
                hour: "numeric",
                minute: "2-digit",
                timeZoneName: "short",
              })
            : "Sample " + (index + 1) + " of " + n}
          <input
            type="range"
            aria-label={solar ? "Solar study minute" : "Sample"}
            min={0}
            max={solar ? steps - 1 : n - 1}
            value={solar ? m : index}
            onChange={(e) =>
              (solar ? setMinute : ground ? setSample : setPoint)(
                Number(e.target.value),
              )
            }
          />
        </label>
      )}
      <small>{note}</small>
      <div>
        {solar && (
          <button
            type="button"
            onClick={() => {
              setMinute(null);
              setMonth("");
            }}
            disabled={!month && minute === null}
          >
            Use scene time
          </button>
        )}
        {mode === "Earth" && (
          <button type="button" onClick={p.globe}>
            Open globe
          </button>
        )}
        {ground && (
          <button type="button" disabled={!p.start} onClick={p.start}>
            {p.start ? "Start transect" : "Drawing transect"}
          </button>
        )}
        {mode === "Air" && p.present && (
          <>
            <button type="button" onClick={p.toggle}>
              {p.enabled ? "Hide" : "Show"} wind
            </button>
            {p.enabled && p.state === "ERROR" && (
              <button type="button" onClick={p.retry}>
                Retry
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
