"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { acquisitionJobLabels, parseAcquisitionInventory, formatAcquisitionBytes as size, type AcquisitionInventory } from "../acquisition-inventory";
import { createAcquisitionSession, readAcquisitionLocalJson } from "../acquisition-client";
import { TerrainProvenancePanel } from "../terrain-provenance";
import { LidarSourcePanel } from "../lidar-source-panel";
import { NeonLidarPanel } from "../neon-lidar-panel";
import { parseAcquisitionTerrain, type AcquisitionTerrain } from "../acquisition-terrain";
import styles from "./workspace.module.css";
import SiteFooter from '../site-footer';
import { PageTools } from "../page-tools";
export default function AcquisitionWorkspace() {
  const [inventory, setInventory] = useState<AcquisitionInventory | null>(null);
  const [notice, setNotice] = useState("No file chosen.");
  const [scope, setScope] = useState("all");
  const [query, setQuery] = useState("");
  const [session] = useState(createAcquisitionSession);
  const [terrainSession] = useState(createAcquisitionSession);
  const [terrainDiscovery, setTerrainDiscovery] = useState<AcquisitionTerrain | null>(null);
  const [terrainNotice, setTerrainNotice] = useState("No file chosen.");
  useEffect(() => () => session.cancel(), [session]);
  useEffect(() => () => terrainSession.cancel(), [terrainSession]);
  async function importFile(file: File | undefined) {
    if (!file) return;
    const request = session.begin();
    try {
      const result = parseAcquisitionInventory(await readAcquisitionLocalJson(file, request.signal));
      if (!result) throw new Error("This is not a list of collected files.");
      if (request.current()) { setInventory(result); setNotice("The file is open. It stays on your device."); }
    } catch (error) { if (request.current()) setNotice(error instanceof Error ? error.message : "The file could not be read."); }
  }
  async function importTerrain(file: File | undefined) {
    if (!file) return;
    const request = terrainSession.begin();
    try {
      const result = parseAcquisitionTerrain(await readAcquisitionLocalJson(file, request.signal));
      if (!result) throw new Error("This is not a list of laser surveys. What you had open is still here.");
      if (request.current()) { setTerrainDiscovery(result); setTerrainNotice("The file is open. It stays on your device."); }
    } catch (error) { if (request.current()) setTerrainNotice(error instanceof Error ? error.message : "The file could not be read."); }
  }
  const jobs = inventory?.jobs.filter((job) => (scope === "all" || job.scope === scope) && `${job.label} ${job.source_id} ${job.dataset_id} ${job.reason}`.toLowerCase().includes(query.toLowerCase())) ?? [];
  return <main className={`kfm-look ${styles.page}`}>
    <section className={styles.intro}><h1>How data is collected</h1><p>Each table on this site is copied from the agency that made it, checked against the original, and stored with its date and source. The original figures are never changed. A figure the agency holds back stays missing.</p><PageTools><Link href="/datasets">See the tables</Link><Link href="/?layers=sources">Source files</Link></PageTools></section>
    <section className={styles.panel}><h2>From the source to this site</h2><ol><li><strong>Copy.</strong> The file is downloaded from the agency, and the day is written down.</li><li><strong>Check.</strong> The file is checked for missing places, impossible values and gaps before it is used.</li><li><strong>Publish.</strong> The table gets a version number. A correction becomes a new version, and the old one stays readable.</li><li><strong>Show.</strong> Pages read their figures from that table and name it beside them.</li></ol></section>
    <section className={styles.available}><h2>See one up close: the Konza Prairie</h2><p>One square kilometer, measured by laser from an airplane in 2024. Compare the ground with the plants on it.</p><Link href="/labs/terrain">Open the charts →</Link><a href="#neon-raster">Look at the measurements here ↓</a></section>
    <LidarSourcePanel anchorId="lidar-sources" />
    <div id="neon-raster"><NeonLidarPanel /></div>
    <details><summary>Open a collection file of your own</summary>
    <p>For people who work with the project’s files. A file you open here stays on your device.</p>
    <section aria-labelledby="receipt-heading" className={styles.panel}>
      <h2 id="receipt-heading">List of collected files</h2>
      <div className={styles.controls}><label>Choose the list (JSON)<input type="file" accept="application/json,.json" onChange={(e) => void importFile(e.target.files?.[0])} /></label></div>
      <p role="status" className={styles.notice}>{notice}</p>
      {inventory && <><p>Made <time dateTime={inventory.generated_at}>{inventory.generated_at}</time> · on your device only</p>
        <dl className={styles.stats}><div><dt>Recorded cache budget</dt><dd>{(inventory.cache.limit_bytes / 1_000_000_000).toLocaleString("en-US", { maximumFractionDigits: 9 })} GB · {size(inventory.cache.limit_bytes)}</dd></div><div><dt>Total cache use (includes temporary files)</dt><dd>{inventory.cache.inspected === true ? size(inventory.cache.used_bytes) : "Unknown — cache not inspected"}</dd></div><div><dt>Temporary files</dt><dd>{inventory.cache.inspected === true ? size(inventory.cache.temporary_bytes) : "Unknown"}</dd></div><div><dt>Reproducible completed cache</dt><dd>{inventory.cache.inspected === true ? size(inventory.cache.replaceable_bytes) : "Unknown"}</dd></div></dl>
        <p>These are the limits written in the file when it was made.</p>
        {inventory.cache.inspected !== true && <p>Cache inspection is {inventory.cache.inspected === false ? "not in this file" : "not recorded"}. Available capacity is unknown; a cache budget is not a measurement of free space.</p>}
        {inventory.cache.inspected === true && inventory.cache.used_bytes > inventory.cache.limit_bytes && <p role="alert">This list is over its own size limit.</p>}
        <div className={styles.controls}><label>Search jobs<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label><label>Area<select value={scope} onChange={(e) => setScope(e.target.value)}><option value="all">Kansas and global</option><option value="kansas">Kansas</option><option value="global">Global</option></select></label></div>
        <p>{jobs.length} matching jobs. An unknown date stays unknown.</p>
        <div className={styles.table} role="region" aria-label="Acquisition jobs" tabIndex={0}><table><thead><tr><th>Collection / source</th><th>Period & area</th><th>Transfer</th><th>Destination</th><th>Status</th></tr></thead><tbody>{jobs.map((job) => <tr key={job.job_id}>
          <td><strong>{job.label}</strong><br /><a href={job.source_url} target="_blank" rel="noreferrer">Provider source ↗</a><details><summary>Source identity</summary><code>{job.dataset_id}</code><p>{job.job_id}</p>{job.rights_url && <a href={job.rights_url} target="_blank" rel="noreferrer">Reuse terms ↗</a>}</details></td>
          <td>{job.temporal_start ?? "Unknown start"} → {job.temporal_end ?? "Unknown end"}<br />{job.scope}</td>
          <td>{size(job.downloaded_bytes)} captured / {job.expected_bytes === null ? "Expected size unknown" : size(job.expected_bytes)}<br />Estimate: {job.estimate_basis}{job.expected_bytes === null && job.approved_max_bytes != null && <p>Selected maximum: {size(job.approved_max_bytes)} · an upper bound, not a predicted final size</p>}{job.expected_bytes !== null && job.expected_bytes > 0 && <progress aria-label={`${job.label} captured bytes`} value={job.downloaded_bytes} max={job.expected_bytes} />}</td>
          <td>{acquisitionJobLabels(job).storage}{job.intended_destination === "local-pc" && <p>Kept by the project</p>}</td>
          <td><strong>{acquisitionJobLabels(job).status}</strong>{acquisitionJobLabels(job).checksum && <p>{acquisitionJobLabels(job).checksum}</p>}<p>{job.reason}</p><small>As of {job.updated_at}</small>{job.sha256 && <details><summary>{acquisitionJobLabels(job).digest}</summary><code>{job.sha256}</code></details>}</td>
        </tr>)}</tbody></table></div>
      </>}
    </section>
    <section className={styles.panel} aria-label="Terrain metadata import"><div className={styles.controls}><label>Choose a list of laser surveys (JSON, 1 MB at most)<input type="file" accept="application/json,.json" onChange={event => void importTerrain(event.target.files?.[0])} /></label></div><p role="status">{terrainNotice}</p>{terrainDiscovery && <p>On your device only</p>}</section>
    <TerrainProvenancePanel discovery={terrainDiscovery ?? undefined} />
    </details><SiteFooter />
  </main>;
}
