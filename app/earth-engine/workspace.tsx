"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { EARTH_ENGINE_ACCESS, EARTH_ENGINE_CATALOG, EARTH_ENGINE_CHECKED_AT, EARTH_ENGINE_DATASETS, buildEarthEngineRecipe, earthEngineReviewPacket, earthEngineUrl, findEarthEngineDatasets } from "../earth-engine-data";
import { EARTH_ENGINE_CONTEXT_LAYERS, EARTH_ENGINE_SOURCE_YEARS, type EarthEngineContextLayerId } from "../earth-engine-context";
import { useEarthEngineContext } from "../earth-engine-context-client";
import { buildEarthEngineExportRecipe } from "../earth-engine-export";
import { SourceHistory } from "../source-history";
import EarthEngineDownloads from "../earth-engine-downloads";
import styles from "./workspace.module.css";
import SiteFooter from '../site-footer';
import { PageTools } from "../page-tools";
const topics = ["All", ...new Set(EARTH_ENGINE_DATASETS.map((d) => d.topic))];
const listenToLocation = (notify: () => void) => { window.addEventListener("popstate", notify); return () => window.removeEventListener("popstate", notify); };
const browserSearch = () => window.location.search;
const serverSearch = () => "";

function download(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function EarthEngineWorkspace() {
  const context = useEarthEngineContext();
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("All");
  const search = useSyncExternalStore(listenToLocation, browserSearch, serverSearch);
  const params = new URLSearchParams(search);
  const requested = EARTH_ENGINE_DATASETS.find((dataset) => dataset.id === params.get("dataset"));
  const requestedYear = Number(params.get("year"));
  const [selection, setSelection] = useState<{ id: string; yearText: string } | null>(null);
  const recipeTitle = useRef<HTMLHeadingElement>(null), requestedRecipeFocus = useRef(false);
  useEffect(() => {
    if (!requestedRecipeFocus.current) return;
    requestedRecipeFocus.current = false;
    recipeTitle.current?.focus({ preventScroll: true });
    document.getElementById("recipe-workspace")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start",
    });
  }, [selection]);
  const selectedId = selection?.id ?? requested?.id ?? EARTH_ENGINE_DATASETS[0].id;
  const yearText = selection?.yearText ?? String(requested?.temporalMode === "annual" && Number.isInteger(requestedYear)
    && requestedYear >= requested.firstYear! && requestedYear <= requested.lastYear! ? requestedYear : requested?.lastYear ?? 2024);
  const [compared, setCompared] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const selected = EARTH_ENGINE_DATASETS.find((d) => d.id === selectedId)!;
  const visible = findEarthEngineDatasets(query, topic);
  const annual = selected.temporalMode === "annual";
  const year = annual ? Number(yearText) : undefined;
  let recipe = "";
  let error = "";
  try { recipe = buildEarthEngineRecipe(selected.id, year); } catch (cause) { error = cause instanceof Error ? cause.message : "Check the selected recipe."; }
  const comparison = EARTH_ENGINE_DATASETS.filter((d) => compared.includes(d.id));
  const exportLayer = EARTH_ENGINE_CONTEXT_LAYERS.find((layer) => layer.id === selected.id);
  const exportBounds = exportLayer ? EARTH_ENGINE_SOURCE_YEARS[exportLayer.id] : undefined;
  const exportable = Boolean(exportLayer && !error && (exportBounds
    ? Number.isInteger(year) && year! >= exportBounds[0] && year! <= exportBounds[1]
    : !annual));

  function choose(id: string) {
    const dataset = EARTH_ENGINE_DATASETS.find((d) => d.id === id)!;
    setSelection({ id, yearText: String(dataset.lastYear ?? 2024) }); setNotice("");
  }
  function compare(id: string) {
    if (compared.includes(id)) setCompared(compared.filter((current) => current !== id));
    else if (compared.length < 3) setCompared([...compared, id]);
  }
  async function copyRecipe() {
    try { await navigator.clipboard.writeText(recipe); setNotice("Recipe copied. Paste it into the Earth Engine Code Editor and review it before running."); }
    catch { setNotice("Clipboard unavailable. Download the recipe or select the script text below."); }
  }
  function save(kind: "recipe" | "review") {
    try {
      const suffix = annual ? `-${year}` : "-fixed-product";
      download(kind === "recipe" ? recipe : JSON.stringify(earthEngineReviewPacket(selected.id, year), null, 2), `kfm-${selected.id}${suffix}.${kind === "recipe" ? "js" : "json"}`, kind === "recipe" ? "text/javascript" : "application/json");
      setNotice(kind === "recipe" ? "Recipe download prepared. It has not been run." : "The details are downloaded. They describe the pictures; the pictures are not in the file.");
    } catch { setNotice("Download unavailable. Copy the recipe or try again."); }
  }
  function saveExport(scope: "sample" | "statewide") {
    try {
      const script = buildEarthEngineExportRecipe(selected.id as EarthEngineContextLayerId, scope, year);
      download(script, `kfm-${selected.id}-${year ?? "mixed-dates"}-${scope}-drive-export.js`, "text/javascript");
      setNotice(`${scope === "sample" ? "Small-area" : "Statewide"} Drive export recipe prepared. It has not been run; check source counts and review the output before approval.`);
    } catch { setNotice("This dataset or year is outside the supported export recipe range."); }
  }

  return <main className={`kfm-look ${styles.page}`}>
    <section className={styles.intro} aria-labelledby="earth-engine-title">
      <div><p className={styles.eyebrow}>Satellite and climate datasets</p><h1 id="earth-engine-title">Earth Engine catalogue</h1><p>Find a satellite or climate dataset for Kansas and get a ready-made script for it.</p><PageTools><Link href="/?layers=sources">Source status in Layers</Link></PageTools></div>
      <div className={styles.access}><strong>{!context.enabled ? "Dataset discovery & export recipes" : context.loading ? "Checking reviewed imagery · live Earth Engine disconnected" : context.error ? "Display inventory unavailable · live Earth Engine disconnected" : context.manifest ? "Finished pictures are on the expert map" : "Discovery available · Earth Engine not connected"}</strong><p>{!context.enabled ? "Choose a source and year to prepare a script for your registered Earth Engine project. Running the script and reviewing its outputs are separate steps." : context.loading || context.error ? "Recipes run in the owner's registered Earth Engine project. Installed coverage cannot be confirmed until the display inventory loads." : context.manifest ? "Finished pictures are among the expert map’s layers." : "Recipes run in the owner's registered Earth Engine project. No reviewed Earth Engine display set is installed in this Site."}</p><a href={EARTH_ENGINE_ACCESS} target="_blank" rel="noreferrer">Earth Engine access guide ↗</a></div>
    </section>
    <div className={styles.layout}>
      <section aria-label="Earth Engine dataset discovery" className={styles.discovery}>
        <div className={styles.filters}>
          <label>Find datasets<input type="search" placeholder="Crops, water, Landsat, drought…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <label>Topic<select value={topic} onChange={(event) => setTopic(event.target.value)}>{topics.map((value) => <option key={value}>{value}</option>)}</select></label>
        </div>
        <div className={styles.resultCount}><span role="status">{visible.length} of {EARTH_ENGINE_DATASETS.length} datasets</span><span>Catalog checked <time dateTime={EARTH_ENGINE_CHECKED_AT}>{EARTH_ENGINE_CHECKED_AT}</time></span></div>
        <div className={styles.cards}>{visible.map((dataset) => <article key={dataset.id} className={styles.card} data-selected={selectedId === dataset.id}>
          <div className={styles.cardHeading}><span>{dataset.topic}</span><span>{dataset.resolution}</span></div>
          <h2><button type="button" aria-pressed={selectedId === dataset.id} onClick={() => choose(dataset.id)}>{dataset.title}</button></h2>
          <p className={styles.provider}>{dataset.provider}</p><p>{dataset.use}</p>
          <dl><div><dt>Coverage</dt><dd>{dataset.coverage}</dd></div><div><dt>Timing</dt><dd>{dataset.cadence}</dd></div></dl>
          <div className={styles.cardActions}><button type="button" onClick={() => { requestedRecipeFocus.current = true; choose(dataset.id); }}>Download / view years</button><label><input type="checkbox" checked={compared.includes(dataset.id)} disabled={compared.length === 3 && !compared.includes(dataset.id)} onChange={() => compare(dataset.id)} />Compare<span className={styles.srOnly}> {dataset.title}</span></label></div>
        </article>)}</div>
        {!visible.length && <div className={styles.empty}><h2>No matching datasets</h2><p>Try a provider, topic, or asset ID.</p><button type="button" onClick={() => { setQuery(""); setTopic("All"); }}>Clear filters</button></div>}
        <p className={styles.footnote}>These are the datasets most useful for Kansas, not the full catalog. A listed year can still have gaps. <a href={EARTH_ENGINE_CATALOG} target="_blank" rel="noreferrer">Browse the full catalog ↗</a></p>
        <section className={styles.comparison} aria-label="Dataset comparison">
          <div className={styles.sectionHeading}><h2>Compare datasets <span>{comparison.length}/3</span></h2>{comparison.length > 0 && <button type="button" onClick={() => setCompared([])}>Clear comparison</button>}</div>
          {!comparison.length ? <p>Select Compare on up to three datasets to see their coverage, resolution and reuse terms side by side.</p> : <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Scrollable dataset comparison"><table><caption>This compares what the datasets are, not their figures.</caption><thead><tr><th scope="col">Property</th>{comparison.map((d) => <th scope="col" key={d.id}>{d.title}<button type="button" className={styles.remove} aria-label={`Remove ${d.title} from comparison`} onClick={() => compare(d.id)}>Remove</button></th>)}</tr></thead><tbody>{([['Resolution', 'resolution'], ['Coverage', 'coverage'], ['Timing', 'cadence'], ['Reuse terms', 'terms'], ['Limits', 'limitation']] as const).map(([label, key]) => <tr key={key}><th scope="row">{label}</th>{comparison.map((d) => <td key={d.id}>{d[key]}</td>)}</tr>)}</tbody></table></div>}
        </section>
      </section>
      <aside className={styles.recipe} id="recipe-workspace" aria-labelledby="recipe-title">
        <p className={styles.eyebrow}>Make a script</p><h2 id="recipe-title" ref={recipeTitle} tabIndex={-1}>{selected.title}</h2><code className={styles.asset}>{selected.asset}</code>
        <p>{selected.recipe}</p>
        {context.enabled && <SourceHistory dataset={selected} manifests={context.manifests} loading={context.loading} error={context.error} chooseYear={(value) => setSelection({ id: selectedId, yearText: String(value) })} />}
        <dl className={styles.details}><div><dt>Area</dt><dd>Kansas · Census TIGER 2018 state boundary (FIPS 20)</dd></div><div><dt>Time</dt><dd>{selected.coverage}</dd></div><div><dt>Reuse</dt><dd>{selected.terms} <a href={`${earthEngineUrl(selected)}#terms-of-use`} target="_blank" rel="noreferrer">Read terms ↗</a></dd></div></dl>
        {annual ? <label className={styles.year}>Analysis year<input type="number" min={selected.firstYear!} max={selected.lastYear!} step="1" value={yearText} aria-invalid={Boolean(error)} aria-describedby="recipe-time-note recipe-error" onChange={(event) => { setSelection({ id: selectedId, yearText: event.target.value }); setNotice(""); }} /><small id="recipe-time-note">Recipe range {selected.firstYear}–{selected.lastYear}. Some sensor boundary years are partial. End date is January 1 of the following year, exclusive. Actual data availability is checked when run.</small></label> : <p className={styles.fixed}>Fixed product: year selection is unavailable. {selected.temporalMode === "period-summary" ? "The recipe shows the full historical summary." : "The recipe uses a source mosaic with mixed acquisition dates."}</p>}
        <p id="recipe-error" className={styles.error} role="alert">{error}</p>
        <div className={styles.limit}><strong>What it can’t tell you</strong><p>{selected.limitation}</p></div>
        <EarthEngineDownloads dataset={selected} year={year} invalid={Boolean(error)} />
        <details className={styles.instructions}><summary>Scripts and downloads</summary>
        <div className={styles.recipeActions}><button type="button" disabled={Boolean(error)} onClick={() => save("recipe")}>Download the script (.js)</button><button type="button" disabled={Boolean(error)} onClick={() => void copyRecipe()}>Copy the script</button><button type="button" disabled={Boolean(error)} onClick={() => save("review")}>Download the details (JSON)</button></div>
        {exportable && <div className={styles.recipeActions}><button type="button" onClick={() => saveExport("sample")}>Download small-area Drive export</button><button type="button" onClick={() => saveExport("statewide")}>Download statewide Drive export</button></div>}
        {exportable && <p className={styles.footnote}>This prepares a {year ?? "mixed-date"} pictures. It does not add them to this site. Try the small area first. The whole state makes a large file, so check the space in your Drive.</p>}
        </details>
        <p role="status" className={styles.notice}>{notice}</p>
        <details className={styles.instructions}><summary>How to run and review</summary><ol><li><a href={EARTH_ENGINE_ACCESS} target="_blank" rel="noreferrer">Register an Earth Engine project</a> with the access appropriate to your use.</li><li>Copy the script into the <a href="https://code.earthengine.google.com/" target="_blank" rel="noreferrer">Earth Engine Code Editor</a>. Review it, then run it there.</li><li>Inspect source IDs, coverage, quality flags and missing pixels. Keep the complete inputs and processing record before exporting any data.</li><li>Send in your files for a check. They are not published by themselves.</li></ol><p>These scripts have not been test-run. Read one before you use it.</p></details>
        <details className={styles.code}><summary>Read the script</summary><pre tabIndex={0} aria-label="Generated Earth Engine JavaScript"><code>{recipe || "Choose a valid year to generate the recipe."}</code></pre></details>
        <div className={styles.links}><a href={earthEngineUrl(selected)} target="_blank" rel="noreferrer">Official dataset & citation ↗</a></div>
      </aside>
    </div><SiteFooter />
  </main>;
}
