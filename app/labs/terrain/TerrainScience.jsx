'use client';
import GuidedReportActions from '../guided-report-actions.jsx';
import { terrainGuideReport } from '../guided-report-model.mjs';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { LidarSourcePanel } from '../../lidar-source-panel';
import { NeonLidarWorkspace, useNeonLidarPreview } from '../../neon-lidar-panel';
import { createNeonScienceDataset, neonScienceDatasetJSON } from '../../neon-lidar-science';
import RecordLab, { toCSV } from '../../living-welcome/stories/record-lab.jsx';
import { downloadCSV } from '../../living-welcome/stories/story-kit.mjs';
import {getRecordPreview,ReportFigure} from '../record-figures.jsx';
import '../record-research.css';
import styles from './terrain.module.css';
import RowsOverTime from '../rows-over-time.jsx';
import { LabControls, LabEnd, LabEndMore, LabOpening, LabPart, LabPicture, LabSay } from '../lab-frame.jsx';
import { previewAttachment, startResearchReport } from '../research-reports.mjs';
const regionalGround=getRecordPreview('neon-terrain');

// The ground is brown, as the land is on a school map.
const GROUND = '#c39a6b';
const figure = value => value.toLocaleString('en-US');
const DEFAULT_CONTROLS = { view: 'chart', metric: 'chm_m', xMetric: 'chm_m', yMetric: 'surface_above_ground_m' };

