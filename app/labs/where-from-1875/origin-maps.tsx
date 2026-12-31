"use client";
import type { ReactNode } from "react";
import { anyText, oneOf, useKept } from "../../kept-in-address";
import { CountyMap, MapKey } from "../county-map";
import look from "../county-map.module.css";
import styles from "../history-timelines/timelines.module.css";
import { LabChoice, LabControls, LabEnd, LabMore, LabOpening, LabPart, LabPicture, LabSay } from "../lab-frame.jsx";
import { birthplaces, BORN_LEADERS, bornLeader, bornLeaderColor, bornName, bornShare, cameFrom, elsewhere, FEWEST, SETTLED, SHORT, WHERE_BORN, type Born } from "./where-born-model";
import { CLASS_LABELS, COUNTED, gap, leader, leaderColor, LEADERS, NO_TABLE, NONE, originName, OTHER_LEADER, RAMP, shadeClass, share, sources, WHERE_FROM, type Counted } from "./where-from-model";

const whole = new Intl.NumberFormat("en-US"), LEADING = "leading";
const percent = (value: number) => value > 0 && value < 0.1 ? "under 0.1%" : `${value.toFixed(1)}%`;
const NOW: Record<string, string> = { Davis: "Davis County is now Geary County.", Arapahoe: "Arapahoe is now part of Haskell County.", Buffalo: "Buffalo is now mostly part of Finney County.", Foote: "Foote is now part of Gray County.", Kansas: "Kansas County is now Morton County.", Sequoyah: "Sequoyah is now part of Finney County." };

/** Both censuses, asked the same way. `usable` counties have figures; the others are drawn and say why they do not. */
type Census<C> = {
  counties: { name: string; path: string }[]; usable: C[]; places: { code: string; name: string }[]; total: Record<string, number>; first: (county: C) => string; part: (county: C, code: string) => number;
  people: (county: C, code: string) => number; place: (code: string) => string; color: (code: string) => string; leaders: readonly { label: string; color: string }[]; without: string; absent: (name: string) => string; phrase: (code: string) => string; all: string; key: string;
};
const FROM: Census<Counted> = { counties: WHERE_FROM.counties, usable: COUNTED, places: WHERE_FROM.origins, total: WHERE_FROM.total, first: leader, part: share, people: (county, code) => county.from[code] ?? 0, place: originName, color: leaderColor, leaders: [...LEADERS, OTHER_LEADER],
  without: "No table", absent: () => "no table in the book", phrase: code => code === "K" ? "were born in Kansas" : code === "N" ? "gave no answer" : `came from ${originName(code)}`, all: "Most common starting point", key: "Came from" };
const BORN: Census<Born> = { counties: WHERE_BORN.counties, usable: SETTLED, places: WHERE_BORN.places, total: WHERE_BORN.total, first: bornLeader, part: bornShare, people: (county, code) => county.born[code] ?? 0, place: bornName, color: bornLeaderColor, leaders: BORN_LEADERS,
  without: `Under ${FEWEST} people`, absent: name => `only ${whole.format(WHERE_BORN.counties.find(county => county.name === name)!.counted)} people`, phrase: code => `were born in ${bornName(code)}`, all: "Most common birthplace outside Kansas", key: "Born in" };

