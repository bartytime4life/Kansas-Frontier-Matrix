// KFM Intake Desk — same-origin client for tools/local_data/intake_service.py.
// All data is rendered with textContent / DOM APIs; nothing from the store is parsed as HTML.
"use strict";

// Only the operator's terminal supplies this capability; the public shell has none.
const WORKSPACE = document.body.dataset.kfmWorkspace || "";
const workspacePath = path => WORKSPACE ? `/api/workspace/${WORKSPACE}${path.slice(4)}` : path;
let TOKEN = (() => {
  const params = new URLSearchParams(location.hash.slice(1));
  const values = params.getAll("kfm-intake");
  const key = "kfm-intake-session";
  let token = "";
  if (values.length) {
    token = values.length === 1 && values[0].length === 43 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : "";
    params.delete("kfm-intake");
    history.replaceState(null, "", location.pathname + location.search + (params.size ? "#" + params : ""));
    try { if (token) sessionStorage.setItem(key, token); else sessionStorage.removeItem(key); } catch { /* Memory still works. */ }
  } else {
    try { token = sessionStorage.getItem(key) || ""; } catch { /* Storage can be disabled. */ }
  }
  return token.length === 43 && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
})();
const SESSION = WORKSPACE ? fetch("/api/session", {cache:"no-store",credentials:"omit",redirect:"error"})
  .then(async response => { if (!response.ok) throw new Error("Could not connect to the local workspace."); TOKEN = (await response.json()).token; })
  : Promise.resolve();
const PAGE = 50;
const VIEW = { lon0: -102.6, lon1: -94.0, lat0: 36.55, lat1: 40.45, w: 800, h: 420 };
// Approximate Kansas outline (WGS84); the north-east edge follows the Missouri River coarsely.
const KANSAS = [[-102.0517, 40.0031], [-95.3083, 40.0], [-95.08, 39.87], [-94.95, 39.90], [-94.88, 39.77], [-95.0, 39.68],
  [-94.95, 39.56], [-94.82, 39.48], [-94.89, 39.40], [-94.71, 39.28], [-94.6077, 39.16], [-94.6077, 36.9986], [-102.0417, 36.9930]];
const TIER_LABELS = { local_store: "Local PC store", database: "Intake database", work_lane: "WORK review lane", git_repo: "Git repository", github_release: "GitHub release" };
const ACTION_LABELS = { keep: "Bytes stay here", index: "Indexed", stage: "Stage review copy", capture_first: "Capture into quarantine first", hold: "On hold",
  metadata_card: "Metadata card eligible", candidate: "Release candidate", bundle: "Bundle with its collection", deny: "Not for GitHub" };
const STATUS_LABELS = {ready:"Ready for routing", review:"Needs review", reviewed:"Accepted locally", blocked:"Blocked"};
const FILE_ID = /^[a-f0-9]{32}$/;
const HOLD_TEXT = {
  RIGHTS_UNKNOWN: "Redistribution rights are unknown. Record the rights basis in the review below, or keep this file local.",
  RIGHTS_RESTRICTED: "Rights restrict redistribution; keep local only.", RIGHTS_DENIED: "Rights deny redistribution; keep local only.",
  SENSITIVITY_UNKNOWN: "Sensitivity has not been declared.", SENSITIVITY_RESTRICTED: "Restricted sensitivity; keep local only.",
  SENSITIVITY_CONTROLLED: "Controlled sensitivity; keep local only.", REVIEW_FLAGS: "Names or content suggest sensitive material; review before sharing.",
  DOMAIN_UNRESOLVED: "No domain could be inferred. Choose a domain in the review below.", FORMAT_UNRECOGNIZED: "The file format was not recognized.",
  REVIEWED_LOCAL_ONLY: "Reviewed for local use. Sharing and release remain on hold.",
  CAPTURE_REQUIRED: "This inbox file is not in the store yet.", OUTSIDE_KANSAS: "The extent lies outside Kansas.",
  GITHUB_BUDGET_EXCEEDED: "It would not fit in the remaining GitHub data budget.",
};
const AI_HOLD_TEXT = {
  CONTENT_SENSITIVITY_REQUIRES_ADMIN: "The review flagged potentially sensitive content for an administrator to check.",
  QWEN_HELD_FOR_ADMIN: "Qwen’s recommendation or confidence requires an administrator decision.",
  DOMAIN_REQUIRES_HUMAN_REVIEW: "A reviewer needs to confirm the subject domain.",
  ARCHIVE_CONTENT_NOT_INSPECTED: "Archive contents need inspection.",
  RASTER_ARCHIVE_REQUIRES_REVIEW: "The archive structure needs review.",
  GZIP_EXTRACTION_REQUIRES_ADMIN: "The compressed text extraction needs review.",
  ZIP_EXTRACTION_REQUIRES_ADMIN: "The zip text extraction needs review.",
};

