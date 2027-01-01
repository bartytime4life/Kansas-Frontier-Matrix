import type { Metadata } from "next";
import Link from "next/link";
import { FAMILY, ancestors, children, familyCounty, familyPath, largestFamilies, lifeYears, originCounts, otherLives, percent, tookIn, year, type FamilyCounty } from "../county-family-tree";
import { COUNTY_HISTORY_SOURCE, historyDate, readableChange } from "../county-history";
import { COUNTY_PAGES, countyPath, number } from "../county-pages";
import { PUBLIC_SITE_ORIGIN } from "../crawler-discovery";
import { countyPreview } from "../share-pictures";
import explore from "../explore/explore.module.css";
import { LabControls, LabEnd, LabOpening, LabPart, LabPicture, LabSay } from "../labs/lab-frame.jsx";
import { PickSelect } from "../pick-select";
import { BirthMap, FamilyMap, FamilyTreeChart, FamilyTreeList } from "./family-tree";
import styles from "./family-tree.module.css";

const title = "County family tree", description = "Pick a Kansas county to see which older counties it was created from, how much land each one gave, and which counties were later created from it. Includes the counties that no longer exist.";
const url = `${PUBLIC_SITE_ORIGIN}/county-family-tree`;
type Search = Promise<Record<string, string | string[] | undefined>>;
/** A link that names a county shows that county's own picture. */
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const { county } = await searchParams;
  return {
    title: `${title} · Kansas Frontier Matrix`, description, alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images: [{ url: `${PUBLIC_SITE_ORIGIN}/og-guided.png`, width: 1731, height: 909, alt: "Kansas Frontier Matrix map" }] },
    ...countyPreview(county, `${url}?county=${county}`, "its family tree"),
  };
}

// Shown until a visitor picks: Harvey County has parents and grandparents, and its tree fits on one screen.
const EXAMPLE = "harvey";
const TODAY = FAMILY.filter(county => !county.ended).sort((a, b) => a.name.localeCompare(b.name));
const DISSOLVED = FAMILY.filter(county => county.ended).sort((a, b) => a.name.localeCompare(b.name) || a.born.localeCompare(b.born));
const IDS = new Map(TODAY.map(county => [county.fips!, county.id]));
const PAGES = new Map(COUNTY_PAGES.map(county => [county.fips, countyPath(county)]));

const joined = (items: readonly string[]) => items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const to = (id: string, text: string) => <Link key={id} href={familyPath(id)} prefetch={false}>{text}</Link>;

function origin(county: FamilyCounty) {
  const { parents, openLand, born } = county, before = openLand?.before;
  const first = born === FAMILY[0].born;
  const from = parents.map(parent => `${parent.name} (${percent(parent.share)})`);
  if (openLand && parents.length) from.push(`land in no county (${percent(openLand.share)})`);
  return `${county.name} County was created on ${historyDate(born)}${first
    ? `. It was one of the first ${FAMILY.filter(other => other.born === born).length} counties of Kansas Territory, so no county came before it.`
    : parents.length ? `, from ${parents.length === 1 && !openLand ? parents[0].name : joined(from)}.` : ", from land that was in no county."}${before
    ? ` ${before.share >= 0.995 ? "That" : "Most of that"} land had been part of ${before.name} County until ${year(before.until)}.` : ""}`;
}

