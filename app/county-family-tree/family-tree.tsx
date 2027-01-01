import Link from "next/link";
import { NODE, ancestors, children, familyCounty, familyPath, layoutTree, lifeYears, percent, type FamilyCounty } from "../county-family-tree";
import { KANSAS_MAP } from "../kansas-county-map";
import styles from "./family-tree.module.css";

const eraPaths = new Map(KANSAS_MAP.eras.map(era => [era.id, era]));
const county = (id: string) => familyCounty(id)!;
const spoken = (item: FamilyCounty) => `${item.name} County, ${item.ended ? `${lifeYears(item).replace("–", " to ")}, dissolved` : lifeYears(item)}`;

/** The tree on wide screens. Line width shows how much of the newer county's first land came from the older one. */
export function FamilyTreeChart({ id }: { id: string }) {
  const { nodes, links, columns, width, height } = layoutTree(id), at = new Map(nodes.map(node => [node.id, node]));
  const older = ancestors(id);
  if (columns === 1) return null;
  return <svg className={styles.tree} viewBox={`-2 -2 ${width + 4} ${height + 4}`} style={{ maxWidth: width + 4 }} role="group" aria-label={`Family tree of ${county(id).name} County, oldest counties on the left`}>
    {links.map(({ from, to, share }) => {
      const a = at.get(from)!, b = at.get(to)!, x1 = a.x + NODE.width, y1 = a.y + NODE.height / 2, y2 = b.y + NODE.height / 2, bend = (NODE.column - NODE.width) / 2;
      return <path key={`${from} ${to}`} className={styles.link} strokeWidth={1.5 + share * 6.5} d={`M${x1} ${y1}H${b.x - 2 * bend}C${b.x - bend} ${y1} ${b.x - bend} ${y2} ${b.x} ${y2}`}><title>{`${county(from).name} to ${county(to).name}: ${percent(share)}`}</title></path>;
    })}
    {nodes.map(({ id: node, x, y }) => {
      const item = county(node), tone = node === id ? styles.self : older.has(node) ? styles.older : styles.younger;
      const card = <g className={`${styles.node} ${tone}${item.ended ? ` ${styles.gone}` : ""}`} transform={`translate(${x} ${y})`}>
        <rect width={NODE.width} height={NODE.height} rx={9} />
        <text x={12} y={18}>{item.name}</text><text x={12} y={33} className={styles.years}>{lifeYears(item)}</text>
      </g>;
      return node === id ? <g key={node}>{card}</g> : <Link key={node} href={familyPath(node)} prefetch={false} aria-label={spoken(item)}>{card}</Link>;
    })}
  </svg>;
}

function OlderBranch({ id, seen }: { id: string; seen: readonly string[] }) {
  const { parents } = county(id);
  if (!parents.length) return null;
  return <ul>{parents.map(parent => {
    const item = county(parent.id);
    return <li key={parent.id}><Link href={familyPath(parent.id)} prefetch={false}>{item.name}</Link> <span>{lifeYears(item)} · gave {percent(parent.share)}</span>
      {!seen.includes(parent.id) && <OlderBranch id={parent.id} seen={[...seen, parent.id]} />}</li>;
  })}</ul>;
}

/** The same tree as nested lists, shown on phones where the chart would be too small to read. */
export function FamilyTreeList({ id }: { id: string }) {
  const younger = children(id), { name, parents } = county(id);
  if (!parents.length && !younger.length) return null;
  return <div className={styles.list}>
    {parents.length > 0 && <><h3>{name} was created from</h3><OlderBranch id={id} seen={[id]} /></>}
    {younger.length > 0 && <><h3>Created from {name}</h3><ul>{younger.map(({ county: item, share }) => <li key={item.id}><Link href={familyPath(item.id)} prefetch={false}>{item.name}</Link> <span>{lifeYears(item)} · {percent(share)} of its land</span></li>)}</ul></>}
  </div>;
}