const $ = (id) => document.getElementById(id);
const state = { offset: 0, total: 0, bbox: null, selected: null, items: [], timer: null, running: false, catalogOnly: false, reviewDirty: false, reviewAllowed: false, reviewDomains: [], itemsRequest: 0, mapRequest: 0, detailTrigger: null };

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child != null) node.append(child);
  return node;
}
function svg(tag, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}
function bytes(n) {
  if (n == null) return "–";
  for (const [unit, size] of [["TB", 1e12], ["GB", 1e9], ["MB", 1e6], ["kB", 1e3]]) if (n >= size) return `${(n / size).toFixed(n >= 10 * size ? 1 : 2)} ${unit}`;
  return `${n} B`;
}
function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.hidden = true; }, 5000);
}
async function api(path, body) {
  await SESSION;
  if (!TOKEN) throw new Error("Open the private connection link printed by Intake Desk in your terminal.");
  const options = body === undefined ? { cache: "no-store", credentials: "omit", redirect: "error", headers: { "X-KFM-Session": TOKEN } }
    : { method: "POST", cache: "no-store", credentials: "omit", redirect: "error", headers: { "Content-Type": "application/json", "X-KFM-Session": TOKEN }, body: JSON.stringify(body) };
  const response = await fetch(workspacePath(path), options);
  const value = await response.json().catch(() => ({ error: "INVALID_RESPONSE" }));
  if (!response.ok) throw new Error(value.error === "LIBRARY_SEARCH_MINIMUM_3_CHARACTERS" ? "Type at least 3 characters to search the imported library." : value.error || `HTTP_${response.status}`);
  return value;
}
const project = ([lon, lat]) => [((lon - VIEW.lon0) / (VIEW.lon1 - VIEW.lon0)) * VIEW.w, ((VIEW.lat1 - lat) / (VIEW.lat1 - VIEW.lat0)) * VIEW.h];
const unproject = (x, y) => [VIEW.lon0 + (x / VIEW.w) * (VIEW.lon1 - VIEW.lon0), VIEW.lat1 - (y / VIEW.h) * (VIEW.lat1 - VIEW.lat0)];

// --- summary and budget ----------------------------------------------------

function renderOverview(o) {
  $("sum-files").textContent = o.files.toLocaleString();
  $("sum-bytes").textContent = bytes(o.bytes);
  for (const status of ["ready", "review", "reviewed", "blocked"]) $(`sum-${status}`).textContent = (o.by_status[status]?.files ?? 0).toLocaleString();
  const b = o.budget;
  const level = $("budget-level");
  level.textContent = b.level === "ok" ? "within budget" : b.level === "warn" ? "nearing ceiling" : "over ceiling";
  level.className = `chip ${b.level}`;
  const segments = [
    ["Recorded GitHub storage", b.committed_bytes, "var(--committed)"],
    ["Planned release candidates", b.planned_bytes, "var(--planned)"],
    ["Free for new data", b.available_for_new_data_bytes, "var(--free)"],
    ["Reserved for code & interface", b.reserved_for_code_and_interface_bytes, "var(--reserve)"],
  ];
  const gauge = $("gauge");
  const legend = $("gauge-legend");
  gauge.replaceChildren();
  legend.replaceChildren();
  for (const [label, value, color] of segments) {
    const span = el("span", { title: `${label}: ${bytes(value)}` });
    span.style.width = `${Math.max(0, (value / b.github_limit_bytes) * 100)}%`;
    span.style.background = color;
    gauge.append(span);
    const swatch = el("i");
    swatch.style.background = color;
    legend.append(el("li", {}, swatch, `${label} ${bytes(value)}`));
  }
  gauge.setAttribute("aria-label", `Project GitHub budget: ${bytes(b.committed_bytes)} recorded of ${bytes(b.github_limit_bytes)}; ${bytes(b.available_for_new_data_bytes)} free for data. Local PC storage is separate.`);
  fillSelect($("f-family"), Object.keys(o.by_family), "Any format");
  fillSelect($("f-domain"), Object.keys(o.by_domain).filter((d) => d !== "None"), "Any domain");
}
function fillSelect(select, values, blank) {
  const current = select.value;
  select.replaceChildren(el("option", { value: "", text: blank }), ...values.sort().map((v) => el("option", { value: v, text: v })));
  select.value = values.includes(current) ? current : "";
}

// --- job -------------------------------------------------------------------

function renderJob(status) {
  const job = status.job;
  state.running = job.state === "running";
  $("analyze").disabled = state.running || status.analysisAllowed === false;
  $("analyze").hidden = status.analysisAllowed === false;
  $("cancel").hidden = !state.running;
  $("include-inbox").disabled = !status.inboxConfigured || status.analysisAllowed === false;
  $("include-inbox").parentElement.hidden = status.analysisAllowed === false;
  $("include-inbox").parentElement.title = status.inboxConfigured ? "" : "Start the service with --inbox to analyze downloads";
  const counts = `${job.discovered} found · ${job.analyzed} analyzed · ${job.reused} unchanged${job.failed ? ` · ${job.failed} failed` : ""}`;
  $("job").textContent = state.running ? `Analyzing… ${counts}` : job.state === "idle" ? "" : `Last run ${job.state}: ${counts}${job.error ? ` (${job.error})` : ""}`;
  if (status.analysisAllowed === false) $("job").textContent = status.catalogBrowsingAllowed ? "Imported library · browse and inspect" : "Private review · analysis is disabled";
}
async function poll() {
  try {
    const status = await api("/api/status");
    const wasRunning = state.running;
    renderJob(status);
    if (wasRunning && !state.running) await refresh();
    clearTimeout(state.timer);
    state.timer = setTimeout(poll, state.running ? 1000 : 10000);
  } catch (error) {
    $("job").textContent = `Service unavailable (${error.message})`;
    state.timer = setTimeout(poll, 5000);
  }
}

// --- list and map -----------------------------------------------------------

function query(extra = {}) {
  const params = new URLSearchParams();
  for (const [key, id] of [["text", "f-text"], ["status", "f-status"], ["lane", "f-lane"], ["family", "f-family"], ["domain", "f-domain"]]) {
    const value = $(id).value.trim();
    if (value) params.set(key, value);
  }
  if (state.bbox) params.set("bbox", state.bbox.map((v) => v.toFixed(4)).join(","));
  for (const [key, value] of Object.entries(extra)) params.set(key, String(value));
  return params.toString();
}

