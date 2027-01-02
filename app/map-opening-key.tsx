"use client";
import { useEffect, useState } from "react";
import { renderMapKeys } from "./category-dock-shared";
import type { MapKey } from "./map-keys";

type Props = Readonly<{
  title: string;
  /** When the things on the map were seen, counted or drawn. */
  dates: readonly string[];
  reading?: string | null;
  keys: readonly MapKey[];
  /** A provider's own color bar, for a picture whose colors the site does not choose. */
  legend?: Readonly<{ src: string; alt: string; text: string }>;
  sources: readonly Readonly<{ name: string; url: string }>[];
  /** Said in place of the key when the map itself could not load. */
  failed?: string | null;
  onRetry?: () => void;
  offLabel: string;
  onOff: () => void;
  onTools?: () => void;
}>;

/** The drought categories run from light to dark, so they read as one bar with its names beneath. */
const isScale = (key: MapKey) => key.id === "usdm";

/** What the open map shows, its colors and its date, along the map's lower edge: below Kansas, never over the middle of it. */
export function MapOpeningKey({ title, dates, reading, keys, legend, sources, failed, onRetry, offLabel, onOff, onTools }: Props) {
  const [legendFailed, setLegendFailed] = useState(false);
  const scale = keys.find(isScale), others = keys.filter(key => key !== scale);
  return <aside className="map-opening-key" aria-label={`${title}: key and date`}>
    <header>
      <div><strong>{title}</strong>{dates.map(date => <span key={date}>{date}</span>)}</div>
      <button type="button" onClick={onOff}>{offLabel}</button>
    </header>
    {failed ? <p role="alert">{failed}{onRetry && <button type="button" onClick={onRetry}>Try again</button>}</p> : <>
      {reading && <p role="status">{reading}</p>}
      {scale && <ul className="map-opening-key-scale" aria-label="Map colors, least to most dry">{scale.items.map(item =>
        <li key={item.label}><i aria-hidden="true" style={{ background: item.color }} /><span>{item.label.replace(/^D\d | drought$/gi, "")}</span></li>)}</ul>}
      {others.length > 0 && <div className="map-opening-key-list">{renderMapKeys(others)}</div>}
      {legend && <div className="map-opening-key-legend">{/* The provider draws this bar; its colors are not ours to redraw. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {!legendFailed && <img src={legend.src} alt={legend.alt} width="272" height="21" onError={() => setLegendFailed(true)} />}<span>{legend.text}</span></div>}
    </>}
    <footer><small>Source: {sources.map((source, i) => <span key={source.url}>{i > 0 && ", "}<a href={source.url} target="_blank" rel="noreferrer">{source.name}</a></span>)}</small>
      {onTools && <button type="button" onClick={onTools}>More tools</button>}</footer>
  </aside>;
}

/** How long a missing background is spelled out before the status bar goes back to its two words. */
const NOTICE_MS = 12_000;

/** One line in the status bar, off the map. It goes away by itself, or as soon as the background arrives. The map's own status line reads it aloud. */
export function BackgroundNotice({ message }: { message: string }) {
  const [read, setRead] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setRead(true), NOTICE_MS); return () => window.clearTimeout(timer); }, []);
  return read ? null : <span className="background-notice">{message}</span>;
}
