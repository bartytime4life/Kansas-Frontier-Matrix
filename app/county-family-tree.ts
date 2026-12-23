// The county family tree (/county-family-tree): which counties each Kansas county was created from.
// app/county-family-tree.generated.json is written by scripts/prepare-county-family-tree.mjs from the released
// county history. Everything here follows from that file; no relationship is typed by hand.
import tree from "./county-family-tree.generated.json";

/** `version` is the boundary in force the day before; `name` is what the county was called then. */
export type Relative = Readonly<{ id: string; version: string; name: string; share: number }>;
export type FamilyCounty = Readonly<{
  id: string; name: string; fips: string | null; kind: "county" | "extinct" | "territory"; version: string;
  born: string; ended: string | null; areaSqMi: number;
  names: readonly Readonly<{ name: string; until: string }>[];
  parents: readonly (Relative & Readonly<{ label: [number, number] }>)[];
  /** The part of the first area that was in no county, and the last county that had held most of that part. */
  openLand: Readonly<{ share: number; before: Readonly<{ id: string; name: string; share: number; until: string }> | null }> | null;
  wentTo: readonly Relative[]; change: string; citation: string;
}>;

export const FAMILY = tree.counties as unknown as readonly FamilyCounty[];
const BY_ID = new Map(FAMILY.map(county => [county.id, county]));
export const familyCounty = (id: string | undefined) => id === undefined ? undefined : BY_ID.get(id);
const known = (id: string) => BY_ID.get(id)!;

export const year = (iso: string) => iso.slice(0, 4);
export const lifeYears = (county: FamilyCounty) => county.ended ? `${year(county.born)}–${year(county.ended)}` : `since ${year(county.born)}`;
/** Shares are measured on simplified atlas lines, so whole percents are as fine as they should be read. */
export const percent = (share: number) => share >= 0.995 ? "all" : `${Math.round(share * 100)}%`;
/** Lands on the tree, not the page heading, so moving between relatives keeps the tree in view. */
export const familyPath = (id: string) => `/county-family-tree?county=${id}#family-name`;

/** Counties created from this one, oldest first, with the share of their first area that it gave. */
export const children = (id: string) => FAMILY.flatMap(county => county.parents.filter(parent => parent.id === id).map(({ share }) => ({ county, share })));
/** Dissolved counties whose land came to this one, leaving out those it was itself created from. */
export const tookIn = (id: string) => FAMILY.filter(county => county.wentTo.some(to => to.id === id) && !known(id).parents.some(parent => parent.id === county.id));
/** Other lives of the same county, such as Kiowa from 1867 to 1875. */
export const otherLives = (county: FamilyCounty) => FAMILY.filter(other => other !== county && other.fips !== null && other.fips === county.fips);

export function ancestors(id: string, found = new Set<string>()): Set<string> {
  for (const parent of known(id).parents) if (!found.has(parent.id)) { found.add(parent.id); ancestors(parent.id, found); }
  return found;
}

export type TreeNode = Readonly<{ id: string; x: number; y: number }>;
export type TreeLink = Readonly<{ from: string; to: string; share: number }>;
export const NODE = { width: 164, height: 42, column: 236, row: 52 } as const;

/**
 * Places the tree left to right: the oldest counties first, then the chosen one, then the counties created from it.
 * An ancestor sits one column left of the earliest of its children that are shown.
 */
export function layoutTree(id: string) {
  const shown = [...ancestors(id)], within = new Set([id, ...shown]), depth = new Map<string, number>([[id, 0]]);
  const place = (current: string, level: number) => {
    if ((depth.get(current) ?? -1) > level) return;
    depth.set(current, level);
    for (const parent of known(current).parents) place(parent.id, level + 1);
  };
  place(id, 0);
  const deepest = Math.max(...depth.values()), below = children(id), y = new Map<string, number>([[id, 0]]);
  // Each column is ordered by the average height of what it leads to, which keeps most lines from crossing.
  for (let level = 1; level <= deepest; level++) {
    const column = shown.filter(county => depth.get(county) === level).map(county => {
      const heights = FAMILY.filter(child => within.has(child.id) && depth.get(child.id)! < level && child.parents.some(parent => parent.id === county)).map(child => y.get(child.id)!);
      return { county, at: heights.reduce((sum, value) => sum + value, 0) / heights.length };
    }).sort((a, b) => a.at - b.at);
    const middle = column.reduce((sum, item) => sum + item.at, 0) / column.length;
    column.forEach(({ county }, i) => y.set(county, middle + (i - (column.length - 1) / 2) * NODE.row));
  }
  below.forEach(({ county }, i) => y.set(county.id, (i - (below.length - 1) / 2) * NODE.row));
  const top = Math.min(...y.values()), columnOf = (county: string) => depth.has(county) ? deepest - depth.get(county)! : deepest + 1;
  const nodes: TreeNode[] = [...y].map(([county, height]) => ({ id: county, x: columnOf(county) * NODE.column, y: height - top }));
  const links: TreeLink[] = [
    ...[...within].flatMap(child => known(child).parents.map(parent => ({ from: parent.id, to: child, share: parent.share }))),
    ...below.map(({ county, share }) => ({ from: id, to: county.id, share })),
  ];
  return { nodes, links, columns: deepest + 1 + (below.length ? 1 : 0), width: Math.max(...nodes.map(node => node.x)) + NODE.width, height: Math.max(...nodes.map(node => node.y)) + NODE.height };
}

/** Counties with the most counties created from them. */
export const largestFamilies = (atLeast: number) => FAMILY.map(county => ({ county, count: children(county.id).length })).filter(item => item.count >= atLeast).sort((a, b) => b.count - a.count || a.county.name.localeCompare(b.county.name));

/** Where the first land of today's 105 counties came from. */
export function originCounts() {
  const today = FAMILY.filter(county => !county.ended);
  return { total: today.length, first: today.filter(county => county.born === FAMILY[0].born).length, fromCounties: today.filter(county => !county.openLand).length, mixed: today.filter(county => county.openLand && county.parents.length).length, open: today.filter(county => !county.parents.length && county.born !== FAMILY[0].born).length };
}