function Detail1875({ county, link }: { county: Counted; link?: string }) {
  return <>
    <p className={styles.status}>{whole.format(county.counted)} people in the table. {whole.format(county.from.K ?? 0)} were born in Kansas.{county.name === "Davis" ? ` ${NOW.Davis}` : ""}{county.name === "Wabaunsee" ? " The Nebraska figure cannot be read in either scan and is left out." : ""}</p>
    {gap(county) !== 0 && <p className={styles.note}>The book’s own figures do not agree here. The table adds up to {whole.format(Math.abs(gap(county)))} {gap(county) < 0 ? "fewer" : "more"} than the {whole.format(county.beside)} males and females printed beside it.</p>}
    <div className={styles.scroll}><table className={styles.table}><thead><tr><th scope="col">Came from</th><th scope="col" className={styles.number}>People</th><th scope="col" className={styles.number}>Share</th></tr></thead>
      <tbody>{sources(county).slice(0, 10).map(row => <tr key={row.code}><td>{originName(row.code)}</td><td className={styles.number}>{whole.format(row.people)}</td><td className={styles.number}>{percent(share(county, row.code))}</td></tr>)}</tbody></table></div>
    <p className={styles.note}>{sources(county).length > 10 ? "The ten largest are shown. All are in the download. " : ""}<a href={county.page}>See the page scan</a>{link && <> · <a href={link}>Open the county page</a></>}</p>
  </>;
}
function Detail1880({ county, link }: { county: Born; link?: string }) {
  return <>
    <p className={styles.status}>{whole.format(county.counted)} people. {whole.format(county.born.K ?? 0)} were born in Kansas.{NOW[county.name] ? ` ${NOW[county.name]}` : ""}</p>
    {birthplaces(county).length > 0 && <div className={styles.scroll}><table className={styles.table}><thead><tr><th scope="col">Born in</th><th scope="col" className={styles.number}>People, 1880</th><th scope="col" className={styles.number}>Share, 1880</th><th scope="col" className={styles.number}>Came from there, 1875</th></tr></thead>
      <tbody>{birthplaces(county).slice(0, 10).map(row => { const before = cameFrom(county, row.code); return <tr key={row.code}><td>{bornName(row.code)}</td><td className={styles.number}>{whole.format(row.people)}</td><td className={styles.number}>{percent(bornShare(county, row.code))}</td><td className={styles.number}>{before === null ? "–" : percent(before)}</td></tr>; })}</tbody></table></div>}
    <p className={styles.note}>{whole.format(elsewhere(county))} more were born in places the book does not list by county. A dash means 1875 has no matching figure. County lines may have moved between the two counts.{link && <> <a href={link}>Open the county page</a></>}</p>
  </>;
}

