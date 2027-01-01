"use client";

// The radar of the last hour for the model. The newest picture comes when Weather is opened; the others only when somebody
// asks to see them. A picture that did not come is said to be missing, and no other one takes its place.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ArriveMap } from "../arrive-model";
import { isNoaaRadarManifest, NOAA_RADAR_FRAME_API_PATH, noaaRadarPictureUrl } from "../noaa-radar";
import { useFeed } from "../today/use-feed";
import { echoes } from "./radar-colors";
import { lastHour, radarBox, radarPace } from "./weather";

/** One picture, cut to the shape of Kansas. */
export type Picture = Readonly<{ time: string; image: HTMLCanvasElement; /** The parts of Kansas with rain or snow, and with any echo, from 0 to 1. */ rain: number; any: number }>;
const MINUTE = 60_000, TRIES = 3;

async function take(time: string, map: ArriveMap, small: boolean): Promise<Picture> {
  const width = small ? 768 : 1024, height = Math.round((width * map.height) / map.width);
  const response = await fetch(noaaRadarPictureUrl(time, radarBox(map), width, height), { signal: AbortSignal.timeout(20_000) });
  // The service answers a request it can't meet with words, not with a picture.
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) throw new Error("No picture");
  const sent = await createImageBitmap(await response.blob()), image = document.createElement("canvas"); image.width = width; image.height = height;
  const pen = image.getContext("2d", { willReadFrequently: true })!; pen.scale(width / map.width, height / map.height);
  const state = new Path2D(map.counties.map(county => county.path).join("")); pen.fill(state);
  const count = (data: Uint8ClampedArray) => { let many = 0; for (let i = 3; i < data.length; i += 4) if (data[i] > 127) many++; return many; }, land = count(pen.getImageData(0, 0, width, height).data);
  pen.globalCompositeOperation = "source-in"; pen.drawImage(sent, 0, 0, map.width, map.height); sent.close();
  return { time, image, ...echoes(pen.getImageData(0, 0, width, height).data, land) };
}

export function useRadar(map: ArriveMap | null, on: boolean, now: number) {
  const feed = useFeed(on && map ? NOAA_RADAR_FRAME_API_PATH : null, isNoaaRadarManifest, 2 * MINUTE);
  const [pictures, setPictures] = useState<ReadonlyMap<string, Picture | null>>(new Map()), [chosen, setChosen] = useState<string | null>(null), [asked, setAsked] = useState(false), [playing, setPlaying] = useState(false), busy = useRef(new Set<string>()), hour = useRef<readonly string[]>([]);
  const key = feed.data ? lastHour(feed.data.frames, now).join() : "", times = useMemo(() => key ? key.split(",") : [], [key]);
  // With nothing chosen, the newest picture that came is the one on the land. Until it is here, the one before it stays, under its own time.
  const arrived = times.findLastIndex(time => pictures.get(time)), wanted = chosen && times.length ? /* gone from the hour: the oldest left */ Math.max(0, times.indexOf(chosen)) : -1, at = wanted >= 0 ? wanted : arrived, time = times[at] ?? null, picture = (time && pictures.get(time)) || null;
  const load = useCallback((list: readonly string[]) => {
    if (!map) return;
    for (const time of list) if (!busy.current.has(time)) {
      busy.current.add(time);
      void take(time, map, innerWidth < 700).catch(() => null)/* A picture that has left the hour is let go, so an open page doesn't collect them. */ .then(picture => setPictures(own => new Map([...own, [time, picture] as const].filter(([other]) => hour.current.includes(other)))));
    }
  }, [map]);
  useEffect(() => {
    if (!on || !times.length) return;
    hour.current = times; for (const old of busy.current) if (!times.includes(old)) busy.current.delete(old);
    // A newest picture that failed lets the one before it be asked for, so a single bad answer doesn't empty the land.
    const from = times.length - 1, bad = [0, 1, 2].findIndex(back => pictures.get(times[from - back]) !== null);
    load(asked ? times : bad >= 0 && bad < TRIES ? times.slice(from - bad, from - bad + 1) : []);
  }, [on, times, asked, pictures, load]);

  // The newest picture follows the clock only when it came. Chosen and missing, it stays chosen, so the page can say so.
  const last = times.length - 1, lastCame = Boolean(pictures.get(times[last])), running = on && playing && at < last && at >= 0, next = times[at + 1], ready = Boolean(time && next && pictures.has(time) && pictures.has(next));
  useEffect(() => {
    if (!running || !ready) return;
    const timer = setTimeout(() => { if (at + 1 === last) setPlaying(false); setChosen(at + 1 === last && lastCame ? null : times[at + 1]); }, radarPace(times, at, matchMedia("(prefers-reduced-motion: reduce)").matches));
    return () => clearTimeout(timer);
  }, [running, ready, at, times, last, lastCame]);
  useEffect(() => { const gone = () => { if (document.hidden) setPlaying(false); }; document.addEventListener("visibilitychange", gone); return () => document.removeEventListener("visibilitychange", gone); }, []);
  const play = () => { if (running) { setPlaying(false); setChosen(time); return; } setAsked(true); if (at >= times.length - 1) setChosen(times[0]); setPlaying(true); };
  const choose = (index: number) => { setAsked(true); setPlaying(false); setChosen(index >= last && lastCame ? null : times[index]); };
  const stop = useCallback(() => { setPlaying(false); setChosen(null); }, []);
  const settled = time !== null && pictures.has(time), none = feed.failed && !feed.data || Boolean(feed.data) && !times.length || times.length > 0 && arrived < 0 && times.slice(-TRIES).every(item => pictures.get(item) === null);
  return { times, at, time, picture, running, play, choose, stop, /** No picture of the last hour can be had. */ none, /** The chosen picture was asked for and did not come. */ missing: settled && !picture, newest: wanted < 0 || at === last && lastCame };
}