function recordLink(id, label, attributes = {}) {
  if (!WORKSPACE || !FILE_ID.test(id)) return el("span", {...attributes, text:label});
  const path = WORKSPACE === "library" ? "/library" : "/working-data";
  return el("a", {...attributes, text:label, href:`${path}?item=${id}`, onclick:event => {
    event.stopPropagation();
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void openItem(id);
  }});
}
async function loadItems() {
  const sequence = ++state.itemsRequest;
  const requested = query({ limit: PAGE, offset: state.offset });
  const listing = await api(`/api/items?${requested}`);
  if (sequence !== state.itemsRequest || requested !== query({ limit: PAGE, offset: state.offset })) return;
  state.items = listing.items;
  state.total = listing.total;
  const rows = $("rows");
  rows.replaceChildren();
  const unresolved = listing.spatial_unverified_geoparquet ?? 0;
  if (unresolved > 0) {
    const files = unresolved === 1 ? "file has" : "files have";
    rows.append(el("tr", {}, el("td", { colspan: "7", class: "muted",
      text: `${unresolved.toLocaleString()} GeoParquet ${files} unverified coverage. Clear the area filter to see them in the file list.` })));
  }
  if (!listing.items.length) rows.append(el("tr", {}, el("td", { colspan: "7", class: "muted",
    text: unresolved > 0 ? "No files with known coverage match this area." : "No files match. Run an analysis or change the filters." })));
  for (const item of listing.items) {
    const name = item.name;
    const time = item.time_start ? (item.time_start === item.time_end ? item.time_start : `${item.time_start} → ${item.time_end}`) : "–";
    const row = el("tr", { ...(WORKSPACE ? {} : {tabindex:"0"}), "data-id": item.id,
      onclick: () => openItem(item.id), onkeydown: event => { if (!WORKSPACE && event.key === "Enter") openItem(item.id); } },
      el("td", {}, recordLink(item.id, name, {class:"path",title:item.relative_path}), el("span", { class: "sub", text: item.declared_label || `${item.lane} · ${item.relative_path}` }), item.ai_review ? el("span",{class:"ai-description",text:`Qwen · ${item.ai_review.outcome}: ${item.ai_review.description}`}) : null),
      el("td", { text: item.kind }), el("td", { text: item.domain || "–" }), el("td", { text: item.kansas }), el("td", { class: "time", text: time }),
      el("td", { class: "num", text: bytes(item.size_bytes) }), el("td", {}, el("span", { class: `chip ${item.status}`, text: STATUS_LABELS[item.status] || item.status })));
    if (item.id === state.selected) row.classList.add("selected");
    rows.append(row);
  }
  const last = Math.min(state.offset + PAGE, state.total);
  $("page").textContent = state.total ? `${state.offset + 1}–${last} of ${state.total.toLocaleString()}` : "";
  $("prev").disabled = state.offset === 0;
  $("next").disabled = last >= state.total;
}
async function loadMap() {
  const sequence = ++state.mapRequest;
  const requested = query();
  const collection = await api(`/api/extents?${requested}`);
  if (sequence !== state.mapRequest || requested !== query()) return;
  const map = $("map");
  map.replaceChildren();
  for (let lon = -102; lon <= -94; lon += 2) {
    const [x] = project([lon, 0]);
    map.append(svg("line", { class: "grid", x1: x, x2: x, y1: 0, y2: VIEW.h }));
    const label = svg("text", { class: "gridlabel", x: x + 3, y: VIEW.h - 4 });
    label.textContent = `${-lon}°W`;
    map.append(label);
  }
  for (let lat = 37; lat <= 40; lat += 1) {
    const [, y] = project([0, lat]);
    map.append(svg("line", { class: "grid", x1: 0, x2: VIEW.w, y1: y, y2: y }));
    const label = svg("text", { class: "gridlabel", x: 3, y: y - 3 });
    label.textContent = `${lat}°N`;
    map.append(label);
  }
  map.append(svg("polygon", { class: "state", points: KANSAS.map((p) => project(p).join(",")).join(" ") }));
  const features = [...collection.features].sort((a, b) => area(b) - area(a));
  for (const feature of features) {
    const p = feature.properties;
    const cls = `ext ${p.status}${p.id === state.selected ? " selected" : ""}`;
    let shape;
    if (feature.geometry.type === "Point") {
      const [x, y] = project(feature.geometry.coordinates);
      shape = svg("circle", { class: `${cls} pt`, cx: x, cy: y, r: 5 });
    } else {
      const ring = feature.geometry.coordinates[0];
      const [x0, y1] = project(ring[0]);
      const [x1, y0] = project(ring[2]);
      shape = svg("rect", { class: cls, x: x0, y: y0, width: Math.max(2, x1 - x0), height: Math.max(2, y1 - y0) });
    }
    const title = svg("title");
    title.textContent = `${p.label} · ${p.kind} · ${p.status}`;
    shape.append(title);
    shape.dataset.id = p.id;
    map.append(shape);
  }
  if (state.bbox) {
    const [x0, y0] = project([state.bbox[0], state.bbox[3]]);
    const [x1, y1] = project([state.bbox[2], state.bbox[1]]);
    map.append(svg("rect", { class: "brush", x: x0, y: y0, width: x1 - x0, height: y1 - y0 }));
  }
}
const area = (f) => (f.geometry.type === "Point" ? 0 : Math.abs((f.geometry.coordinates[0][2][0] - f.geometry.coordinates[0][0][0]) * (f.geometry.coordinates[0][2][1] - f.geometry.coordinates[0][0][1])));