function ending(county: FamilyCounty) {
  if (!county.ended) return null;
  const when = historyDate(county.ended);
  if (county.kind === "territory") return `It ended on ${when}, when Kansas became a state and this land was left outside it. The land is in Colorado today.`;
  if (!county.wentTo.length) return `It ended on ${when}, and its land was in no county again.`;
  return `It was dissolved on ${when}. Its land went to ${joined(county.wentTo.map(part => county.wentTo.length === 1 ? part.name : `${part.name} (${percent(part.share)})`))}.`;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ county?: string | string[] }> }) {
  const { county: asked } = await searchParams;
  const picked = familyCounty(typeof asked === "string" ? asked : undefined), county = picked ?? familyCounty(EXAMPLE)!;
  const { id, name, parents, openLand } = county, younger = children(id), merged = tookIn(id), others = otherLives(county), alone = !ancestors(id).size && !younger.length;
  const counts = originCounts(), { boundaries } = COUNTY_HISTORY_SOURCE, page = county.ended ? undefined : PAGES.get(county.fips!);
  const gave = younger.length === 0 ? "No county was cut from it." : `${plural(younger.length, "county was", "counties were")} later cut from it.`;
  return <main className={`kfm-look ${explore.page} ${explore.pictured}`}><div className={explore.frame}>
    <LabOpening question="Which counties was yours cut from?">
      <LabPicture kansas note={<span className={styles.key}><span><i className={styles.keySelf} />{name}{county.ended && ", no longer a county"}</span>{parents.length > 0 && <span><i className={styles.keyOlder} />Older, it came from these</span>}{younger.length > 0 && <span><i className={styles.keyYounger} />Younger, cut from it</span>}</span>}><FamilyMap id={id} counties={IDS} /></LabPicture>
      <LabSay>{origin(county)} {gave}</LabSay>
      <LabControls>
      <form key={id} className={styles.pick} action="/county-family-tree">
        <label>County
          <PickSelect name="county" defaultValue={id}>
            <optgroup label="Today's counties">{TODAY.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>
            <optgroup label="Dissolved, or dissolved and created again later">{DISSOLVED.map(item => <option key={item.id} value={item.id}>{item.name}, {lifeYears(item)}</option>)}</optgroup>
          </PickSelect>
        </label>
        <button type="submit">Show tree</button>
      </form>
      </LabControls>
    </LabOpening>
    <LabPart title={`The ${name} tree`} hint="Who gave how much land" open><div className={styles.wide}>
      <section aria-labelledby="family-name">
        <h3 id="family-name">{name} County{county.ended && `, ${lifeYears(county)}`}</h3>
        <p>{origin(county)} {ending(county)}</p>
        <p>{younger.length === 0 ? "No county was created from it." : `${plural(younger.length, "county was", "counties were")} later created from it.`}
          {merged.length > 0 && <> It also took in land from {merged.length === 1 ? "a dissolved county" : "dissolved counties"}: {merged.map((item, i) => <span key={item.id}>{i > 0 && ", "}{to(item.id, item.name)} in {year(item.ended!)}</span>)}.</>}
          {county.names.length > 0 && ` It was called ${joined(county.names.map(old => `${old.name} until ${year(old.until)}`))}.`}
          {others.length > 0 && <> {county.ended ? "The county was created again later" : "An earlier county had the same name"}: {others.map((item, i) => <span key={item.id}>{i > 0 && ", "}{to(item.id, `${item.name}, ${lifeYears(item)}`)}</span>)}.</>}</p>
        <FamilyTreeChart id={id} />
        <FamilyTreeList id={id} />
        {!alone && <ul className={styles.key}>
          <li><i className={styles.keySelf} aria-hidden="true" />{name}</li>
          {parents.length > 0 && <li><i className={styles.keyOlder} aria-hidden="true" />Older counties it came from</li>}
          {younger.length > 0 && <li><i className={styles.keyYounger} aria-hidden="true" />Counties created from it</li>}
          <li className={styles.chartOnly}><i className={styles.keyGone} aria-hidden="true" />Dashed: dissolved</li>
          <li className={styles.chartOnly}>Thicker line: more of the new county&rsquo;s first land</li>
        </ul>}
      </section>
    </div></LabPart>
    <LabPart title={`${name} when it was created`} hint={year(county.born)}><div className={styles.wide}>
      <section aria-labelledby="birth-map">
          <h3 id="birth-map">{name} when it was created, {year(county.born)}</h3>
          <BirthMap id={id} />
          {parents.length > 0 && <ol className={styles.numbered}>{parents.map(parent => <li key={parent.id}>{to(parent.id, parent.name)}{parent.name !== familyCounty(parent.id)!.name && ` (later ${familyCounty(parent.id)!.name})`}: {percent(parent.share)}{parent.share < 0.995 && " of the first area"}</li>)}</ol>}
          <p className={styles.law}>The yellow line is the first boundary, about {number(county.areaSqMi)} square miles. {parents.length > 0 && "Blue is the older counties as they were the day before. "}{openLand && "Land with no blue was in no county. "}Thin lines are today&rsquo;s counties.</p>
          <p className={styles.law}>The atlas says: &ldquo;{readableChange(county.change)}&rdquo; {county.citation}</p>
        </section>
    </div></LabPart>
    <LabPart title="The largest families" hint="Which counties were cut up most"><div className={explore.article}>
      <ul className={styles.families}>{largestFamilies(3).map(({ county: item, count }) => <li key={item.id}>{to(item.id, item.ended ? `${item.name}, ${lifeYears(item)}` : item.name)}: {count} counties created from it</li>)}</ul>
      <p>Of today&rsquo;s {counts.total} counties, {counts.first} date from the first law in {year(FAMILY[0].born)}. Another {counts.fromCounties} were created entirely from older counties, {counts.open} from land in no county, and {counts.mixed} from both. A county that was dissolved and created again is counted by its latest creation.</p>
    </div></LabPart>
    <LabPart title="Sources and method"><div id="family-sources" className={explore.article}>
      <p>The tree covers how counties were created. Counties also traded land after they were created, and those trades are not in the tree. The county pages list every boundary change.</p>
      <p>The atlas names the older counties. The shares are measured here by laying each new county&rsquo;s first boundary over the boundaries of the day before, so read them as close estimates.</p>
      <p>&ldquo;In no county&rdquo; does not mean empty. Much of this land was home to Native nations, and county lines say nothing about who owned it or lived there. See the <Link href="/labs/treaty-lands">treaty map and timeline</Link>.</p>
      <p>Boundaries: <a href={boundaries.url}>{boundaries.title}</a>, {boundaries.publisher}, <a href={boundaries.termsUrl}>free for any lawful use</a>. The drawings are simplified from the atlas.</p>
    </div></LabPart>
    <LabEnd>{page && <Link href={page}>The {name} County page</Link>}<Link href="/labs/treaty-lands">Treaty map and timeline</Link></LabEnd>
  </div></main>;
}
