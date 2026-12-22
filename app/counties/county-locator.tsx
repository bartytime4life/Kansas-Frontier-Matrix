import Link from "next/link";
import { COUNTY_PAGES, countyPath } from "../county-pages";
import { KANSAS_MAP, mapCounty } from "../kansas-county-map";
import styles from "./counties.module.css";

// Where the county sits in Kansas. Every other county is a link to its own page.
const PATHS = new Map(COUNTY_PAGES.map(page => [page.fips, countyPath(page)]));

export function CountyLocator({ fips, name }: { fips: string; name: string }) {
  const county = mapCounty(fips);
  if (!county) return null;
  const { width, height } = KANSAS_MAP;
  return <svg className={styles.locator} viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Map of Kansas with ${name} highlighted`}>
    {KANSAS_MAP.counties.map(other => other.fips === fips ? null : <Link key={other.fips} href={PATHS.get(other.fips) ?? "/counties"} prefetch={false} tabIndex={-1} aria-label={other.name}>
      <path d={other.path} className={styles.locatorCounty}><title>{other.name}</title></path>
    </Link>)}
    <path d={county.path} className={styles.locatorHere}><title>{name}</title></path>
    <circle cx={county.label[0]} cy={county.label[1]} r={26} className={styles.locatorPulse} />
  </svg>;
}