function setupBrush() {
  const map = $("map");
  let start = null;
  let brush = null;
  const point = (event) => {
    const box = map.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * VIEW.w, ((event.clientY - box.top) / box.height) * VIEW.h];
  };
  map.addEventListener("pointerdown", (event) => {
    start = point(event);
    start.target = event.target;
    brush = svg("rect", { class: "brush", x: start[0], y: start[1], width: 0, height: 0 });
    map.append(brush);
    map.setPointerCapture(event.pointerId);
  });
  map.addEventListener("pointermove", (event) => {
    if (!start) return;
    const [x, y] = point(event);
    brush.setAttribute("x", Math.min(x, start[0]));
    brush.setAttribute("y", Math.min(y, start[1]));
    brush.setAttribute("width", Math.abs(x - start[0]));
    brush.setAttribute("height", Math.abs(y - start[1]));
  });
  map.addEventListener("pointerup", (event) => {
    if (!start) return;
    const end = point(event);
    const moved = Math.abs(end[0] - start[0]) > 6 && Math.abs(end[1] - start[1]) > 6;
    brush.remove();
    if (moved) {
      const [lonA, latA] = unproject(Math.min(start[0], end[0]), Math.max(start[1], end[1]));
      const [lonB, latB] = unproject(Math.max(start[0], end[0]), Math.min(start[1], end[1]));
      state.bbox = [lonA, latA, lonB, latB].map((v, i) => Math.max(i % 2 ? -90 : -180, Math.min(i % 2 ? 90 : 180, v)));
      $("clear-area").hidden = false;
      state.offset = 0;
      reload();
    } else if (start.target.dataset && start.target.dataset.id) openItem(start.target.dataset.id);
    start = null;
  });
}

// --- details -----------------------------------------------------------------