export function TerrainAnalysis({ dataset, controller }) {
  const [controls, setControls] = useState(DEFAULT_CONTROLS);
  const { bundle } = dataset;
  const { row: draftRow, column: draftColumn } = controller.coordinateDraft;
  const grid = dataset.receipt.preview.grid;
  const selected = useMemo(() => {
    if (!/^\d+$/.test(draftRow) || !/^\d+$/.test(draftColumn)) return undefined;
    const numericRow = Number(draftRow), numericColumn = Number(draftColumn);
    if (!Number.isInteger(numericRow) || numericRow < 1 || numericRow > grid.height
      || !Number.isInteger(numericColumn) || numericColumn < 1 || numericColumn > grid.width) return undefined;
    return bundle.data.records.find(record => record.row === numericRow && record.column === numericColumn);
  }, [bundle, grid, draftRow, draftColumn]);
  const linkedControls = useMemo(() => ({ ...controls, selectedId: selected?.id ?? null }), [controls, selected?.id]);
  const change = next => {
    setControls(next);
    if (Object.hasOwn(next, 'selectedId') && next.selectedId !== selected?.id) {
      const record = bundle.data.records.find(row => row.id === next.selectedId);
      controller.setCoordinateDraft(record ? { row: String(record.row), column: String(record.column) } : { row: '', column: '' });
    }
  };
  const saveReceipt = () => {
    const url = URL.createObjectURL(new Blob([neonScienceDatasetJSON(dataset)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'kfm-neon-terrain-science.json';
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <section className={styles.analysis} aria-labelledby="terrain-analysis-title">
    <div className={styles.sectionTitle}><h3 id="terrain-analysis-title">The Konza measurements, as charts</h3><div className={styles.exports}>
      <button type="button" onClick={() => { const csv = toCSV(bundle, { controls: linkedControls, time: null }); downloadCSV(csv.filename, csv.rows); }}>Download this selection (CSV)</button>
      <button type="button" onClick={saveReceipt}>Download the figures (JSON)</button>
    </div></div>
    <p className={styles.scope}>These figures come from evenly spaced points, not from every measurement. Your filters change the charts, the table and the download.</p>
    <p className={styles.caution}>These charts describe one square kilometer on the days it was measured. They cannot say which plants grow there, how much they weigh, or what is changing.</p>
    <RecordLab bundle={bundle} time={null} controls={linkedControls} onControls={change}/>
    <GuidedReportActions ready={true} capture={()=>terrainGuideReport(dataset,linkedControls)} description="Adds the samples you selected and their figures."/>
        <details className={styles.limits}><summary>Sources and method</summary><ul>{bundle.data.limits.map(limit => <li key={limit}>{limit}</li>)}</ul></details>
  </section>;
}

/** @param {{ ground?: ReturnType<typeof import('./ground-line.mjs').groundLine> | null }} props */
export default function TerrainScience({ ground = null }) {
  const controller = useNeonLidarPreview(), [failed, setFailed] = useState('');
  const dataset = useMemo(() => controller.pilotReceipt ? createNeonScienceDataset(controller.pilotReceipt) : null, [controller.pilotReceipt]);
  const points = ground?.points ?? [], first = points[0], last = points.at(-1);
  const rows = useMemo(() => ground ? [{ name: '', items: ground.points.map(point => point.feet === null ? null : [[0, point.feet, GROUND]]) }] : [], [ground]);
  const say = point => `${figure(point.miles)} miles from the Colorado line: ${point.feet === null ? 'no height' : `${figure(point.feet)} feet`}`;
  const reportRegion = () => { try { window.location.assign(startResearchReport(previewAttachment('neon-terrain'))); } catch (error) { setFailed(error.message || 'The report could not be started.'); } };
  return <div className={styles.page}>
    <main className={styles.main}>
      <LabOpening question="How far does Kansas slope from west to east?">
        <LabPicture note={ground && 'One bar is the height of the ground at one spot, every four miles or so.'}>
          {ground && <RowsOverTime dates={points.map(point => String(point.miles))} rows={rows} max={4200} lines={[{ at: 2000, label: '2,000 feet' }]} marks={ground.towns} chosen={0} name="The height of the ground across the middle of Kansas, west to east" tell={at => say(points[at])} />}
        </LabPicture>
        {ground && <LabSay>Across the middle of Kansas, the ground drops from <strong>{figure(first.feet)} feet</strong> in the west to <strong>{figure(last.feet)} feet</strong> in the east, over about {figure(Math.round(ground.long / 10) * 10)} miles.</LabSay>}
        <LabControls><Link className={styles.open} href="/terrain">See the land in 3D</Link></LabControls>
      </LabOpening>

      <LabPart title="Ground and plants on the Konza Prairie" hint="One square kilometer, measured from the air in 2024"><NeonLidarWorkspace controller={controller} embedded/></LabPart>
      <LabPart title="How the Konza heights are spread" hint="Charts, a table and a report">
        {dataset ? <TerrainAnalysis key={dataset.id} dataset={dataset} controller={controller}/> : <div className={styles.analysisEmpty}><p>{controller.preview ? 'Your own file stays in the viewer above. The charts here work only with the Konza Prairie measurements.' : 'The charts use the Konza Prairie measurements, which load only when you ask.'}</p><button type="button" disabled={controller.reading} onClick={() => void controller.loadPilot()}>{controller.reading ? 'Loading…' : 'Load the Konza Prairie measurements'}</button><p role="status">{controller.failed ? controller.notice : ''}</p></div>}
      </LabPart>
      <LabPart title="Sources and method"><section id="terrain-sources" className={styles.sources} aria-label="Sources and method">
        <h3>The line across Kansas</h3>
        <p>The heights are from the U.S. Geological Survey, along {ground ? ground.latitude.toFixed(1) : '38.5'}° north, copied on <time dateTime={regionalGround.retrievedAt}>{String(regionalGround.retrievedAt).slice(0, 10)}</time>. The bars start at sea level, so the slope is far steeper in the picture than on the land. A hill or a valley between two bars does not show.</p>
        <p>{regionalGround.note}</p>
        <details className={styles.limits}><summary>The same line, as it goes into a report</summary><ReportFigure chart={regionalGround}/><p>{regionalGround.scope}</p></details>
        <p><a href={regionalGround.sourceUrl} target="_blank" rel="noreferrer">USGS 3DEP source ↗</a> · <a href="/data/terrain/kansas-ground-overview-v1.json">The file used here</a></p>
        <h3>The Konza Prairie</h3>
        <p>Measured from an airplane by the National Ecological Observatory Network, one square kilometer. The files are listed under September 2024; the exact day of the flight is not given. Free to use. The page shows a sample, not every point.</p>
        <LidarSourcePanel/>
      </section></LabPart>
      <LabEnd>
        {!dataset && <GuidedReportActions small ready={false} capture={()=>null} label="Put the Konza samples in a report"/>}
        <button type="button" onClick={reportRegion}>Make a report about the region</button>
        <LabEndMore title="Related labs"><nav className={styles.related} aria-label="Related labs"><Link href="/labs/river-flow">River flow</Link><Link href="/labs/flint-hills-fires">Flint Hills fires</Link><Link href="/field-lab">Field Lab</Link><Link href="/science">All labs</Link></nav></LabEndMore>
        {failed && <p role="alert">{failed}</p>}
      </LabEnd>
    </main>
  </div>;
}
