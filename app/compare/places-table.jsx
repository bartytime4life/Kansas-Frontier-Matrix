'use client';
import styles from './compare.module.css';

// The answer for two places: eight plain measures, each county's own figure, and which one has more.
const PLAIN = {
  population: ['People'],
  populationChangePct: ['Change in people'],
  medianIncome: ['Household income', 'Half of households earn more, half less'],
  povertyPct: ['People living in poverty'],
  educationPct: ['Adults with a bachelor’s degree', 'Age 25 and older'],
  bridgeRecords: ['Bridge records on the state list', 'A bridge can be listed more than once'],
  bridgeScoreMean: ['Average bridge score', '0 to 100, higher is better; not a safety rating'],
  aqi90th: ['Air quality on a bad day', 'Index, lower is cleaner; 9 of 10 measured days were cleaner'],
};
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }), one = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }), two = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const known = value => typeof value === 'number' && Number.isFinite(value);
const isMoney = metric => /\$|usd|dollar/i.test(metric.unit || '') || /income/i.test(metric.key), isShare = metric => metric.unit === '%' || /Pct$/.test(metric.key);
export const short = row => (row?.name || row?.fips || '').replace(/ County$/, '');
export function figure(value, metric) {
  if (!known(value)) return 'No figure';
  return isMoney(metric) ? `$${whole.format(value)}` : isShare(metric) ? `${one.format(value)}%` : two.format(value);
}
function when(metric, periods) {
  if (metric.key === 'population') return `July 1, ${periods.population}`;
  if (metric.key === 'populationChangePct') return `2020 to ${periods.population}`;
  if (metric.key.startsWith('bridge')) return periods.bridges ? `As listed in ${periods.bridges.slice(0, 4)}` : 'Date not given';
  if (metric.key.startsWith('aqi')) return String(periods.air);
  return /^\d{4}–\d{4}/.exec(metric.period || '')?.[0] ?? 'Your file';
}
/** What to say about two figures. Survey figures closer than their margins allow are called too close to tell. */
export function difference(a, b, metric, names, margins = []) {
  if (!known(a) || !known(b)) return 'Can’t compare';
  if (a === b) return 'The same';
  if (margins.length === 2 && margins.every(known) && Math.abs(a - b) <= Math.hypot(...margins)) return 'Too close to tell';
  const gap = Math.abs(a - b), rounded = one.format(gap) === '0' ? two.format(gap) : one.format(gap);
  const text = isShare(metric) ? `${rounded} points` : isMoney(metric) ? `$${whole.format(gap)}` : two.format(gap);
  return `${a > b ? names[0] : names[1]} is ${text} higher`;
}
function lead(a, b) {
  if (a.fips === b.fips) return `${a.name} is on both sides. Choose another county to compare it with.`;
  if (!known(a.population) || !known(b.population) || !a.population || !b.population) return '';
  const [more, fewer] = a.population >= b.population ? [a, b] : [b, a], times = more.population / fewer.population;
  if (times < 1.05) return 'About the same number of people live in each.';
  return `${short(more)} has ${times < 1.95 ? `${whole.format((times - 1) * 100)}% more people than` : `${one.format(times)} times as many people as`} ${short(fewer)}.`;
}

export default function PlacesTable({ a, b, metrics, periods }) {
  if (!a || !b) return <h2 id="two-places">Choose two counties</h2>;
  const names = [short(a), short(b)], opening = lead(a, b);
  return <>
    <h2 id="two-places">{names[0]} and {names[1]}</h2>
    {opening && <p className={styles.lead}>{opening}</p>}
    <table className={styles.table}><caption className={styles.srOnly}>{names[0]} and {names[1]} side by side. “No figure” means the source has none.</caption>
      <thead><tr><th scope="col">Measure</th><th scope="col"><i data-side="a" />{names[0]}</th><th scope="col"><i data-side="b" />{names[1]}</th><th scope="col">Difference</th></tr></thead>
      <tbody>{metrics.map(metric => {
        const values = [a[metric.key], b[metric.key]], margins = metric.moeKey ? [a[metric.moeKey], b[metric.moeKey]] : [], [name, note] = PLAIN[metric.key] ?? [metric.label];
        const most = Math.max(...values.filter(known), 0), bars = most > 0 && values.every(value => !known(value) || value >= 0);
        return <tr key={metric.key} data-measure={metric.key}><th scope="row">{name}<small>{note ? `${note} · ` : ''}{when(metric, periods)}</small></th>
          {values.map((value, side) => <td key={side}><strong>{figure(value, metric)}</strong>{known(value) && known(margins[side]) && <small>± {figure(margins[side], metric)}</small>}
            {bars && known(value) && <i className={styles.bar} data-side={side ? 'b' : 'a'} style={{ '--size': `${Math.max(1, 100 * value / most)}%` }} aria-hidden="true" />}</td>)}
          <td>{difference(values[0], values[1], metric, names, margins)}</td></tr>;
      })}</tbody>
    </table>
    <p className={styles.note}>± is how far a survey figure may be off. Where two are closer than that allows, we say it is too close to tell. Each measure has its own dates. A difference does not say why.</p>
  </>;
}