function kv(pairs) {
  const list = el("dl", { class: "kv" });
  for (const [key, value] of pairs) if (value != null && value !== "") list.append(el("dt", { text: key }), el("dd", { text: String(value) }));
  return list;
}
async function openItem(id) {
  const opening = $("drawer").hidden || state.selected !== id;
  if (opening && state.reviewDirty && !confirm("This file review has unsaved changes. Open another file?")) return;
  if (opening) state.detailTrigger = document.activeElement;
  state.selected = id;
  let item;
  try { item = await api(`/api/items/${id}`); } catch (error) { toast(`Could not load item: ${error.message}`); return; }
  if (state.selected !== id) return;
  const p = item.profile;
  const d = item.decision;
  const s = p.spatial;
  const geoparquet = p.format.kind === "geoparquet";
  const crs = geoparquet && !p.issues.includes("geoparquet_extent_unverified") ? null : s.crs;
  const t = p.temporal || {};
  $("d-title").textContent = (item.declared?.relative_path || item.relative_path).split("/").pop();
  const body = $("d-body");
  body.replaceChildren();
  body.append(el("p", {}, el("span", { class: `chip ${d.status}`, text: STATUS_LABELS[d.status] || d.status }), " ", el("span", { class: "muted", text: `${item.lane} · ${bytes(item.size_bytes)}` })));
  if (WORKSPACE === "working" && FILE_ID.test(item.id)) {
    const evidence = new URLSearchParams({item: item.id});
    if (/^[a-f0-9]{64}$/.test(item.sha256 || "")) evidence.set("sha256", item.sha256);
    body.append(el("p", {}, el("a", {href: "/api/workspace/acceptance/page?" + evidence + "#dataset-evidence",
      text: "Inspect dataset acceptance evidence (admin)"})));
  }
  const origin = item.studio_origin;
  if (WORKSPACE === "working" && origin && FILE_ID.test(origin.fileId)) {
    body.append(el("div", {class:"record-origin"}, el("a", {href:`/?file=${origin.fileId}`,text:"Open original in Studio"}),
      el("small", {class:"muted",text:`Sent from saved review revision ${origin.reviewVersion}`})));
  }
  if (d.holds.length) {
    body.append(el("h3", { text: d.status === "reviewed" ? "Remaining sharing holds" : "What needs attention" }));
    const holds = el("ul");
    for (const hold of d.holds) holds.append(el("li", { text: HOLD_TEXT[hold] || hold }));
    body.append(holds);
  }
  if (item.source_receipt) {
    const receipt = item.source_receipt;
    body.append(el("details",{class:"record-origin"},el("summary",{text:"Source receipt"}),
      el("p",{class:"fine",text:"The receipt matches the file hash recorded in Working Data."}),
      kv([["Feed",receipt.feed],["Provider",receipt.providerHost],["Retrieved",receipt.retrievedAt],
          ["Local receipt",receipt.path],["Receipt SHA-256",receipt.sha256]])));
  }
  if (item.ai_review) {
    const ai=item.ai_review,a=ai.attribution;
    const section=el("section",{class:"ai-review"},el("h3",{text:"Local Qwen review"}),
      el("strong",{text:ai.title}),el("p",{text:ai.description}),
      el("p",{class:"fine",text:`AI reviewer: ${a.model} · requested by ${a.requested_by} · ${ai.outcome==='accepted'?'Accepted for private local use':ai.outcome==='pending'?'AI draft saved; not accepted':'Held for admin review'} · ${ai.reviewed_at}`}),
      el("p",{class:"fine",text:`Review scope: ${a.coverage}. Confidence: ${ai.confidence} (model self-assessment).`}));
    if (ai.concerns?.length) section.append(el("ul",{},...ai.concerns.map(v=>el("li",{text:v}))));
    if (ai.outcome === "held" && ai.holds?.length) {
      section.append(el("h4",{text:"Review hold reasons"}),
        el("ul",{},...ai.holds.map(code=>el("li",{text:AI_HOLD_TEXT[code] || HOLD_TEXT[code] || code}))));
    }
    if (a.acceptance_basis === "owner_requested_private_reference") section.append(el("p",{class:"fine",text:
      `Accepted as a private catalog reference under the owner's request. Qwen's original recommendation: ${a.qwen_original_recommendation}. Its uncertainty and source limitations remain recorded.`}));
    if (a.description_rendering) section.append(el("p",{class:"fine",text:
      a.description_rendering.version === 'source-passages-v3-raster-metadata'
        ? "Qwen selected the archive metadata passages. KFM checked the saved archive and grid structure; these checks do not independently certify climate values."
        : a.description_rendering.version === 'source-passages-v3-text-availability'
        ? "KFM recovered no readable text. Qwen reviewed the supplied catalog context; the source content remains unverified."
        : a.description_rendering.passage_ids?.includes('no_usable_excerpt')
        ? "KFM found no usable OCR excerpt. Qwen reviewed the supplied catalog context; the source content remains unverified."
        : "Qwen selected the quoted source passages. KFM rendered the quotations and measured inspection scope; OCR names, dates and historical assertions remain unverified."}));
    if (a.text_extraction) {
      const x=a.text_extraction;
      section.append(el("p",{class:"fine",text:`Gzip text inspected: ${x.text_characters} characters from ${x.expanded_bytes} expanded bytes; ${x.compressed_bytes_read} compressed bytes read. ${x.text_truncated?'Bounded excerpt; more text remains unchecked.':'Complete text of the first member supplied.'} First-member CRC ${x.crc_validated?'validated':'not validated'}.`}));
    }
    if (a.review_reused) section.append(el("p",{class:"fine",text:`The earlier Qwen review was reused with its original generation time: ${a.generated_at}. The owner's local acceptance is recorded separately.`}));
    section.append(el("details",{},el("summary",{text:"Evidence and AI attribution"}),
      el("ul",{},...ai.evidence.map(v=>el("li",{text:`${v.source}: ${v.quote}`}))),
      kv([["Model digest",a.model_digest],["Requested by",a.requested_by],["Batch",a.batch_id],
          ["Prompt",a.prompt_version],["Input fingerprint",a.input_sha256],["Response fingerprint",a.response_sha256]])));
    body.append(section);
  }
  body.append(reviewForm(item));
  body.append(el("h3", { text: "Where it goes" }));
  const placements = el("ul", { class: "placements" });
  for (const placement of d.placements) {
    const button = !state.catalogOnly && placement.tier === "work_lane" && placement.action === "stage" ? applyButton(id, "stage", "Stage copy")
      : !state.catalogOnly && placement.tier === "git_repo" && placement.action === "metadata_card" ? applyButton(id, "card", "Write card") : el("span", { class: "muted", text: ACTION_LABELS[placement.action] || placement.action });
    const why = [placement.reason, placement.target || placement.path, placement.bytes != null ? bytes(placement.bytes) : null, placement.asset_parts > 1 ? `${placement.asset_parts} release parts` : null].filter(Boolean).join(" · ");
    placements.append(el("li", {}, el("span", { class: "tier", text: TIER_LABELS[placement.tier] || placement.tier }), button, el("span", { class: "why", text: why })));
  }
  body.append(placements);
  if (item.local_file) body.append(el("h3", { text: "File on this PC" }), el("pre", { text: item.local_file }));
  body.append(el("h3", { text: "What is in it" }), kv([
    ["Format", `${p.format.kind} (${p.format.family})`], ["Media type", p.format.media_type],
    [geoparquet ? "Declared CRS (unverified)" : "CRS", crs],
    geoparquet ? ["Declared bounds (unverified)", s.native_bbox?.join(", ")]
      : ["Extent (WGS84)", s.bbox_wgs84?.map((v) => v.toFixed(4)).join(", ")],
    ["Kansas", geoparquet ? "unknown" : s.kansas], ["Geometry", Object.keys(s.geometry_types || {}).join(", ")], ["Rows", p.structure.rows], ["Features", p.structure.features], ["Points", p.structure.points],
    ["Raster", p.structure.width ? `${p.structure.width} × ${p.structure.height} px, ${p.structure.bands ?? 1} band(s)` : null], ["Pages", p.structure.pages],
    ["Members", p.structure.members], ["Fields", (p.structure.fields || []).slice(0, 20).join(", ")],
  ]));
  body.append(el("h3", { text: "Time (kept separate)" }), kv([
    ["Content coverage", t.content_start ? `${t.content_start} → ${t.content_end}` : "not found in content"], ["From fields", (t.time_fields || []).join(", ")],
    ["File metadata", t.file_metadata_time], ["Path year hint", t.path_year_hint?.join("–")], ["Profiled", p.profiled_at],
  ]));
  if (item.declared) {
    body.append(el("h3", { text: "Declared at capture" }), kv([
      ["Source", item.declared.source_id], ["Dataset", item.declared.dataset_id], ["Version", item.declared.version], ["Domain", item.declared.domain],
      ["Source URI", item.declared.source_uri], ["License", item.declared.rights?.license_id], ["Redistribution", item.declared.rights?.redistribution],
      ["Sensitivity", item.declared.sensitivity], ["Captured", item.declared.captured_at],
    ]));
  }
  if (p.issues.length || d.review_flags.length) {
    body.append(el("h3", { text: "Analysis notes" }));
    const notes = el("div", { class: "holds" });
    for (const note of [...d.review_flags, ...p.issues]) notes.append(el("span", { class: "hold", text: note }));
    body.append(notes);
  }
  if (item.applications.length) {
    body.append(el("h3", { text: "Applied" }));
    const applied = el("ul");
    for (const a of item.applications) applied.append(el("li", { text: `${a.applied_at} · ${a.action} → ${a.target}` }));
    body.append(applied);
  }
  if (item.ai_review_history?.length) {
    const history=el("details",{class:"review-history"},el("summary",{text:"AI review history"}));
    history.append(el("ul",{},...item.ai_review_history.map(r=>el("li",{},
      el("strong",{text:`${r.reviewed_at} · ${r.attribution.model} · ${r.outcome} · requested by ${r.attribution.requested_by}`}),
      el("p",{text:r.description}),el("small",{text:`Snapshot SHA-256: ${r.sha256}`})))));
    body.append(history);
  }
  if (item.review_history?.length) {
    const history = el("details", { class: "review-history" }, el("summary", { text: "Review history" }));
    const list = el("ul");
    for (const entry of item.review_history) list.append(el("li", {},
      el("strong", { text: `${entry.reviewed_at} · ${entry.reviewer}${entry.ai_attribution ? ` · AI review requested by ${entry.ai_attribution.requested_by}` : ""} · ${entry.decision === "local" ? "Reviewed, keep local" : entry.decision === "public" ? "Public routing approved" : "Reopened"}` }),
      el("p", { text: entry.note }), el("small", { text: `File SHA-256: ${entry.sha256}` })));
    history.append(list); body.append(history);
  }
  body.append(el("details", {}, el("summary", { text: "Full record (JSON)" }), el("pre", { text: JSON.stringify(item, null, 2) })));
  $("drawer").hidden = false;
  if (WORKSPACE && opening) {
    state.reviewDirty = false;
    const url = new URL(location.href);
    url.searchParams.set("item", id);
    history.replaceState(null, "", url);
    $("drawer").scrollTop = 0;
    $("d-close").focus({preventScroll:true});
  }
  for (const row of document.querySelectorAll("#rows tr")) row.classList.toggle("selected", row.dataset.id === id);
  loadMap().catch(() => {});
}
function reviewForm(item) {
  const current = item.decision.operator_review;
  const section = el("section", { class: "operator-review", "aria-label": "Review this file" });
  section.append(el("h3", { text: "Review this file" }));
  if (!state.reviewAllowed) {
    section.append(el("p", { class: "fine", text: "This library is read-only. Review captured files in the Working Data desk." }),
      el("a", { href: WORKSPACE ? "/working-data" : "http://127.0.0.1:8770/", text: WORKSPACE ? "Open Working Data →" : "Open KFM Dashboard →" }));
    return section;
  }
  if (!item.sha256 || item.lane === "inbox" || !item.present || item.decision.blocking_issues.length) {
    section.append(el("p", { class: "fine", text: item.decision.blocking_issues.length ? "Resolve the blocking file issues and analyze again before completing review." : "Capture and hash this file, then analyze it before completing review." }));
    return section;
  }
  if (current) section.append(el("p", { class: "review-saved", text: `${current.decision === "local" ? "✓ Reviewed — keep local" : "✓ Approved for public routing"} · ${current.reviewer} · ${current.reviewed_at}` }));
  else if (item.review_history?.length) section.append(el("p", { class: "fine", text: "The previous decision is no longer active. The file or its metadata changed, or review was reopened." }));
  const details = el("details", {}, el("summary", { text: current ? "Change or reopen review" : "Record a review decision" }));
  if (!current) details.open = true;
  const form = el("form", { class: "review-form" });
  const field = (name, label, control) => {
    control.id = `review-${name}`; control.name = name;
    form.append(el("label", { for: control.id, text: label }), control);
    return control;
  };
  const select = (pairs, value) => {
    const control = el("select");
    for (const [id, label] of pairs) control.append(el("option", { value: id, text: label }));
    control.value = value; return control;
  };
  const decision = field("decision", "Decision", select([["local", "Reviewed — keep on this PC"], ["public", "Approve for public routing"], ...(current ? [["reopen", "Reopen — needs review again"]] : [])], current?.decision || "local"));
  const domain = field("domain", "Domain", select([["", "Unassigned"], ...state.reviewDomains.map(value => [value, value.replaceAll("-", " ")])], current?.domain || item.decision.domain || ""));
  const rights = field("rights", "Redistribution rights", select([["unknown", "Unknown — keep local"], ["allowed", "Allowed"], ["restricted", "Restricted"], ["denied", "Denied"]], current?.rights || item.declared?.rights?.redistribution || "unknown"));
  const sensitivity = field("sensitivity", "Sensitivity", select([["unknown", "Not determined — keep local"], ["public", "Public"], ["restricted", "Restricted"], ["controlled", "Controlled"]], current?.sensitivity || item.declared?.sensitivity || "unknown"));
  const reference = field("reference", "Rights reference or license", el("input", { type: "text", maxlength: "512", placeholder: "License, provider policy URL, or rights reference", value: current?.reference || item.declared?.rights?.license_id || "" }));
  const reviewer = field("reviewer", "Reviewed by", el("input", { type: "text", required: "", maxlength: "80", autocomplete: "name", placeholder: "Your name", value: current?.ai_attribution ? "" : current?.reviewer || "" }));
  const note = field("note", "Review note", el("textarea", { required: "", minlength: "8", maxlength: "1600", rows: "3", placeholder: "What you checked and the basis for your decision" }));
  note.value = current?.note || "";
  const confirm = el("input", { type: "checkbox", required: "" });
  const confirmLabel = el("label", { class: "review-confirm" }, confirm, " I reviewed this exact file and the details above.");
  const explanation = el("p", { class: "fine" });
  const message = el("p", { class: "review-message", role: "status", "aria-live": "polite" });
  const submit = el("button", { type: "submit", class: "primary", text: "Save review" });
  form.append(explanation, confirmLabel, submit, message);
  const explain = () => {
    const publicReview = decision.value === "public";
    reference.required = publicReview; domain.required = publicReview;
    explanation.textContent = publicReview ? "Public routing requires an assigned domain, allowed redistribution, public sensitivity, a rights reference, and no remaining file or review flags. Saving does not upload or publish the file." : decision.value === "reopen" ? "This restores the analyzer's original decision and keeps the review history." : "Marks review complete for local use. Unknown rights and sensitivity can stay unknown; sharing remains on hold. Applies only to this file, not future captures.";
  };
  decision.addEventListener("change", explain); explain();
  form.addEventListener("submit", async event => {
    event.preventDefault(); submit.disabled = true; message.textContent = "Saving review…";
    const errors = { REVIEW_PUBLIC_DETAILS_REQUIRED: "Public routing needs a domain, allowed rights, public sensitivity, and a rights reference.", REVIEW_PUBLIC_HOLDS_REMAIN: "File or sensitivity flags still need resolution. Use ‘Reviewed — keep on this PC’ while those holds remain.", REVIEW_CAPTURE_RESTRICTION_REMAINS: "The capture explicitly restricts sharing. Keep it local until the original restriction is resolved.", REVIEW_CONTENT_CHANGED_REANALYZE: "The file changed. Analyze the store again before reviewing it.", REVIEW_STALE_FILE: "The file changed. Reopen it and review the current version.", REVIEW_STALE_DECISION: "Another decision was saved. Reopen the file before changing it.", INTAKE_BUSY: "Analysis or another write is running. Try again when it finishes.", ANALYSIS_ALREADY_RUNNING: "Wait for analysis to finish before saving a review." };
    try {
      await api("/api/review", { id: item.id, sha256: item.sha256, revision: item.review_history?.[0]?.revision || 0,
        decision: decision.value, domain: domain.value, rights: rights.value, sensitivity: sensitivity.value,
        reference: reference.value, reviewer: reviewer.value, note: note.value, confirmed: confirm.checked });
      state.reviewDirty = false;
      await refresh();
      if (state.selected === item.id) await openItem(item.id);
      toast("Review saved. Status and routing have been updated.");
    } catch (error) { message.textContent = errors[error.message] || `Review not saved: ${error.message}`; submit.disabled = false; }
  });
  details.append(form); section.append(details); return section;
}
function applyButton(id, action, label) {
  return el("button", { type: "button", class: "primary", text: label, onclick: async (event) => {
    event.target.disabled = true;
    try {
      const result = await api("/api/apply", { id, action });
      toast(result.outcome === "APPLIED" ? `Done: ${result.target}` : `${result.outcome}: ${result.target}`);
      await openItem(id);
    } catch (error) {
      toast(`Not applied: ${error.message}`);
      event.target.disabled = false;
    }
  } });
}

