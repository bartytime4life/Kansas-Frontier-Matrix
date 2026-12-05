"use client";
import { useEffect, useMemo, useState } from "react";
import { createAviationSession, aviationQuestion } from "./aviation-session.mjs";

/** Bounded held control inside the existing map. No competing Explorer surface. */
export function AviationControl({ contextKey }: { contextKey: string }) {
  const [open, setOpen] = useState(false), [county, setCounty] = useState("ELLSWORTH"), [edition, setEdition] = useState("present");
  const session = useMemo(() => ({ contextKey, ...createAviationSession() }), [contextKey]);
  const [availability, setAvailability] = useState(() => ({ session, busy: false, status: "HELD · No reviewed aviation release is available." }));
  const busy = availability.session === session && availability.busy;
  const status = availability.session === session ? availability.status : "HELD · Map context changed. No released aviation features.";
  const setStatus = (status: string) => setAvailability(previous => previous.session === session ? { ...previous, status } : previous);
  const retire = () => { session.retire(); setAvailability({ session, busy: false, status: "HELD · Selection changed. No released aviation features." }); };
  useEffect(() => () => session.retire(), [session]);
  const check = async () => {
    const token = session.begin(); setAvailability({ session, busy: true, status: "Checking released aviation availability…" });
    try {
      const query = new URLSearchParams({ county: county.trim().toUpperCase(), edition });
      const response = await fetch(`/api/aviation/airports?${query}`, { signal: token.signal, cache: "no-store" });
      const value = await response.json();
      if (token.current()) setStatus(value.envelope?.reason_code === "AVIATION_RELEASE_PROFILE_REQUIRED"
        ? "HELD · No reviewed FAA aviation release is available."
        : "Unavailable · aviation query could not be completed.");
    } catch { if (token.current()) setStatus("Unavailable · aviation service could not be reached."); }
    finally { if (token.current()) setAvailability(previous => previous.session === session ? { ...previous, busy: false } : previous); }
  };
  return <details open={open} className="aviation-control" onToggle={e => { const visible = e.currentTarget.open; setOpen(visible); if (!visible) retire(); }}>
    <summary>Aviation research · held</summary>
    <div className="aviation-control-body">
    <p>Research/context only. Not for navigation or flight planning.</p>
    <label>County association<input value={county} maxLength={64} onChange={e => { retire(); setCounty(e.target.value); }} /></label>
    <label>Reference edition<select value={edition} onChange={e => { retire(); setEdition(e.target.value); }}><option value="present">Present · released editions</option><option value="2026-10-01">2026-10-01 · candidate held</option></select></label>
    <button disabled={busy} onClick={() => void check()}>Check availability</button>
    <button onClick={() => { retire(); setEdition("present"); }}>Present</button>
    <p role="status" aria-live="polite">{status}</p>
    <details><summary>Evidence & AI</summary><p>No released feature is selected. Evidence lookup and reports require a stable feature ID and a resolved EvidenceBundle. Observation playback is unavailable.</p>
      <p>You are interacting with AI. Aviation answers require released evidence.</p>
      <button onClick={() => { retire(); const answer = aviationQuestion("county-airports", { county, edition }); setStatus(`${answer.outcome} · No released airport evidence is available for this query.`); }}>Ask AI about this county</button>
      <p>OpenSky operational integration requires written permission. Independent feeds require their own admission and coverage review.</p>
      <a href="https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/" target="_blank" rel="noreferrer">FAA editions and product documentation ↗</a>
    </details>
    </div>
  </details>;
}