/** The new county's first outline, laid over the counties in force the day before. Numbers match the list beside it. */
export function BirthMap({ id }: { id: string }) {
  const item = county(id), born = eraPaths.get(item.version)!, [x0, y0, x1, y1] = born.box;
  const size = Math.max(x1 - x0, (y1 - y0) * 1.5) * 1.7, w = Math.max(size, 120), h = w / 1.5, clip = `birth-${id}`;
  const x = (x0 + x1 - w) / 2, y = (y0 + y1 - h) / 2, text = w * 0.05;
  return <svg className={styles.birth} viewBox={`${x} ${y} ${w} ${h}`} role="img" aria-label={`Map of the first boundary of ${item.name} County${item.parents.length ? ` over ${item.parents.map(parent => parent.name).join(", ")}` : ""}`}>
    <defs><clipPath id={clip}><path d={born.path} /></clipPath></defs>
    {KANSAS_MAP.counties.map(today => <path key={today.fips} d={today.path} className={styles.today} />)}
    {item.parents.map(parent => <path key={parent.id} d={eraPaths.get(parent.version)!.path} className={styles.parent} />)}
    <g clipPath={`url(#${clip})`}>{item.parents.map(parent => <path key={parent.id} d={eraPaths.get(parent.version)!.path} className={styles.given} />)}</g>
    <path d={born.path} className={styles.outline} />
    {item.parents.length > 1 && item.parents.map((parent, i) => <text key={parent.id} x={parent.label[0]} y={parent.label[1]} fontSize={text}>{i + 1}</text>)}
  </svg>;
}

/** Today's counties, each a link, with the chosen county's relatives picked out and named. A touch stays at the top of the page. */
export function FamilyMap({ id, counties }: { id: string; counties: ReadonlyMap<string, string> }) {
  const chosen = county(id), older = new Set([...ancestors(id)].map(other => county(other)).filter(other => !other.ended).map(other => other.fips)), younger = new Set(children(id).filter(({ county: item }) => !item.ended).map(({ county: item }) => item.fips));
  const toneOf = (fips: string) => !chosen.ended && chosen.fips === fips ? styles.self : older.has(fips) ? styles.older : younger.has(fips) ? styles.younger : "", born = chosen.ended ? eraPaths.get(chosen.version) : undefined;
  // On a phone a name is as wide as three counties, so a name that would run into another is left to the tree below.
  const near = new Set(chosen.parents.map(parent => county(parent.id).fips)), rank = (fips: string) => fips === chosen.fips ? 0 : near.has(fips) ? 1 : younger.has(fips) ? 2 : 3;
  const names = KANSAS_MAP.counties.filter(({ fips }) => toneOf(fips)).sort((a, b) => rank(a.fips) - rank(b.fips)).map(({ fips, name, label: [x, y] }) => ({ fips, x, y, short: name.replace(/ County$/, "") }));
  const clear = (size: number) => { const kept: typeof names = []; for (const item of names) if (kept.every(other => Math.abs(other.y - item.y) > size * 1.07 || Math.abs(other.x - item.x) > (other.short.length + item.short.length) * size * .3)) kept.push(item); return new Set(kept); };
  const phone = clear(35), small = clear(43);
  return <svg className={styles.picker} viewBox={`0 0 ${KANSAS_MAP.width} ${KANSAS_MAP.height}`} role="group" aria-label={`Map of today's Kansas counties with the family of ${chosen.name} picked out. Use the list below to choose another county.`}>
    {KANSAS_MAP.counties.map(({ fips, name, path }) => <Link key={fips} href={familyPath(counties.get(fips)!).replace(/#.*/, "")} prefetch={false} scroll={false} tabIndex={-1} aria-label={name}><path d={path} className={toneOf(fips)}><title>{name}</title></path></Link>)}
    {born && <path d={born.path} className={styles.was} />}
    {names.map(item => <text key={item.fips} x={item.x} y={item.y} className={styles.relative} data-from={small.has(item) ? undefined : phone.has(item) ? "phone" : "wide"}>{item.short}</text>)}
  </svg>;
}
