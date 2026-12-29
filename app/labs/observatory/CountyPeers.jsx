'use client';
import { downloadCSV } from '../../living-welcome/stories/story-kit.mjs';
import { safeCell } from '../../living-welcome/stories/record-model.mjs';
import styles from './peers.module.css';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const finite = value => typeof value === 'number' && Number.isFinite(value);
function format(value, metric = {}) {
  if (!finite(value)) return 'Unavailable';
  if (/dollar|income|homevalue|rent/i.test(`${metric.unit} ${metric.key}`)) return `$${number.format(value)}`;
  return `${number.format(value)}${metric.unit === '%' ? '%' : ''}`;
}

export default function CountyPeers({ analysis, metrics, selectedKeys, onKeysChange, onChooseCountyB, countyB, sourceBindings }) {
  if (!analysis) return null;
  const chosen = metrics.filter(metric => selectedKeys.includes(metric.key));
  const toggle = key => onKeysChange(selectedKeys.includes(key) ? selectedKeys.filter(selected => selected !== key) : [...selectedKeys, key]);
  const exportPeers = () => downloadCSV('kfm-county-comparison-peers.csv', [
    ['anchor_fips', 'anchor_county', 'peer_fips', 'peer_county', 'rms_percentile_point_distance', 'measure', 'unit', 'period', 'anchor_value', 'peer_value', 'anchor_percentile', 'peer_percentile', 'percentile_gap', 'squared_gap', 'complete_case_counties', 'excluded_counties', 'source_snapshot_hashes'],
    ...analysis.peers.flatMap(peer => peer.contributions.map(contribution => [analysis.anchor.fips, safeCell(analysis.anchor.name), peer.fips, safeCell(peer.name), peer.distance, contribution.key, safeCell(contribution.unit), safeCell(contribution.period), contribution.anchorValue, contribution.value, contribution.anchorPercentile, contribution.percentile, contribution.gap, contribution.squaredGap, analysis.cohortCount, analysis.excludedCount, JSON.stringify(sourceBindings)])),
  ]);
  return <section className={styles.section} aria-labelledby="county-peers-title">
    <header className={styles.heading}><div><h3 id="county-peers-title">Which counties look like {analysis.anchor?.name || 'the first county'}?</h3><p>Counties with the closest figures on the measures you choose. Every measure counts the same.</p></div><button type="button" onClick={exportPeers} disabled={!analysis.peers.length}>Download this list</button></header>
    <div className={styles.dimensions} aria-label="Selected comparison measures">{chosen.length ? chosen.map(metric => <div key={metric.key}><strong>{metric.label}</strong><span>{metric.period}</span>{analysis.constantKeys.includes(metric.key) && <small>The same everywhere, so it does not count</small>}</div>) : <p>Choose at least two measures below.</p>}</div>
    <details className={styles.choices}><summary>Choose the measures <span>{selectedKeys.length} of 5 chosen</span></summary><fieldset><legend>Choose two to five measures.</legend>{metrics.map(metric => <label key={metric.key}><input type="checkbox" checked={selectedKeys.includes(metric.key)} disabled={!selectedKeys.includes(metric.key) && selectedKeys.length >= 5} onChange={() => toggle(metric.key)}/><span>{metric.label}<small>{metric.unit || 'Unit not supplied'}{metric.sourceId === 'private-csv' ? ' · your file' : ''}</small></span></label>)}</fieldset></details>
    <div className={styles.coverage}><p><strong>{finite(analysis.cohortCount) ? number.format(analysis.cohortCount) : '—'}</strong><span>{finite(analysis.cohortCount) ? 'counties compared' : 'not worked out yet'}</span></p><p><strong>{finite(analysis.excludedCount) ? number.format(analysis.excludedCount) : '—'}</strong><span>{finite(analysis.excludedCount) ? 'left out because a figure is missing' : 'not worked out yet'}</span></p><p><strong>{finite(analysis.varyingCount) ? number.format(analysis.varyingCount) : '—'}</strong><span>{finite(analysis.varyingCount) ? 'measures that differ between counties' : 'not worked out yet'}</span></p></div>
    <p className={styles.explanation}>The gap runs from 0 to 100. Zero means the two counties rank the same on every measure you chose; a small gap means they rank close together.</p>
    {analysis.constantKeys.length > 0 && <p className={styles.notice}>These are the same in every county, so they are left out: {analysis.constantKeys.map(key => metrics.find(metric => metric.key === key)?.label || key).join('; ')}.</p>}
    {analysis.reason ? <p className={styles.notice} role="status">{analysis.reason}</p> : <ol className={styles.results} aria-label="Most similar comparison counties">{analysis.peers.map((peer, index) => <li key={peer.fips}>
      <div className={styles.resultHeading}><span className={styles.rank}>{String(index + 1).padStart(2, '0')}</span><div className={styles.name}><h3>{peer.name}</h3>{peer.fips === countyB && <span>Your second county now</span>}</div><div className={styles.distance}><strong>{number.format(peer.distance)}</strong><span>gap, 0 to 100</span><i aria-hidden="true"><b style={{ width: `${Math.max(0, Math.min(100, peer.distance))}%` }}/></i></div><button type="button" aria-pressed={peer.fips === countyB} onClick={() => onChooseCountyB(peer.fips)}>{peer.fips === countyB ? 'Compared above' : 'Compare with this one'}</button></div>
      <details className={styles.evidence} open={index === 0 ? true : undefined}><summary>See the figures for {peer.name.replace(/ County$/, '')}</summary><div className={styles.tableScroll} tabIndex={0} aria-label={`Measure contributions for ${peer.name}`}><table><caption>Average-tied percentile positions across the same {analysis.cohortCount}-county complete-case cohort. Percentile gaps are absolute; squared gaps contribute equally before the square root.</caption><thead><tr><th>Measure / source period</th><th>{analysis.anchor.name}</th><th>{peer.name}</th><th>Percentile gap</th></tr></thead><tbody>{peer.contributions.map(contribution => <tr key={contribution.key}><th scope="row">{contribution.label}<small>{contribution.period}</small></th><td>{format(contribution.anchorValue, contribution)}<small>Percentile {number.format(contribution.anchorPercentile)}</small></td><td>{format(contribution.value, contribution)}<small>Percentile {number.format(contribution.percentile)}</small></td><td><strong>{number.format(Math.abs(contribution.gap))}</strong><small>Squared gap {number.format(contribution.squaredGap)}</small></td></tr>)}</tbody></table></div></details>
    </li>)}</ol>}
    <p className={styles.method}>{analysis.method} Being alike on these measures is a place to start, not a ranking or a forecast. How far a survey figure may be off is not counted in the gap.</p>
  </section>;
}
