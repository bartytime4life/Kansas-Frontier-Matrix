"use client";
// What an acre gave in one county, year by year, for one of the four big crops.
import { useState } from "react";
import { THING } from "../../chart-colors.mjs";
import { CountyPick } from "../../county-pick";
import { keepInAddress } from "../../kept-in-address";
import { LabControls, LabOpening, LabPicture, LabSay } from "../../labs/lab-frame.jsx";
import RowsOverTime from "../../labs/rows-over-time.jsx";

export type CropYields = Readonly<{ id: string; name: string; first: number; yields: (number | null)[] }>;
const COLOR: Record<string, string> = { winter_wheat: THING.wheat, corn: THING.corn, sorghum: THING.sorghum, soybeans: THING.soybeans };
const said = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });

export function YieldPicture({ county, counties, crops, start }: { county: { slug: string; name: string }; counties: readonly { slug: string; name: string }[]; crops: readonly CropYields[]; start: string }) {
  const [chosen, setChosen] = useState(start), crop = crops.find(item => item.id === chosen) ?? crops[0], { first, yields } = crop, name = crop.name.toLowerCase();
  const best = yields.reduce<number>((most, value, i) => value !== null && value > (yields[most] ?? -1) ? i : most, 0), latest = yields.findLastIndex(value => value !== null), top = yields[best] ?? 0, step = [5, 10, 20, 50].find(size => top / size <= 4) ?? 100;
  return <LabOpening question="How much grain does an acre give?">
    <LabPicture note={"One bar is one harvest, in bushels an acre. Striped years were not published."}>
      <RowsOverTime key={`${county.slug}-${crop.id}`} dates={yields.map((_, i) => String(first + i))} rows={[{ name: "", items: yields.map(value => value === null ? null : [[0, value, COLOR[crop.id]]]) }]} max={top * 1.08}
        lines={Array.from({ length: Math.floor(top / step) }, (_, i) => ({ at: (i + 1) * step, label: `${(i + 1) * step}` }))} marks={yields.flatMap((_, i) => (first + i) % 10 ? [] : [{ i, text: String(first + i) }])} chosen={latest}
        name={`${crop.name} in ${county.name}, bushels an acre by year`} tell={(at: number) => { const value = yields[at]; return `${first + at}: ${value === null ? "not published" : `${said(value!)} bushels an acre`}`; }} />
    </LabPicture>
    <LabSay>An acre of {name} in {county.name} gave <strong>{said(yields[latest]!)} bushels in {first + latest}</strong>{latest < yields.length - 1 && ", the newest figure"}. {best === latest ? "That is its best year on record." : <>Its best year was {first + best}, with <strong>{said(top)}</strong>.</>}</LabSay>
    <LabControls><CountyPick chosen={county.slug} counties={counties} />
      <label>Crop<select value={crop.id} onChange={event => { setChosen(event.target.value); keepInAddress("crop", event.target.value === crops[0].id ? null : event.target.value); }}>{crops.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></LabControls>
  </LabOpening>;
}