// --- release plan -------------------------------------------------------------

async function loadPlan() {
  const plan = await api("/api/release-plan");
  const host = $("plan");
  host.replaceChildren();
  const after = plan.budget_after_plan;
  host.append(el("p", { class: "muted", text: `${plan.selected.length} candidate file(s), ${bytes(plan.selected_bytes)}. Free for data after this plan: ${bytes(after.available_for_new_data_bytes)} of the ${bytes(after.data_ceiling_bytes)} data ceiling; ${bytes(after.reserved_for_code_and_interface_bytes)} stays reserved for code and interface work.` }));
  if (!plan.selected.length && !plan.deferred.length) {
    host.append(el("p", { class: "muted", text: "Only files with allowed redistribution, public sensitivity and no review flags become candidates. Everything else stays on this PC." }));
    return;
  }
  const table = el("table", {}, el("thead", {}, el("tr", {}, ...["File", "Domain", "Parts", "Size", "SHA-256"].map((h) => el("th", { text: h })))));
  const tbody = el("tbody");
  for (const row of plan.selected) tbody.append(el("tr", { onclick: () => openItem(row.id) }, el("td", { text: row.relative_path }), el("td", { text: row.domain || "–" }),
    el("td", { text: String(row.asset_parts) }), el("td", { class: "num", text: bytes(row.bytes) }), el("td", { text: row.sha256.slice(0, 16) + "…" })));
  for (const row of plan.deferred) tbody.append(el("tr", { onclick: () => openItem(row.id) }, el("td", { text: row.id }), el("td", { text: "deferred" }), el("td", { text: "–" }),
    el("td", { class: "num", text: bytes(row.bytes) }), el("td", { text: row.reason })));
  table.append(tbody);
  host.append(table);
}

