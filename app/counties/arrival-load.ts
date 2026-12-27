// Fetches what one county's arrival draws and starts the 3D. Loaded only on a county page, after its picture is up.
import { drawn, type ArriveMap } from "../arrive-model";
import kansas from "../arrive/kansas.generated.json";
import type { Rivers, Surface } from "../light-table-model";
import type { ArrivalProps } from "./arrival";
import { startArrival, type Inset, type Tag } from "./arrival-scene";

const read = async <T>(href: string) => { const response = await fetch(href); if (!response.ok) throw new Error("A file did not load."); return await response.json() as T; };

export async function loadArrival({ host, props, named, space, onTags, onLost }: { host: HTMLElement; props: ArrivalProps; named: ReadonlyMap<string, string>; space: () => { line: Inset; end: Inset }; onTags: (tags: readonly Tag[]) => void; onLost: () => void }) {
  const map = kansas as unknown as ArriveMap & { counties: readonly { fips: string; slug: string }[] }, { fips, order, values, files } = props, fact = props.fact.at ? { ...props.fact, at: drawn(map, props.fact.at[0], props.fact.at[1]) } : props.fact;
  const [surface, streams, borders] = await Promise.all([read<Surface>(files.surface), read<Rivers>(files.rivers), fact.kind !== "borders" ? null : import("../kansas-county-map.generated.json")]);
  const figure = values && new Map(order.map((id, i) => [id, values[i]]));
  const scene = await startArrival({
    host, map, fips, fact, values: figure && map.counties.map(county => figure.get(county.fips) ?? null), ms: Date.now(), eras: borders?.default.eras ?? [], state: files.state, county: files.county,
    towns: surface.towns.map(([lon, lat, people, name]) => [...drawn(map, lon, lat), people, name] as const), rivers: streams.rivers.flatMap(river => river.lines.map(line => ({ name: river.name, order: river.order, line: line.map(point => drawn(map, ...point)) }))),
    named, space, onTags, onLost,
  });
  return { ...scene, slugAt: (x: number, y: number) => { const id = scene.countyAt(x, y); return map.counties.find(county => county.fips === id)?.slug ?? null; } };
}
export type Arrival = Awaited<ReturnType<typeof loadArrival>>;