function Origins<C extends { name: string; path: string; counted: number; fips: string | null }>({ year, census, view, picked, size, links, setYear, setView, setPicked, detail, look: things, sources: words, downloads }: {
  year: 1875 | 1880; census: Census<C>; view: string; picked: string | null; size: { width: number; height: number }; links: Record<string, string>; setYear: (year: 1875 | 1880) => void; setView: (view: string) => void; setPicked: (name: string | null) => void;
  detail: (county: C, link?: string) => ReactNode; look: ReactNode; sources: ReactNode; downloads: ReactNode;
}) {
  const leading = view === LEADING, find = (name: string | null) => census.usable.find(county => county.name === name), chosen = find(picked), drawn = census.counties.find(county => county.name === picked);
  const ranked = [...census.usable].sort((a, b) => leading ? b.counted - a.counted : census.part(b, view) - census.part(a, view)), first = ranked[0], shown = chosen ?? first;
  const order = [...ranked.map(county => county.name), ...census.counties.map(county => county.name).filter(name => !find(name))];
  const text = (county: C) => { const code = leading ? census.first(county) : view; return `${census.place(code)}, ${leading ? "" : `${whole.format(census.people(county, code))} people, `}${percent(census.part(county, code))}`; };
  const color = (name: string) => { const county = find(name); if (!county) return NO_TABLE; if (leading) return census.color(census.first(county)); const shade = shadeClass(census.part(county, view)); return shade === null ? NONE : RAMP[shade]; };
  const led = (code: string) => census.usable.filter(county => census.first(county) === code).length;
  const items: [string, string][] = leading ? census.leaders.map(item => [item.color, item.label]) : [...RAMP.map((shade, i): [string, string] => [shade, CLASS_LABELS[i]]), [NONE, "None"]];
  return <div className={look.lab}>
    <LabOpening question="Where did Kansans come from?">
      <LabPicture kansas note={<MapKey title="" items={[...items, [NO_TABLE, census.without]]} />}>
        <CountyMap counties={census.counties.map(county => ({ fips: county.name, name: `${county.name} County`, path: county.path }))} width={size.width} height={size.height} order={order} picked={drawn ? picked : null} onPick={setPicked} color={color}
          label={`County in ${year}. The arrow keys go from the ${leading ? "county with the most people" : "largest share"} to the ${leading ? "fewest" : "smallest"}.`} tell={name => { const county = find(name); return `${name} County, ${year}: ${county ? text(county) : census.absent(name)}`; }}
          mark={leading ? name => { const county = find(name), code = county && census.first(county); return code ? SHORT[code] ?? code : ""; } : undefined} />
      </LabPicture>
      <LabSay>{chosen ? leading ? <>In <strong>{year}</strong>, {whole.format(census.people(chosen, census.first(chosen)))} of {whole.format(chosen.counted)} people in {chosen.name} County <strong>{census.phrase(census.first(chosen))}</strong>, the largest listed group.</> : <>In <strong>{year}</strong>, <strong>{whole.format(census.people(chosen, view))}</strong> of {whole.format(chosen.counted)} people in {chosen.name} County {census.phrase(view)}.</>
        : drawn ? <>In <strong>{year}</strong>, {drawn.name} County has {census.absent(drawn.name)}.</>
        : leading ? year === 1875 ? <>In <strong>1875</strong>, Illinois was the most common starting point in <strong>{led("IL")}</strong> of {census.usable.length} counties.</> : <>In <strong>1880</strong>, Illinois was the most common birthplace outside Kansas in <strong>{led("IL")}</strong> of {census.usable.length} counties, and Ohio in <strong>{led("OH")}</strong>.</>
        : <>In <strong>{year}</strong>, <strong>{whole.format(census.total[view])}</strong> people {census.phrase(view)}. The largest share was in {first.name} County, {percent(census.part(first, view))}.</>}</LabSay>
      <LabControls>
        <LabChoice label="Census" value={year} options={[[1875, "Came from, 1875"], [1880, "Born in, 1880"]]} onChange={setYear} />
        <label>Place<select value={view} onChange={event => setView(event.target.value)}><option value={LEADING}>{census.all}</option>{census.places.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}</select></label>
      </LabControls>
      <LabMore><label>County<select value={chosen?.name ?? ""} onChange={event => setPicked(event.target.value || null)}><option value="">All of Kansas</option>{[...census.usable].sort((a, b) => a.name.localeCompare(b.name)).map(county => <option key={county.name}>{county.name}</option>)}</select></label></LabMore>
    </LabOpening>

    <LabPart title="One county, place by place" hint={`${shown.name} County, ${year}`}><section id="origins-county" className={look.part}>{detail(shown, shown.fips ? links[shown.fips] : undefined)}</section></LabPart>
    <LabPart title="Every county" hint={`${ranked.length} in ${year}`}><section id="origins-table" className={look.part}><div className={styles.scroll}><table className={styles.table}>
      <thead><tr><th scope="col">County</th><th scope="col">{leading ? census.all : view === "K" || view === "N" ? census.place(view) : `${census.key} ${census.place(view)}`}</th><th scope="col" className={styles.number}>People counted</th></tr></thead>
      <tbody>{(leading ? [...census.usable].sort((a, b) => a.name.localeCompare(b.name)) : ranked).map(county => <tr key={county.name}><td>{county.name}</td><td>{text(county)}</td><td className={styles.number}>{whole.format(county.counted)}</td></tr>)}</tbody>
    </table></div></section></LabPart>
    <LabPart title="Things to look for"><section id="origins-look" className={look.words}>{things}</section></LabPart>
    <LabPart title="Sources and method"><section id="origins-sources" className={look.words}>{words}</section></LabPart>
    <LabEnd>{downloads}</LabEnd>
  </div>;
}

export function OriginMaps({ links, look: things, sources: words, downloads, ...size }: { width: number; height: number; links: Record<string, string>; look: ReactNode; sources: ReactNode; downloads: ReactNode }) {
  const [year, setYear] = useKept<1875 | 1880>("census", 1875, text => text === "1880" ? 1880 : undefined), [picked, setPicked] = useKept<string | null>("county", null, anyText(40));
  const [from, setFrom] = useKept("from", LEADING, oneOf(WHERE_FROM.origins.map(item => item.code))), [born, setBorn] = useKept("born", LEADING, oneOf(WHERE_BORN.places.map(item => item.code)));
  const shared = { year, picked, size, links, setYear, setPicked, look: things, sources: words, downloads };
  return year === 1875 ? <Origins {...shared} census={FROM} view={from} setView={setFrom} detail={(county, link) => <Detail1875 county={county} link={link} />} /> : <Origins {...shared} census={BORN} view={born} setView={setBorn} detail={(county, link) => <Detail1880 county={county} link={link} />} />;
}