// --- wiring ---------------------------------------------------------------------

async function reload() {
  try { await Promise.all([loadItems(), loadMap()]); } catch (error) { toast(`Could not load files: ${error.message}`); }
}
async function loadPipelineHealth() {
  if (state.catalogOnly) return;
  const box = $("pipeline-health");
  if (!box) return;
  box.hidden = false;
  try {
    const health = await api("/api/pipeline-health");
    renderIntakeBackup(health.intakeBackup);
    $("pipeline-health-state").textContent = health.state === "unavailable" ? "Pipeline report unavailable. Check the capture service." : `${health.stale ? "Report is out of date" : "Last checked"}: ${health.checkedAt}. Publication: ${health.publication}. Last tick: ${health.lastTick?.state || "unknown"}${health.lastTick?.reason ? " (" + health.lastTick.reason + ")" : ""}.`;
    $("pipeline-health-jobs").replaceChildren(...health.jobs.map(job => el("article", {},
      el("strong", { text: `${job.sourceId}: ${job.state}${job.exhausted ? " · retries exhausted" : ""}` }),
      el("p", { text: `Candidate validation: ${job.candidateState || "not checked"}${job.candidateReason ? " (" + job.candidateReason + ")" : ""}.` }),
      el("p", { text: `Last attempt: ${job.lastAttemptAt || "unknown for older jobs"}. Last successful capture: ${job.lastSuccessfulCaptureAt || "unknown for older jobs"}. Next eligible: ${job.nextEligibleAt || "unknown"}.` }),
      ...(job.reason ? [el("p", { text: `Hold: ${job.reason}` })] : []))));
    $("pipeline-health-backup").textContent = `Storage: ${health.storage?.state || "unknown"} (${bytes(health.storage?.freeBytes)} free). Working backup: ${health.backup?.state || "unknown"}. Restore: ${health.restore?.state || "unknown"}${health.restore?.matchesLatestBackup === false ? " (does not test the latest backup)" : ""}. Preserved archive: ${health.preservedArchiveBackup?.state || "unknown"}.`;
  } catch {
    renderIntakeBackup(null);
    $("pipeline-health-state").textContent = "Pipeline report could not be read. Check the capture service.";
  }
}
function renderIntakeBackup(proof) {
  const panel = $("intake-backup");
  panel.hidden = !proof;
  if (!proof) { panel.replaceChildren(); return; }
  const time = value => new Date(value).toLocaleString();
  const selected = proof.selectedFiles?.toLocaleString();
  const verified = proof.verifiedFiles?.toLocaleString();
  const messages = {
    verified: [`${verified} selected intake files verified`, `Latest files copy completed ${time(proof.receiptTime)}. Source hashes, descriptions, review receipts and Qwen credits checked ${time(proof.verifiedAt)}.`],
    running: ["Intake backup is running", "Verification follows the files copy."],
    pending: ["Intake backup verification pending", `${verified} of ${selected} selected files verified for the latest copy.`],
    failed: ["Intake backup needs attention", "Check the local backup service and verification report."],
    unavailable: ["Intake backup verification unavailable", "Check the dedicated backup drive and latest files copy."],
    stale: ["Intake backup status is out of date", `Last checked ${time(proof.checkedAt)}.`],
  };
  const [title, detail] = messages[proof.state];
  if (panel.textContent !== title + detail) panel.replaceChildren(el("strong", {text:title}), el("p", {class:"fine",text:detail}));
}
async function refresh() {
  void loadPipelineHealth();
  try { renderOverview(await api("/api/overview")); } catch (error) { toast(`Could not load summary: ${error.message}`); }
  await reload();
  loadPlan().catch((error) => toast(`Could not load plan: ${error.message}`));
}
let debounce;
$("filters").addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(() => { state.offset = 0; reload(); }, 250); });
$("filters").addEventListener("submit", (event) => event.preventDefault());
$("prev").addEventListener("click", () => { state.offset = Math.max(0, state.offset - PAGE); loadItems(); });
$("next").addEventListener("click", () => { state.offset += PAGE; loadItems(); });
$("clear-area").addEventListener("click", () => { state.bbox = null; $("clear-area").hidden = true; state.offset = 0; reload(); });
$("d-close").addEventListener("click", () => {
  if (state.reviewDirty && !confirm("This file review has unsaved changes. Close it?")) return;
  $("drawer").hidden = true;
  state.selected = null;
  state.reviewDirty = false;
  if (!WORKSPACE) { reload(); return; }
  const url = new URL(location.href);
  url.searchParams.delete("item");
  history.replaceState(null, "", url);
  document.querySelector("#rows tr.selected")?.classList.remove("selected");
  const trigger = state.detailTrigger;
  (trigger && trigger.isConnected && trigger !== document.body && !$("drawer").contains(trigger) ? trigger : $("f-text")).focus({preventScroll:true});
  loadMap().catch(() => {});
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !$("drawer").hidden) $("d-close").click(); });
$("analyze").addEventListener("click", async () => {
  try {
    await api("/api/analyze", { includeInbox: $("include-inbox").checked });
    state.running = true;
    poll();
  } catch (error) { toast(`Analysis not started: ${error.message}`); }
});
$("cancel").addEventListener("click", () => api("/api/cancel", {}).catch((error) => toast(error.message)));
setupBrush();
async function boot() {
  try {
    const status = await api("/api/status");
    renderJob(status);
    state.catalogOnly = status.catalogBrowsingAllowed === true;
    state.reviewAllowed = status.reviewAllowed === true;
    state.reviewDomains = status.reviewDomains || [];
    if (state.catalogOnly) {
      document.title = "KFM Data Library";
      document.querySelector(".brand strong").textContent = "KFM Data Library";
      $("desk-subtitle").textContent = "Imported KFM library · browse files, source metadata, geography and review holds";
      $("reviewed-summary").hidden = true;
      document.querySelector(".cards").classList.add("catalog-cards");
    }
    if (status.analysisAllowed === false && !state.catalogOnly) {
      for (const id of ["indexing-summary", "indexing-workspace", "indexing-release-plan"]) $(id).hidden = true;
      $("desk-subtitle").textContent = "Inspect selected local collections, their source evidence and pending review.";
      return;
    }
    if (WORKSPACE) {
      $("workspace-connection").textContent = "● Local only · Connected";
      if (!state.catalogOnly) document.querySelector(".data-workspace .brand strong").textContent = "Working Data";
    }
    const bookmark = new URLSearchParams(location.search);
    const requested = bookmark.get("item");
    const text = bookmark.get("text");
    if (WORKSPACE && text) $("f-text").value = text.slice(0, 120);
    if (WORKSPACE === "working" && !state.catalogOnly) $("working-jumps").hidden = false;
    if (WORKSPACE && requested && FILE_ID.test(requested)) void openItem(requested);
    await refresh(); poll();
    if (WORKSPACE === "working") {
      if (location.hash === "#pipeline-health") $("pipeline-health").scrollIntoView();
      if (location.hash === "#indexing-workspace") $("indexing-workspace").scrollIntoView();
    }
  } catch (error) { $("job").textContent = `Service unavailable (${error.message})`; if (WORKSPACE) $("workspace-connection").textContent = "Connection unavailable"; }
}
if (WORKSPACE) {
  for (const type of ["input","change"]) document.addEventListener(type,event=>{
    if (event.target.closest(".review-form")) state.reviewDirty=true;
  });
  document.querySelectorAll("aside.sidebar a").forEach(link=>link.addEventListener("click",event=>{
    if (state.reviewDirty && !confirm("This file review has unsaved changes. Leave and discard them?")) event.preventDefault();
    else state.reviewDirty=false;
  }));
  window.addEventListener("beforeunload",event=>{if(state.reviewDirty){event.preventDefault();event.returnValue="";}});
}
boot();
setInterval(() => { if (document.visibilityState === "visible" && !state.catalogOnly) void loadPipelineHealth(); }, 60000);
