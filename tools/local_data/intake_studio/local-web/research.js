"use strict";

(() => {
  const byId = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let sampleBookmarkPending = location.hash === "#river-samples";
  const config = { data: null, request: null, compare: null };
  const ui = {
    select: byId("research-select"), county: byId("research-county"), year: byId("research-year"),
    place: byId("research-place"), description: byId("research-place-description"), status: byId("research-status"),
    download: byId("research-download"), series: byId("research-timelines"), detail: byId("research-month-details"),
    months: byId("research-months"), methods: byId("research-methods"), inventories: byId("research-inventories"),
    summary: byId("research-catalog-summary"), topic: byId("research-topic"), search: byId("research-search"),
    feeds: byId("research-feeds"), results: byId("research-results"), compare: byId("research-compare"),
  };
  const harvest = {
    form: byId("harvest-form"), year: byId("harvest-year"), county: byId("harvest-county"),
    download: byId("harvest-download"), status: byId("harvest-status"), results: byId("harvest-results"),
    plot: byId("harvest-plot"), selection: byId("harvest-county-details"), details: byId("harvest-details"),
    methods: byId("harvest-methods"), table: byId("harvest-table"), data: null, request: null,
  };
  const river = {
    select: byId("river-select"), status: byId("river-status"), result: byId("river-result"),
    download: byId("river-download"), detail: byId("river-detail"), table: byId("river-table"),
    methods: byId("river-methods"), request: null, data: null,
  };
  const samples = {
    detail: byId("river-samples"), select: byId("sample-series"), download: byId("sample-download"),
    status: byId("sample-status"), chart: byId("sample-chart"), table: byId("sample-table"), sources: byId("sample-sources"),
    gauge: null, data: null, request: null, csv: byId("sample-csv"),
    history: byId("sample-history"), historyHeading: byId("sample-history-heading"), historyStatus: byId("sample-history-status"),
    historyBody: byId("sample-history-body"), historyCsv: byId("sample-history-csv"), historyRequest: null, historyData: null,
    preferred: null,
  };
  const numbers = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  const count = value => numbers.format(value);
  const monthName = new Intl.DateTimeFormat("en-US", {month: "short", timeZone: "UTC"});
  const month = key => monthName.format(new Date(key + "-01T00:00:00Z"));
  const monthYearName = new Intl.DateTimeFormat("en-US", {month: "long", year: "numeric", timeZone: "UTC"});
  const monthLong = key => monthYearName.format(new Date(key + "-01T00:00:00Z"));
  const signed = value => (value > 0 ? "+" : "") + count(value);
  const PRISM_NORMAL_LABEL = "1991–2020";

  function node(tag, text, attrs = {}) {
    const el = document.createElement(tag);
    if (text !== null) el.textContent = text;
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  }

  function link(label, href, external = false) {
    return node("a", label, external ? {href, rel: "noreferrer"} : {href});
  }

  function bookmark(values) {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(values)) {
      if (value == null) url.searchParams.delete(key);
      else url.searchParams.set(key, value);
    }
    history.replaceState(history.state, "", url);
  }

  function downloadEvidence(data, name) {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + "\n"], {type: "application/json"}));
    node("a", null, {href: url, download: name}).click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  const session = fetch("/api/session", {cache: "no-store", credentials: "same-origin", redirect: "error"}).then(async response => {
    if (!response.ok) throw new Error("Could not connect to this workspace.");
    return (await response.json()).token;
  });

  // Returning to a county, year or gauge reuses the last answer for a few
  // minutes. Failures and aborted requests are not kept, so a retry rereads.
  const answers = new Map();
  const ANSWER_LIMIT = 24;
  const ANSWER_AGE_MS = 5 * 60 * 1000;

  async function read(path, signal) {
    const kept = answers.get(path);
    if (kept && Date.now() - kept.at < ANSWER_AGE_MS) {
      answers.delete(path);
      answers.set(path, kept);
      return kept.result;
    }
    const token = await session;
    const response = await fetch("/api/workspace/research/" + path, {
      cache: "no-store", credentials: "same-origin", redirect: "error", signal,
      headers: {"X-KFM-Session": token},
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load the local archive.");
    answers.delete(path);
    answers.set(path, {at: Date.now(), result});
    while (answers.size > ANSWER_LIMIT) answers.delete(answers.keys().next().value);
    return result;
  }

  // Spreadsheet-ready exports carry numbers, not display text. Missing values
  // stay empty, and provider text cannot start a spreadsheet formula.
  function csvCell(value) {
    if (value == null) return "";
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text) && !/^-?\d/.test(text)) text = "'" + text;
    return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }

  function downloadCsv(name, header, rows) {
    const text = [header, ...rows].map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob(["\ufeff" + text], {type: "text/csv;charset=utf-8"}));
    node("a", null, {href: url, download: name}).click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  // Charts are images; the readout gives each month's exact value by pointer,
  // touch or arrow keys. Each plot records where its first bar sits.
  function readout(canvas, rows, describe, hint = "Point at a month for exact values.", unit = "month") {
    const figure = node("figure", null, {class: "research-figure"});
    const output = node("output", hint, {class: "research-readout", "aria-live": "polite"});
    const {width, first, stride} = canvas.geometry || {};
    const frame = node("div", null, {class: "research-figure-frame"});
    const marker = node("span", null, {class: "research-marker", "aria-hidden": "true"});
    marker.hidden = true;
    let current = -1;
    const show = index => {
      current = Math.max(0, Math.min(rows.length - 1, index));
      output.textContent = describe(rows[current]);
      canvas.dataset.index = String(current);
      // CSSOM positioning is allowed by the Studio's style-src 'self' policy.
      marker.style.left = (100 * (first + current * stride) / width) + "%";
      marker.hidden = false;
      output.classList.add("active");
    };
    const pointer = event => {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !stride) return;
      const index = Math.round(((event.clientX - box.left) * width / box.width - first) / stride);
      if (index >= 0 && index < rows.length) show(index);
    };
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", canvas.getAttribute("aria-label") + ` Use the left and right arrow keys to read each ${unit}.`);
    canvas.addEventListener("pointermove", pointer);
    canvas.addEventListener("pointerdown", pointer);
    canvas.addEventListener("focus", () => show(current < 0 ? 0 : current));
    canvas.addEventListener("keydown", event => {
      const moves = {ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: rows.length - 1};
      if (!(event.key in moves)) return;
      event.preventDefault();
      show(moves[event.key]);
    });
    frame.append(canvas, marker);
    figure.append(frame, output);
    return figure;
  }

  const describeMonth = {
    drought: row => `${monthLong(row.month)} · ` + (row.drought == null
      ? `no usable drought value (${row.droughtWeeks} of ${row.calendarWeeks} weekly maps)`
      : `${count(row.drought)}% of land in severe drought or worse · ${row.droughtWeeks} of ${row.calendarWeeks} weekly maps`)
      + (row.droughtKansas != null ? ` · Kansas statewide ${count(row.droughtKansas)}%` : ""),
    air: row => `${monthLong(row.month)} · ` + (row.air == null
      ? "no days with a reported AQI"
      : `${row.airElevated} of ${row.airDays} reported days above AQI 100 (${count(row.air)}%)`)
      + (row.airKansas != null ? ` · Kansas ${count(row.airKansas)}% of ${count(row.airKansasDays)} county-days in ${row.airKansasCounties} monitored ${row.airKansasCounties === 1 ? "county" : "counties"}` : ""),
    flood: row => `${monthLong(row.month)} · ` + (row.flood == null
      ? "outside the months covered by the retained statewide archive"
      : `${count(row.flood)} flood or flash flood ${row.flood === 1 ? "report" : "reports"}`)
      + (row.floodKansas != null ? ` · Kansas ${count(row.floodKansas)} in ${row.floodKansasCounties} ${row.floodKansasCounties === 1 ? "county" : "counties"}` : ""),
    precip: row => `${monthLong(row.month)} · ` + (row.precip != null
      ? `${count(row.precipDepthMm)} mm against a ${count(row.precipNormalMm)} mm normal (${signed(row.precip)} mm)`
      : row.precipDepthMm != null ? `${count(row.precipDepthMm)} mm; no comparable normal` : "no usable PRISM value"),
  };

  function receipts(files) {
    const list = node("ul", null, {class: "research-receipts"});
    for (const file of files) {
      const item = node("li", null);
      item.append(link(file.file, file.href));
      const date = file.retrieved ? "Retrieved " + file.retrieved.slice(0, 10)
        : file.processed ? "Processed " + file.processed.slice(0, 10) : "Capture date unavailable";
      const state = {reviewed:"Accepted locally", review:"Held for review", blocked:"Blocked", ready:"Ready for routing"}[file.itemStatus];
      item.append(node("small", [file.month, file.product, file.provider, date, state].filter(Boolean).join(" · ")),
        node("code", file.sha256));
      if (file.clipSha256) item.append(node("small", "Hash shown for the publisher archive. The download also includes the Kansas clip hash."));
      if (typeof file.acceptanceHref === "string" &&
          /^\/api\/workspace\/acceptance\/page\?item=[a-f0-9]{32}&sha256=[a-f0-9]{64}#dataset-evidence$/.test(file.acceptanceHref)) {
        item.append(link("Inspect dataset evidence (admin)", file.acceptanceHref));
      } else {
        item.append(node("small", "A digest-matched Working Data edition is unavailable for this source."));
      }
      list.append(item);
    }
    return list;
  }

  // A comparison county appears as open purple circles on the same scale.
  const PEER = "#6d3a8c";
  function peerMark(ctx, x, y) {
    ctx.save();
    ctx.fillStyle = "#fffdf7";
    ctx.strokeStyle = PEER;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 3.6, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function plot(rows, key, measure, peer = null) {
    const statewide = key !== "flood" && rows.some(row => row[key + "Kansas"] != null);
    const canvas = node("canvas", null, {role: "img", "aria-label": measure.label + " by month."
      + (statewide ? " Dark lines mark the Kansas value." : "") + (peer ? " Purple circles mark the comparison county." : "")
      + " Exact values are in the monthly evidence table."});
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = 360;
    const height = 132;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    const top = 16;
    const baseline = 102;
    const gap = 27;
    const start = 32;
    canvas.geometry = {width, first: start + 9, stride: gap};
    const ceiling = key === "flood" ? Math.max(1, ...rows.map(row => row[key] ?? 0), ...(peer ? [...peer.values()].map(row => row[key] ?? 0) : [])) : 100;
    ctx.font = "10px system-ui";
    ctx.fillStyle = "#4b5c51";
    ctx.fillText(count(ceiling), 0, top + 3);
    ctx.fillText("0", 10, baseline + 3);
    for (const y of [top, (top + baseline) / 2, baseline]) {
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(start - 4, y);
      ctx.lineTo(width - 5, y);
      ctx.stroke();
    }
    rows.forEach((row, index) => {
      const x = start + index * gap;
      const value = row[key];
      if (value == null) {
        ctx.fillStyle = "#68776a";
        ctx.fillText("×", x + 5, baseline - 3);
      } else {
        const bar = Math.max(2, (baseline - top) * value / ceiling);
        ctx.fillStyle = {drought: "#a04e1a", air: "#3c6e50", flood: "#31577c"}[key];
        ctx.fillRect(x, baseline - bar, 18, bar);
      }
      const kansas = key === "flood" ? null : row[key + "Kansas"];
      if (kansas != null) {
        const level = baseline - (baseline - top) * kansas / ceiling;
        ctx.strokeStyle = "#16342c";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 2, level);
        ctx.lineTo(x + 20, level);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      const other = peer?.get(row.month)?.[key];
      if (other != null) peerMark(ctx, x + 9, baseline - (baseline - top) * other / ceiling);
      if ([0, 3, 6, 9, 11].includes(index)) {
        ctx.fillStyle = "#4b5c51";
        ctx.fillText(month(row.month), x, 124);
      }
    });
    return canvas;
  }

  function precipitationPlot(rows, peer = null) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Monthly precipitation departure from the 1991–2020 normal in millimeters. Positive means wetter, negative means drier, and × marks a gap."});
    const width = 360, height = 132, center = 58, span = 43, left = 35;
    canvas.geometry = {width, first: left + 9, stride: 26};
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const context = canvas.getContext("2d");
    if (!context) return canvas;
    context.scale(ratio, ratio);
    context.font = "10px system-ui";
    const peerRows = peer ? [...peer.values()] : [];
    const ceiling = Math.max(10, Math.ceil(Math.max(...[...rows, ...peerRows].map(row => Math.abs(row.precip ?? 0))) / 10) * 10);
    for (const [delta, y] of [[ceiling, center - span], [0, center], [-ceiling, center + span]]) {
      context.strokeStyle = delta === 0 ? "#748278" : "#d7dfd4";
      context.beginPath();
      context.moveTo(left - 3, y);
      context.lineTo(width - 5, y);
      context.stroke();
      context.fillStyle = "#4b5c51";
      context.fillText(delta > 0 ? "+" + delta : String(delta), 0, y + 3);
    }
    for (const [index, row] of rows.entries()) {
      const x = left + index * 26;
      if (row.precip == null) {
        context.fillStyle = "#68776a";
        context.fillText("×", x + 5, center - 4);
      } else {
        const bar = Math.max(1, Math.abs(row.precip) / ceiling * span);
        context.fillStyle = row.precip > 0 ? "#31577c" : row.precip < 0 ? "#a04e1a" : "#4b5c51";
        context.fillRect(x, row.precip > 0 ? center - bar : center, 18, bar);
      }
      const other = peer?.get(row.month)?.precip;
      if (other != null) peerMark(context, x + 9, center - Math.max(-1, Math.min(1, other / ceiling)) * span);
      if ([0, 3, 6, 9, 11].includes(index)) {
        context.fillStyle = "#4b5c51";
        context.fillText(month(row.month), x, 124);
      }
    }
    return canvas;
  }

  function precipitationSummary(rows) {
    const gap = rows.findIndex(row => row.precip == null);
    const through = gap < 0 ? rows : rows.slice(0, gap);
    if (!through.length) return "The local series has a gap at the start of the year.";
    const depth = through.reduce((sum, row) => sum + row.precipDepthMm, 0);
    const normal = through.reduce((sum, row) => sum + row.precipNormalMm, 0);
    const qualifier = through.length === 12 ? "Calendar year" : `Through ${month(through.at(-1).month)}`;
    return `${qualifier} · ${count(depth)} mm compared with ${count(normal)} mm normally.`;
  }

  // Streamflow condition classes, driest first. Color never carries the
  // meaning alone: the readout, legend and table name each class.
  const FLOW_CLASSES = [
    ["Much below normal", "much-below", "#8f3a14", "below 10th"],
    ["Below normal", "below", "#d9a06f", "10th–24th"],
    ["Normal", "normal", "#7fa88a", "25th–75th"],
    ["Above normal", "above", "#79a9c9", "76th–90th"],
    ["Much above normal", "much-above", "#24497a", "above 90th"],
  ];
  const flowColor = label => FLOW_CLASSES.find(([name]) => name === label)?.[2];

  function flowLegend() {
    const list = node("ul", null, {class: "research-flow-legend", "aria-label": "Flow condition classes by percentile among 1991–2020"});
    list.append(node("li", "Condition, percentile among 1991–2020:"));
    for (const [name, key, , band] of FLOW_CLASSES) {
      const item = node("li", null);
      item.append(node("span", null, {class: "research-flow-swatch " + key, "aria-hidden": "true"}), `${name} (${band})`);
      list.append(item);
    }
    return list;
  }

  function riverPlot(rows) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Monthly river flow in cubic feet per second. Bars show observed medians. Markers show the historical median for the same month. The strip below classes each month against the same month in 1991–2020."});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 176, left = 55, right = width - 9, top = 20, bottom = 132, strip = 138;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "12px system-ui";
    const values = rows.flatMap(row => [row.medianCfs, row.referenceCfs]).filter(value => value != null);
    const peak = Math.max(1, ...values);
    const step = 10 ** Math.floor(Math.log10(peak));
    const max = Math.ceil(peak / step) * step;
    const min = Math.min(0, ...values);
    const y = flow => bottom - (flow - min) * (bottom - top) / (max - min);
    for (const value of new Set([max, (max + min) / 2, 0, min])) {
      ctx.strokeStyle = value === 0 ? "#6a7e72" : "#d3dbd0";
      ctx.beginPath();
      ctx.moveTo(left - 5, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#425750";
      ctx.fillText(count(value), 0, y(value) + 4);
    }
    const stride = (right - left) / rows.length;
    const barWidth = stride * .56;
    canvas.geometry = {width, first: left + stride * .46, stride};
    for (const [i, row] of rows.entries()) {
      const x = left + i * stride + stride * .18;
      if (row.medianCfs != null) {
        ctx.fillStyle = row.provisionalDays ? "#779bae" : "#31577c";
        ctx.fillRect(x, Math.min(y(0), y(row.medianCfs)), barWidth, Math.max(2, Math.abs(y(row.medianCfs) - y(0))));
      } else {
        ctx.fillStyle = "#576962";
        ctx.fillText("×", x + 2, y(0) - 5);
      }
      if (row.referenceCfs != null) {
        ctx.strokeStyle = "#9b4f26";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 1, y(row.referenceCfs));
        ctx.lineTo(x + barWidth + 1, y(row.referenceCfs));
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (i === 0) {
        ctx.save();
        ctx.font = "10px system-ui";
        ctx.fillStyle = "#425750";
        ctx.fillText("Condition", 0, strip + 8);
        ctx.restore();
      }
      if (row.flowClass) {
        ctx.fillStyle = flowColor(row.flowClass);
        ctx.fillRect(x, strip, barWidth, 9);
      } else {
        ctx.strokeStyle = "#b9c3b5";
        ctx.strokeRect(x + .5, strip + .5, barWidth - 1, 8);
      }
      if ([0, 3, 6, 9, 11].includes(i)) {
        ctx.fillStyle = "#425750";
        ctx.fillText(month(row.month), x - 3, 166);
      }
    }
    return canvas;
  }

  const FLOW_SERIES = {
    mean: {value: "meanCfs", condition: "flowClass", label:
      "Annual mean river flow in cubic feet per second for each retained year. The dashed line is the 1991–2020 median annual mean, and the strip below classes each complete year against 1991–2020."},
    low: {value: "lowFlowCfs", condition: "lowFlowClass", label:
      "Lowest 7-day mean river flow in cubic feet per second for each complete year. The dashed line is the 1991–2020 median 7-day low, and the strip below classes each year's low against 1991–2020."},
  };

  function flowHistoryPlot(years, selected, reference, series = FLOW_SERIES.mean) {
    const {value: key, condition} = series;
    const canvas = node("canvas", null, {role: "img", "aria-label": series.label});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 176, left = 52, right = width - 6, top = 14, base = 120, strip = 128;
    const stride = (right - left) / years.length, bar = Math.max(3, stride * .7);
    canvas.geometry = {width, first: left + stride * .15 + bar / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const peak = Math.max(1, reference ?? 0, ...years.map(entry => entry[key] ?? 0));
    const step = 10 ** Math.floor(Math.log10(peak));
    const ceiling = Math.ceil(peak / step) * step;
    const y = value => base - (base - top) * value / ceiling;
    for (const value of [0, ceiling / 2, ceiling]) {
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(count(value), 2, y(value) + 3);
    }
    ctx.fillText("Condition", 2, strip + 8);
    for (const [i, entry] of years.entries()) {
      const x = left + i * stride + stride * .15;
      if (entry[key] == null) {
        ctx.fillStyle = "#68776a";
        ctx.fillText("×", x, base - 3);
      } else {
        const h = Math.max(2, base - y(entry[key]));
        ctx.fillStyle = entry.year === selected ? "#16342c" : entry.provisionalDays ? "#779bae" : "#31577c";
        ctx.fillRect(x, base - h, bar, h);
      }
      if (entry[condition]) {
        ctx.fillStyle = flowColor(entry[condition]);
        ctx.fillRect(x, strip, bar, 9);
      } else {
        ctx.strokeStyle = "#b9c3b5";
        ctx.strokeRect(x + .5, strip + .5, bar - 1, 8);
      }
      if (entry.year === selected || (entry.year % 5 === 0 && Math.abs(entry.year - selected) > 3)) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.year === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.year), x - 6, 166);
        ctx.font = "10px system-ui";
      }
    }
    if (reference != null) {
      ctx.save();
      ctx.strokeStyle = "#9b4f26";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(left - 4, y(reference));
      ctx.lineTo(right, y(reference));
      ctx.stroke();
      ctx.restore();
    }
    return canvas;
  }

  function flowHistory(data) {
    const box = node("section", null, {class: "research-flow-history", "aria-label": "Flow across years"});
    const note = node("p", "Reading every retained year at this gauge…", {class: "research-note", role: "status"});
    box.append(node("h4", "Flow across years"), note);
    const query = new URLSearchParams({fips: data.county.fips, year: data.year, series: data.gauge.series});
    read("river-history?" + query).then(history => {
      if (!box.isConnected || river.data?.gauge.series !== data.gauge.series || river.data.year !== data.year) return;
      const years = history.years;
      const complete = years.filter(entry => entry.meanCfs != null);
      if (!complete.length) {
        note.textContent = "No calendar year has a complete daily record at this gauge.";
        return;
      }
      const reference = history.reference.medianAnnualMeanCfs;
      note.textContent = `${complete.length} complete years · ` + (reference != null
        ? `1991–2020 median annual mean ${count(reference)} ft³/s from ${history.reference.years} complete years`
        : "no complete 1991–2020 reference years");
      const describe = entry => `${entry.year} · ` + (entry.meanCfs == null
        ? `incomplete (${entry.days} of ${entry.calendarDays} days)`
        : [`mean ${count(entry.meanCfs)} ft³/s`,
           entry.percentOfReference != null ? `${count(entry.percentOfReference)}% of the 1991–2020 median annual mean` : null,
           entry.flowClass ? `${entry.flowClass}, percentile ${count(entry.percentile)} among ${history.reference.years} reference years`
             : "unclassed (10 reference years needed)",
           entry.provisionalDays ? `${entry.provisionalDays} provisional days` : null].filter(Boolean).join(" · "))
        + (entry.year === data.year ? "" : " · select to open");
      const figure = readout(flowHistoryPlot(years, data.year, reference), years, describe,
        "Point at a year for its values; select it to open that year.", "year");
      const open = entry => {
        if (entry.year === data.year || ![...ui.year.options].some(option => option.value === String(entry.year))) return;
        ui.year.value = String(entry.year);
        syncYearSteps();
        void openProfile();
      };
      selectableYears(figure, years, open);
      const tally = condition => FLOW_CLASSES.map(([name]) => [name, years.filter(entry => entry[condition] === name).length])
        .filter(([, n]) => n).map(([name, n]) => `${n} ${name.toLowerCase()}`).join(", ");
      const counts = tally("flowClass");
      box.append(figure,
        node("p", "Bars: annual mean flow · Lighter blue includes provisional days · Darker: selected year · Dashed orange: 1991–2020 median annual mean · "
          + "Strip: condition among 1991–2020 years; outlined boxes are not classed", {class: "research-note"}));
      if (counts) box.append(node("p", `Years by condition: ${counts}.`));

      const lowReference = history.reference.medianLowFlowCfs;
      box.append(node("h4", "Lowest 7-day flow"));
      const describeLow = entry => `${entry.year} · ` + (entry.lowFlowCfs == null
        ? `incomplete (${entry.days} of ${entry.calendarDays} days)`
        : [`lowest 7-day mean ${count(entry.lowFlowCfs)} ft³/s, ending ${entry.lowFlowEnds}`,
           entry.lowFlowPercentOfReference != null ? `${count(entry.lowFlowPercentOfReference)}% of the 1991–2020 median 7-day low` : null,
           entry.lowFlowClass ? `${entry.lowFlowClass}, percentile ${count(entry.lowFlowPercentile)}` : "unclassed (10 reference years needed)",
           entry.zeroDays ? `${entry.zeroDays} zero-flow ${entry.zeroDays === 1 ? "day" : "days"}` : "no zero-flow days"].filter(Boolean).join(" · "))
        + (entry.year === data.year ? "" : " · select to open");
      const low = readout(flowHistoryPlot(years, data.year, lowReference, FLOW_SERIES.low), years, describeLow,
        "Point at a year for its low flow; select it to open that year.", "year");
      selectableYears(low, years, open);
      const dry = complete.filter(entry => entry.zeroDays);
      const lowCounts = tally("lowFlowClass");
      box.append(low, node("p", "Bars: lowest mean of 7 consecutive days in the calendar year · Dashed orange: 1991–2020 median 7-day low"
        + (lowReference != null ? ` (${count(lowReference)} ft³/s)` : "") + " · Strip: condition of the low among 1991–2020 years", {class: "research-note"}));
      box.append(node("p", (dry.length
        ? `${dry.length} of ${complete.length} complete years had zero-flow days, most in ${dry.reduce((a, b) => b.zeroDays > a.zeroDays ? b : a).year} `
          + `(${Math.max(...dry.map(entry => entry.zeroDays))} days).`
        : `No zero-flow days in ${complete.length} complete years.`)
        + (history.reference.years ? ` ${history.reference.zeroFlowYears} of ${history.reference.years} reference years had any.` : "")
        + (lowCounts ? ` Low flows by condition: ${lowCounts}.` : "")));

      const csv = node("button", "Download annual flow (CSV)", {class: "button secondary research-csv", type: "button"});
      csv.addEventListener("click", () => downloadCsv(`kfm-river-${data.gauge.site}-annual.csv`,
        ["usgs_site", "series", "year", "days", "calendar_days", "provisional_days", "mean_cfs", "percent_of_1991_2020_median",
         "percentile", "condition", "lowest_7_day_cfs", "lowest_7_day_ends", "zero_flow_days", "low_percent_of_1991_2020_median",
         "low_percentile", "low_condition"],
        years.map(entry => [data.gauge.site, data.gauge.series, entry.year, entry.days, entry.calendarDays, entry.provisionalDays,
          entry.meanCfs, entry.percentOfReference, entry.percentile, entry.flowClass, entry.lowFlowCfs, entry.lowFlowEnds,
          entry.zeroDays, entry.lowFlowPercentOfReference, entry.lowFlowPercentile, entry.lowFlowClass])));
      const details = node("details", null);
      details.append(node("summary", "Method and gauge files"), node("p", history.method), node("p", history.lowFlowMethod),
        node("p", "Daily flow receipts", {class: "research-note"}), receipts(history.sources.values),
        node("p", "Reference receipts", {class: "research-note"}), receipts(history.sources.reference));
      box.append(csv, details);
    }).catch(error => {
      if (box.isConnected) note.textContent = error.message;
    });
    return box;
  }

  // Flow as a percent of its reference, county precipitation as a percent of normal, and drought as a strip.
  function climateYearsPlot(years, selected) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Annual mean river flow as a percent of the 1991–2020 median annual mean (bars) and county precipitation as a percent of the 1991–2020 normal (green dots) for each year. The strip below is shaded by the county's annual share of land in severe drought or worse."});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 176, left = 40, right = width - 6, top = 12, base = 120, strip = 128;
    const stride = (right - left) / years.length, bar = Math.max(3, stride * .7);
    canvas.geometry = {width, first: left + stride * .15 + bar / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const peak = Math.max(150, ...years.map(entry => Math.max(entry.flowPercent ?? 0, entry.precipPercent ?? 0)));
    const ceiling = Math.ceil(peak / 50) * 50;
    const y = value => base - (base - top) * Math.min(value, ceiling) / ceiling;
    for (const value of [0, 100, ceiling]) {
      ctx.strokeStyle = value === 100 ? "#748278" : "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(value + "%", 2, y(value) + 3);
    }
    ctx.fillText("D2+", 2, strip + 8);
    for (const [i, entry] of years.entries()) {
      const x = left + i * stride + stride * .15;
      if (entry.flowPercent == null) {
        ctx.fillStyle = "#68776a";
        ctx.fillText("×", x, base - 3);
      } else {
        const h = Math.max(2, base - y(entry.flowPercent));
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#6f93b2";
        ctx.fillRect(x, base - h, bar, h);
      }
      if (entry.precipPercent != null) {
        ctx.fillStyle = "#246049";
        ctx.strokeStyle = "#fffdf7";
        ctx.beginPath();
        ctx.arc(x + bar / 2, y(entry.precipPercent), 3.6, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
      }
      if (entry.drought != null) {
        ctx.fillStyle = droughtShade(entry.drought);
        ctx.fillRect(x, strip, bar, 9);
      } else {
        ctx.strokeStyle = "#b9c3b5";
        ctx.strokeRect(x + .5, strip + .5, bar - 1, 8);
      }
      if (entry.year === selected || (entry.year % 5 === 0 && Math.abs(entry.year - selected) > 3)) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.year === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.year), x - 6, 166);
        ctx.font = "10px system-ui";
      }
    }
    return canvas;
  }

  function association(stat, note, subject) {
    if (!stat) return `${subject}: not estimated. ${note}`;
    const p = stat.p < .0001 ? "p < 0.0001" : `p = ${stat.p}`;
    const size = Math.abs(stat.rho);
    const strength = size >= .7 ? "strong" : size >= .4 ? "moderate" : "weak";
    return `${subject}: Spearman ρ = ${stat.rho} across ${stat.years} paired years (${stat.first}–${stat.last}), ${p}. `
      + (stat.p < .05 ? `A ${strength} ${stat.rho > 0 ? "positive" : "negative"} rank association, unlikely by chance alone at the 5% level.`
        : "No association is detected at the 5% level.");
  }

  function riverClimate(data) {
    const box = node("section", null, {class: "research-flow-history research-river-climate", "aria-label": "Rain, drought and flow"});
    const note = node("p", "Pairing the gauge's years with county precipitation and drought…", {class: "research-note", role: "status"});
    box.append(node("h4", "Rain, drought and flow"), note);
    const query = new URLSearchParams({fips: data.county.fips, year: data.year, series: data.gauge.series});
    read("river-climate?" + query).then(climate => {
      if (!box.isConnected || river.data?.gauge.series !== data.gauge.series || river.data.year !== data.year) return;
      const years = climate.years;
      if (!years.some(entry => entry.flowPercent != null && (entry.precipPercent != null || entry.drought != null))) {
        note.textContent = "No complete gauge year has a complete county precipitation or drought year to pair with.";
        return;
      }
      note.textContent = `${data.county.name} County precipitation and drought beside flow at gauge ${data.gauge.site}`;
      const describe = entry => `${entry.year} · ` + [
        entry.flowPercent != null ? `flow ${count(entry.flowPercent)}% of the 1991–2020 median annual mean${entry.flowClass ? ` (${entry.flowClass.toLowerCase()})` : ""}`
          : entry.meanCfs != null ? `mean flow ${count(entry.meanCfs)} ft³/s` : "flow year incomplete",
        entry.precipPercent != null ? `precipitation ${count(entry.precipPercent)}% of normal` : "no complete precipitation year",
        entry.drought != null ? `D2+ ${count(entry.drought)}% of county land` : "no complete drought year",
        entry.lowFlowCfs != null ? `7-day low ${count(entry.lowFlowCfs)} ft³/s${entry.lowFlowClass ? ` (${entry.lowFlowClass.toLowerCase()})` : ""}` : null,
      ].filter(Boolean).join(" · ") + (entry.year === data.year ? "" : " · select to open");
      const figure = readout(climateYearsPlot(years, data.year), years, describe, "Point at a year for its values; select it to open that year.", "year");
      selectableYears(figure, years, entry => {
        if (entry.year === data.year || ![...ui.year.options].some(option => option.value === String(entry.year))) return;
        ui.year.value = String(entry.year);
        syncYearSteps();
        void openProfile();
      });
      const details = node("details", null);
      details.append(node("summary", "Method, precipitation and drought files"), node("p", climate.method),
        node("p", "PRISM grids", {class: "research-note"}), receipts(climate.sources.precipitation),
        node("p", "Drought Monitor files", {class: "research-note"}), receipts(climate.sources.drought));
      box.append(figure,
        node("p", "Bars: annual mean flow, percent of the 1991–2020 median · Green dots: county precipitation, percent of normal · "
          + "Strip: county D2+ share, darker is drier; outlined boxes have no complete drought year", {class: "research-note"}),
        node("p", association(climate.rainFlow, climate.rainFlowNote, "Precipitation and annual mean flow")),
        node("p", association(climate.droughtLowFlow, climate.droughtLowFlowNote, "Drought and the 7-day low flow")),
        details);
    }).catch(error => {
      if (box.isConnected) note.textContent = error.message;
    });
    return box;
  }

  // Annual peaks by water year; gaps in the record stay visible as ×.
  function peaksPlot(entries, selected) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Annual peak discharge in cubic feet per second for each water year in the retained record. The selected water year is darker, lighter bars carry a USGS qualification code, and × marks a water year without a retained peak."});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 150, left = 58, right = width - 6, top = 12, base = 118;
    const stride = (right - left) / entries.length, bar = Math.max(1.5, stride * .7);
    canvas.geometry = {width, first: left + stride * .15 + bar / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const peak = Math.max(1, ...entries.map(entry => entry.valueCfs ?? 0));
    const step = 10 ** Math.floor(Math.log10(peak));
    const ceiling = Math.ceil(peak / step) * step;
    const y = value => base - (base - top) * value / ceiling;
    for (const value of [0, ceiling / 2, ceiling]) {
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(count(value), 2, y(value) + 3);
    }
    // Space labels so they never collide, whatever the length of the record.
    const every = [5, 10, 20, 25, 50].find(years => years * stride >= 30) ?? 100;
    for (const [i, entry] of entries.entries()) {
      const x = left + i * stride + stride * .15;
      if (entry.valueCfs == null) {
        if (stride >= 5) {
          ctx.fillStyle = "#68776a";
          ctx.fillText("×", x - 1, base - 3);
        }
      } else {
        const h = Math.max(1.5, base - y(entry.valueCfs));
        ctx.fillStyle = entry.waterYear === selected ? "#16342c" : entry.qualifier ? "#9db4c8" : "#31577c";
        ctx.fillRect(x, base - h, bar, h);
      }
      if (entry.waterYear === selected || (entry.waterYear % every === 0 && Math.abs(entry.waterYear - selected) * stride >= 30)) {
        ctx.fillStyle = entry.waterYear === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.waterYear === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.waterYear), Math.max(left - 12, Math.min(x - 10, width - 26)), 138);
        ctx.font = "10px system-ui";
      }
    }
    return canvas;
  }

  function riverPeaks(data) {
    const box = node("section", null, {class: "research-flow-history research-river-peaks", "aria-label": "Peak flows"});
    const note = node("p", "Reading the gauge's annual peaks…", {class: "research-note", role: "status"});
    box.append(node("h4", "Peak flows"), note);
    const query = new URLSearchParams({fips: data.county.fips, year: data.year, series: data.gauge.series});
    read("river-peaks?" + query).then(record => {
      if (!box.isConnected || river.data?.gauge.series !== data.gauge.series || river.data.year !== data.year) return;
      const peaks = record.peaks;
      if (!peaks.length) {
        note.textContent = "No annual peak discharge for this gauge is retained in the local archive.";
        return;
      }
      const byYear = new Map(peaks.map(entry => [entry.waterYear, entry]));
      const entries = [];
      for (let year = record.first; year <= record.last; year += 1) entries.push(byYear.get(year) || {waterYear: year, valueCfs: null});
      const gaps = entries.length - peaks.length;
      note.textContent = `${peaks.length} water years with a peak, ${record.first}–${record.last}`
        + (gaps ? ` · ${gaps} without a retained peak` : "");
      const offered = year => [...ui.year.options].some(option => option.value === String(year));
      const describe = entry => `Water year ${entry.waterYear} · ` + (entry.valueCfs == null ? "no peak in the retained record"
        : [`peak ${count(entry.valueCfs)} ft³/s${entry.date ? ` on ${entry.date}` : ""}`,
           `rank ${entry.rank} of ${peaks.length}`,
           `about a 1-in-${count(entry.returnIntervalYears)}-year peak in this record (${count(entry.exceedancePercent)}% a year)`,
           entry.qualifier ? `USGS code ${entry.qualifier}: ${entry.qualifierMeaning}` : null].filter(Boolean).join(" · "))
        + (entry.waterYear !== data.year && offered(entry.waterYear) ? " · select to open" : "");
      const figure = readout(peaksPlot(entries, data.year), entries, describe,
        "Point at a water year for its peak; select an offered year to open it.", "water year");
      selectableYears(figure, entries, entry => {
        if (entry.waterYear === data.year || !offered(entry.waterYear)) return;
        ui.year.value = String(entry.waterYear);
        syncYearSteps();
        void openProfile();
      });
      box.append(figure, node("p", "Bars: annual peak discharge by water year (October–September) · Darker: selected water year · "
        + "Lighter: carries a USGS qualification code · ×: no retained peak", {class: "research-note"}));
      const current = byYear.get(data.year);
      box.append(node("p", current
        ? `Water year ${data.year} (October ${data.year - 1} to September ${data.year}) peaked at ${count(current.valueCfs)} ft³/s`
          + `${current.date ? ` on ${current.date}` : ""}, rank ${current.rank} of ${peaks.length}: about a 1-in-${count(current.returnIntervalYears)}-year peak in this record.`
        : `No peak is retained for water year ${data.year}.`));
      const largest = [...peaks].sort((a, b) => a.rank - b.rank || a.waterYear - b.waterYear).slice(0, 5);
      box.append(node("p", "Largest peaks: " + largest.map(entry => `${entry.waterYear} (${count(entry.valueCfs)} ft³/s`
        + `${entry.date ? `, ${entry.date}` : ""})`).join("; ") + "."));
      const coded = [record.regulatedYears ? `${record.regulatedYears} ${record.regulatedYears === 1 ? "peak is" : "peaks are"} coded as affected by regulation or diversion` : null,
        record.historicYears ? `${record.historicYears} ${record.historicYears === 1 ? "is a historic peak" : "are historic peaks"} outside systematic records` : null].filter(Boolean);
      if (coded.length) box.append(node("p", coded.join("; ") + ". Ranks and return intervals mix these with unaffected years."));
      if (record.conflictingWaterYears.length) {
        box.append(node("p", `Left out for conflicting values: water ${record.conflictingWaterYears.length === 1 ? "year" : "years"} `
          + record.conflictingWaterYears.join(", ") + ".", {class: "research-note"}));
      }
      const csv = node("button", "Download annual peaks (CSV)", {class: "button secondary research-csv", type: "button"});
      csv.addEventListener("click", () => downloadCsv(`kfm-river-${data.gauge.site}-peaks.csv`,
        ["usgs_site", "water_year", "peak_cfs", "peak_date", "usgs_qualifier", "qualifier_meaning", "rank", "record_years",
         "return_interval_years", "annual_exceedance_percent"],
        peaks.map(entry => [data.gauge.site, entry.waterYear, entry.valueCfs, entry.date, entry.qualifier, entry.qualifierMeaning, entry.rank, peaks.length,
          entry.returnIntervalYears, entry.exceedancePercent])));
      const details = node("details", null);
      details.append(node("summary", "Method and peak files"), node("p", record.method),
        link("USGS Water Data API annual peaks", record.codes, true), receipts(record.sources));
      box.append(csv, details);
    }).catch(error => {
      if (box.isConnected) note.textContent = error.message;
    });
    return box;
  }

  function showRiver(data, county) {
    const gauge = data.gauge;
    const completed = data.months.filter(row => row.medianCfs != null);
    const location = [
      gauge.drainageSqMi ? `${count(Number(gauge.drainageSqMi))} mi² upstream drainage area` : null,
      gauge.subbasinCode ? `Hydrologic unit ${gauge.subbasinCode}` : null,
    ].filter(Boolean);
    river.status.textContent = `${county.county.name} County · ${data.year} · ${completed.length} of 12 months with complete daily flow`;
    const classed = FLOW_CLASSES.map(([name]) => [name, data.months.filter(row => row.flowClass === name).length]).filter(([, n]) => n);
    if (classed.length) river.status.textContent += " · " + classed.map(([name, n]) => `${n} ${name.toLowerCase()}`).join(", ");
    river.result.replaceChildren(node("h3", gauge.name));
    if (location.length) river.result.append(node("p", location.join(" · ")));
    if (gauge.subLocation) river.result.append(node("p", gauge.subLocation, {class: "research-note"}));
    river.result.append(node("p", data.methods.place));
    if (completed.length || data.months.some(row => row.referenceCfs != null)) {
      river.result.append(readout(riverPlot(data.months), data.months, row => `${monthLong(row.month)} · ` + [
          row.medianCfs == null ? `incomplete month (${row.days} of ${row.calendarDays} days)` : `median ${count(row.medianCfs)} ft³/s`,
          row.referenceCfs == null ? "no 1991–2020 reference" : `1991–2020 reference ${count(row.referenceCfs)} ft³/s`,
          row.flowClass ? `${row.flowClass}, percentile ${count(row.percentile)} among ${row.referenceYears.length} reference years`
            : row.medianCfs != null ? `unclassed (${row.referenceYears.length} reference years; 10 needed)` : null,
          row.provisionalDays ? `${row.provisionalDays} provisional days` : null,
        ].filter(Boolean).join(" · ")),
        node("p", "Flow (ft³/s) · Blue bars for complete months · Lighter blue includes provisional days · Orange marks the 1991–2020 reference · "
          + "The strip shows each month's condition among the same month in 1991–2020; outlined boxes are not classed", {class: "research-note"}),
        flowLegend());
    }
    river.result.append(link(`USGS gauge ${gauge.site} ↗`, gauge.url, true), flowHistory(data), riverPeaks(data), riverClimate(data));
    river.result.hidden = false;

    const context = config.data?.county.fips === county.county.fips && config.data.year === county.year ? config.data : null;
    const precipitation = new Map((context?.months || []).map(row => [row.month, row]));
    const table = node("table", null);
    table.append(node("caption", "Gauge flow and county precipitation aligned by month. — indicates unavailable data."));
    const head = node("thead", null), header = node("tr", null), body = node("tbody", null);
    for (const label of ["Month", "Median flow (ft³/s)", "Highest daily mean (ft³/s)", "Reference median (ft³/s)", "Reference years",
                         "Percentile among reference years", "Flow condition",
                         "Usable days", "Provisional days", "Qualified days", "County precipitation departure (mm)"]) header.append(node("th", label, {scope:"col"}));
    head.append(header);
    table.append(head);
    const shown = value => value == null ? "—" : count(value);
    for (const row of data.months) {
      const line = node("tr", null);
      line.append(node("th", month(row.month), {scope:"row"}));
      for (const value of [shown(row.medianCfs), shown(row.highestDailyMeanCfs), shown(row.referenceCfs), row.referenceYears.length,
                           shown(row.percentile), row.flowClass || "—",
                           `${row.days}/${row.calendarDays}`, row.provisionalDays, row.qualifiedDays, shown(precipitation.get(row.month)?.precip)]) {
        line.append(node("td", value));
      }
      body.append(line);
    }
    table.append(body);
    river.table.replaceChildren(table);
    river.methods.replaceChildren(...Object.values(data.methods).map(text => node("p", text)));
    for (const [key, label] of [["values", "Daily flow receipts"], ["reference", "Historical reference receipts"], ["metadata", "Gauge and series receipts"]]) {
      const details = node("details", null);
      details.append(node("summary", label), receipts(data.sources[key]));
      river.methods.append(details);
    }
    river.detail.hidden = false;
    const rain = context?.measures.precip;
    river.data = {...data, countyPrecipitation: rain ? {
      checkedAt: context.checkedAt, measure: rain,
      months: context.months.map(row => ({month:row.month, depthMm:row.precipDepthMm, normalMm:row.precipNormalMm, departureMm:row.precip})),
    } : null};
    river.download.disabled = false;
  }

  function resetSamples(message) {
    samples.request?.abort();
    samples.historyRequest?.abort();
    samples.historyRequest = samples.historyData = null;
    samples.history.hidden = true;
    samples.historyCsv.disabled = true;
    samples.request = samples.gauge = samples.data = null;
    samples.select.disabled = samples.download.disabled = samples.csv.disabled = true;
    samples.chart.hidden = samples.table.hidden = true;
    samples.select.replaceChildren();
    samples.sources.replaceChildren();
    samples.status.textContent = message;
  }

  function selectSampleGauge(county, series) {
    const current = samples.gauge;
    if (current?.county.fips === county.county.fips && current.year === county.year && current.gauge.series === series) return;
    resetSamples("Open to load samples for this gauge.");
    samples.gauge = {county: county.county, year: county.year, gauge: {series}};
    if (location.hash === "#river-samples") samples.detail.open = true;
    if (samples.detail.open) void openSamples();
  }

  function sampleScatter(group, pairs) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      `${group.label} matched to mean daily flow. Exact pairs are listed in the table.`});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 640;
    const height = 206, left = 61, right = width - 17, top = 26, bottom = 154;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "11px system-ui";
    const xmin = Math.min(0, ...pairs.map(row => row.flow.valueCfs));
    const xmax = Math.max(1, ...pairs.map(row => row.flow.valueCfs));
    const ymax = Math.max(.01, ...pairs.map(row => row.value));
    const xy = (flow, value) => [left + (flow - xmin) / (xmax - xmin) * (right - left), bottom - value / ymax * (bottom - top)];
    for (let i = 0; i <= 4; i += 2) {
      const value = i / 4 * ymax;
      const flow = xmin + i / 4 * (xmax - xmin);
      const [x, y] = xy(flow, value);
      ctx.strokeStyle = "#d3dbd0";
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.fillStyle = "#3d5549";
      ctx.fillText(count(value), 4, y + 4);
      const stamp = count(flow);
      ctx.fillText(stamp, Math.min(width - ctx.measureText(stamp).width, x - 8), bottom + 18);
    }
    ctx.fillStyle = "#3d5549";
    ctx.fillText(`${group.label} (${group.unit})`, left, 13);
    ctx.fillText("Mean daily flow (ft³/s)", left, 199);
    for (const row of pairs) {
      const [x, y] = xy(row.flow.valueCfs, row.value);
      const provisional = row.status === "Provisional" || row.flow.approval === "Provisional";
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, 2 * Math.PI);
      if (provisional) {
        ctx.strokeStyle = "#a04e1a";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#246049";
        ctx.fill();
      }
    }
    return canvas;
  }

  // A measurement group is the same parameter, unit, fraction and method.
  const groupKey = group => JSON.stringify([group.parameterCode, group.characteristic, group.unit, group.speciation,
    group.fraction, group.methodContext, group.method, group.measurementType]);
  const precise = value => Number(value.toPrecision(2)).toLocaleString("en-US", {maximumSignificantDigits: 2});

  function sampleHistoryPlot(entries, selected, group, trend) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      `Annual median ${group.label} at this gauge. Vertical lines span each year's lowest and highest unqualified result; the dashed line is the Sen slope trend when one is estimated.`});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 168, left = 50, right = width - 8, top = 24, base = 130;
    const stride = (right - left) / entries.length;
    canvas.geometry = {width, first: left + stride / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const peak = Math.max(...entries.map(entry => entry.max ?? 0), Number.MIN_VALUE);
    const step = 10 ** Math.floor(Math.log10(peak));
    const ceiling = Math.ceil(peak / step) * step;
    const y = value => base - (base - top) * value / ceiling;
    for (const value of [0, ceiling / 2, ceiling]) {
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(precise(value), 2, y(value) + 3);
    }
    ctx.fillText(group.unit || "unit not reported", 2, 12);
    const x = index => left + (index + .5) * stride;
    for (const [i, entry] of entries.entries()) {
      if (entry.min != null) {
        ctx.strokeStyle = entry.year === selected ? "#16342c" : "#9aa79d";
        ctx.lineWidth = entry.year === selected ? 2 : 1.4;
        ctx.beginPath();
        ctx.moveTo(x(i), y(entry.min));
        ctx.lineTo(x(i), y(entry.max));
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (entry.median != null) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#246049";
        ctx.beginPath();
        ctx.arc(x(i), y(entry.median), entry.year === selected ? 5 : 3.5, 0, 2 * Math.PI);
        ctx.fill();
      }
      if (entry.year === selected || (entry.year % 5 === 0 && Math.abs(entry.year - selected) > 3)) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.year === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.year), x(i) - 11, 150);
        ctx.font = "10px system-ui";
      }
    }
    if (trend) {
      const index = year => entries.findIndex(entry => entry.year === year);
      const at = year => trend.intercept + trend.senSlopePerYear * year;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, base - top);
      ctx.clip();
      ctx.strokeStyle = "#a04e1a";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(x(index(trend.first)), y(at(trend.first)));
      ctx.lineTo(x(index(trend.last)), y(at(trend.last)));
      ctx.stroke();
      ctx.restore();
    }
    return canvas;
  }

  function trendSentence(trend, unit, subject = "Annual medians") {
    const slope = trend.senSlopePerYear;
    const change = slope === 0 ? "did not change" : `${slope > 0 ? "rose" : "fell"} by ${precise(Math.abs(slope))} ${unit} per year`;
    const verdict = trend.p < .05 ? "a monotonic trend this strong is unlikely by chance alone at the 5% level."
      : "no monotonic trend is detected at the 5% level.";
    return `${subject} ${change} (Sen slope) across ${trend.years} years, ${trend.first}–${trend.last}. `
      + `Mann–Kendall ${trend.p < .0001 ? "p < 0.0001" : "p = " + trend.p}: ${verdict}`;
  }

  function showSampleHistory(history, data, selected) {
    samples.historyData = {...history, gauge: data.gauge, sources: data.sources};
    const span = history.years.length ? [history.years[0].year, history.years.at(-1).year] : null;
    samples.historyHeading.textContent = `${history.label} across years`;
    if (!span) {
      samples.historyStatus.textContent = "No routine samples for this measurement in the retained years.";
      samples.historyBody.replaceChildren();
      return;
    }
    const byYear = new Map(history.years.map(entry => [entry.year, entry]));
    const entries = [];
    for (let year = span[0]; year <= span[1]; year++) {
      entries.push(byYear.get(year) || {year, results: 0, values: 0, censored: 0, median: null, min: null, max: null});
    }
    const medians = history.years.filter(entry => entry.median != null).length;
    samples.historyStatus.textContent = `${history.results} results from ${span[0]} to ${span[1]} · ${medians} years with an annual median`
      + (history.censored ? ` · ${history.censored} below a detection limit` : "");
    const unit = history.unit || "";
    const describe = entry => `${entry.year} · ` + (!entry.results ? "no routine samples"
      : [entry.median != null ? `median ${count(entry.median)} ${unit} from ${entry.values} unqualified results`
          : `${entry.values} unqualified ${entry.values === 1 ? "result" : "results"}; ${4} needed for a median`,
        entry.min != null && entry.values > 1 ? `range ${count(entry.min)}–${count(entry.max)}` : null,
        entry.censored ? `${entry.censored} below a detection limit` : null,
        entry.results - entry.values - entry.censored ? `${entry.results - entry.values - entry.censored} otherwise qualified` : null,
      ].filter(Boolean).join(" · ")) + (entry.year === selected ? "" : " · select to open");
    const figure = readout(sampleHistoryPlot(entries, selected, history, history.trend), entries, describe,
      "Point at a year for its values; select it to open that year.", "year");
    selectableYears(figure, entries, entry => {
      if (entry.year === selected || ![...ui.year.options].some(option => option.value === String(entry.year))) return;
      ui.year.value = String(entry.year);
      syncYearSteps();
      void openProfile();
    });
    const parts = [figure, node("p", "Dots: annual median · Lines: lowest to highest unqualified result · Darker: selected year · "
      + "Dashed orange: Sen slope trend", {class: "research-note"}),
      node("p", history.trend ? trendSentence(history.trend, unit) : "Trend not estimated. " + history.trendNote)];
    const details = node("details", null);
    details.append(node("summary", "Method and sample files"), node("p", data.method),
      link("USGS discrete sample documentation ↗", data.documentation, true), receipts(data.sources));
    parts.push(details);
    samples.historyBody.replaceChildren(...parts);
    samples.historyCsv.disabled = false;
  }

  async function openSampleHistory(group) {
    if (!samples.gauge) return;
    const {county, year, gauge} = samples.gauge;
    samples.historyRequest?.abort();
    const controller = new AbortController();
    samples.historyRequest = controller;
    samples.history.hidden = false;
    samples.historyCsv.disabled = true;
    samples.historyHeading.textContent = `${group.label} across years`;
    samples.historyStatus.textContent = "Reading every retained year at this gauge…";
    samples.historyBody.replaceChildren();
    try {
      const query = new URLSearchParams({fips: county.fips, year, series: gauge.series});
      const data = await read("river-sample-history?" + query, controller.signal);
      if (samples.historyRequest !== controller) return;
      const history = data.groups.find(item => groupKey(item) === groupKey(group));
      if (history) showSampleHistory(history, data, year);
      else samples.historyStatus.textContent = "No routine samples for this measurement in the retained years.";
    } catch (error) {
      if (samples.historyRequest === controller && error.name !== "AbortError") samples.historyStatus.textContent = error.message;
    } finally {
      if (samples.historyRequest === controller) samples.historyRequest = null;
    }
  }

  function showSampleGroup(group) {
    samples.preferred = groupKey(group);
    const plotted = group.rows.filter(row => row.value != null && row.flow);
    const dates = new Set(plotted.map(row => row.date));
    const censored = group.rows.filter(row => row.detection).length;
    const unmatched = group.rows.filter(row => !row.flow).length;
    samples.status.textContent = `${group.rows.length} results · ${plotted.length} plottable pairs across ${dates.size} dates · ${censored} with detection qualifiers · ${unmatched} without a flow match`;
    samples.chart.replaceChildren(node("h3", `${group.label} and streamflow`));
    if (plotted.length) {
      samples.chart.append(sampleScatter(group, plotted),
        node("p", "Open circles include provisional data. The table retains detection limits and other qualified results.", {class: "research-note"}));
    } else {
      samples.chart.append(node("p", "There are no unqualified numeric results with a same-day flow value in this group."));
    }
    samples.chart.hidden = false;
    const table = node("table", null), head = node("thead", null), header = node("tr", null), body = node("tbody", null);
    table.append(node("caption", "Each row is a reported sample result. Results collected on the same date share that day's flow."));
    for (const label of ["Sample date and time", "Result", "Result status and limits", "Daily flow (ft³/s)", "Flow status"]) {
      header.append(node("th", label, {scope:"col"}));
    }
    head.append(header);
    table.append(head);
    for (const row of group.rows) {
      const tr = node("tr", null);
      const limits = row.detectionLimits.map(limit => [limit.type, limit.value, limit.unit].filter(Boolean).join(" "));
      tr.append(node("th", [row.date, row.time, row.timeZone].filter(Boolean).join(" "), {scope:"row"}),
        node("td", [row.reportedValue, row.reportedValue != null ? group.unit : null].filter(Boolean).join(" ") || "—"),
        node("td", [row.status, row.qualifier, row.detection, ...limits].filter(Boolean).join(" · ") || "—"),
        node("td", row.flow ? count(row.flow.valueCfs) : "—"),
        node("td", row.flow ? [row.flow.approval, row.flow.qualifier].filter(Boolean).join(" · ") : "Unavailable"));
      body.append(tr);
    }
    table.append(body);
    samples.table.replaceChildren(table);
    samples.table.hidden = false;
    void openSampleHistory(group);
  }

  async function openSamples() {
    if (!samples.gauge || samples.data || samples.request) return;
    const {county, year, gauge} = samples.gauge;
    const controller = new AbortController();
    samples.request = controller;
    samples.status.textContent = "Looking up samples at this gauge…";
    try {
      const query = new URLSearchParams({fips: county.fips, year, series: gauge.series});
      const data = await read("river-samples?" + query, controller.signal);
      if (samples.request !== controller) return;
      samples.data = data;
      if (!data.groups.length) {
        samples.status.textContent = "No routine USGS samples for these measurements at this gauge and year in the local archive.";
        return;
      }
      samples.select.replaceChildren(...data.groups.map((group, index) => {
        const labels = [group.label, group.unit, group.parameterCode, group.fraction,
                        [group.methodContext, group.method].filter(Boolean).join(" "), group.measurementType];
        return node("option", labels.filter(Boolean).join(" · "), {value: String(index)});
      }));
      samples.select.disabled = samples.download.disabled = samples.csv.disabled = false;
      const kept = data.groups.findIndex(group => groupKey(group) === samples.preferred);
      if (kept >= 0) samples.select.value = String(kept);
      samples.select.onchange = () => showSampleGroup(data.groups[Number(samples.select.value)]);
      samples.select.onchange();
      samples.sources.replaceChildren(node("p", data.method), link("USGS discrete sample documentation ↗", data.documentation, true));
      for (const [key, label] of [["samples", "Sample source receipts"], ["dailyFlow", "Gauge source receipts"]]) {
        const details = node("details", null);
        details.append(node("summary", label), receipts(data.sources[key]));
        samples.sources.append(details);
      }
    } catch (error) {
      if (samples.request === controller) samples.status.textContent = error.message;
    } finally {
      if (samples.request === controller) samples.request = null;
    }
  }

  function clearRiver(message, clearSelection = false) {
    river.request?.abort();
    river.request = null;
    river.download.disabled = true;
    river.data = null;
    river.result.hidden = river.detail.hidden = true;
    if (clearSelection) {
      river.select.disabled = true;
      river.select.replaceChildren();
      resetSamples("Choose a river gauge to look for samples.");
    }
    river.status.textContent = message;
  }

  async function openRiver(county) {
    const series = river.select.value;
    clearRiver("Reading the selected river gauge…");
    selectSampleGauge(county, series);
    const controller = new AbortController();
    river.request = controller;
    const query = new URLSearchParams({fips: county.county.fips, year: county.year, series});
    try {
      const result = await read("river?" + query, controller.signal);
      if (river.request === controller) showRiver(result, county);
    } catch (error) {
      if (river.request === controller) river.status.textContent = error.message;
    }
  }

  function setGauges(county) {
    const options = county.riverGauges || [];
    if (!options.length) {
      clearRiver("No USGS stream gauge with a primary daily mean discharge record for this county and year.", true);
      bookmark({gauge: null});
      return;
    }
    const existing = new URLSearchParams(location.search).get("gauge");
    river.select.replaceChildren(...options.map(gauge => {
      const label = [gauge.name, gauge.site, gauge.subLocation,
        options.filter(item => item.site === gauge.site).length > 1 ? gauge.series.slice(0, 8) : null].filter(Boolean).join(" · ");
      return node("option", label, {value: gauge.series});
    }));
    const selected = options.some(gauge => gauge.series === existing) ? existing : options[0].series;
    river.select.disabled = false;
    river.select.value = selected;
    bookmark({gauge: selected});
    river.select.onchange = () => {
      bookmark({gauge: river.select.value});
      void openRiver(county);
    };
    void openRiver(county);
  }

  function historyPlot(years, selected, peer = null) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Annual mean share of county land in severe drought or worse for each retained year. The selected year is highlighted, lighter bars are incomplete years, and dark lines mark Kansas statewide."});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 150, left = 34, right = width - 6, top = 14, base = 118;
    const stride = (right - left) / years.length, bar = Math.max(3, stride * .7);
    canvas.geometry = {width, first: left + stride * .15 + bar / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    for (const value of [0, 50, 100]) {
      const y = base - (base - top) * value / 100;
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(String(value), 4, y + 3);
    }
    for (const [i, entry] of years.entries()) {
      const x = left + i * stride + stride * .15;
      if (entry.drought == null) {
        ctx.fillStyle = "#68776a";
        ctx.fillText("×", x, base - 3);
      } else {
        const h = Math.max(2, (base - top) * entry.drought / 100);
        ctx.fillStyle = entry.year === selected ? "#16342c" : entry.complete ? "#a04e1a" : "#d29b74";
        ctx.fillRect(x, base - h, bar, h);
      }
      if (entry.kansas != null) {
        const y = base - (base - top) * entry.kansas / 100;
        ctx.strokeStyle = "#16342c";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x - 1, y);
        ctx.lineTo(x + bar + 1, y);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      const other = peer?.get(entry.year)?.drought;
      if (other != null) peerMark(ctx, x + bar / 2, base - (base - top) * other / 100);
      if (entry.year === selected || (entry.year % 5 === 0 && Math.abs(entry.year - selected) > 3)) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.year === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.year), x - 6, 138);
      }
    }
    return canvas;
  }

  // A year chart opens the year being read on click, tap or Enter.
  function selectableYears(figure, years, open) {
    const canvas = figure.querySelector("canvas");
    const indexAt = event => {
      const box = canvas.getBoundingClientRect(), {width, first, stride} = canvas.geometry;
      return Math.round(((event.clientX - box.left) * width / box.width - first) / stride);
    };
    const choose = index => {
      if (years[index]) open(years[index]);
    };
    canvas.addEventListener("click", event => choose(indexAt(event)));
    canvas.addEventListener("keydown", event => {
      if (event.key === "Enter" && canvas.dataset.index) choose(Number(canvas.dataset.index));
    });
    canvas.classList.add("research-selectable");
    canvas.setAttribute("aria-label", canvas.getAttribute("aria-label") + " Press Enter to open the year being read.");
  }

  function historyCard(data) {
    const history = data.droughtHistory;
    const years = history.years;
    const card = node("article", null, {class: "research-card research-history"});
    const usable = years.filter(entry => entry.drought != null && entry.complete);
    const ranked = [...usable].sort((a, b) => b.drought - a.drought);
    const position = ranked.findIndex(entry => entry.year === data.year);
    const current = years.find(entry => entry.year === data.year);
    card.append(node("h3", "Drought across years"),
      node("p", `Annual mean D2+ land area · ${usable.length} complete years · through ${history.through}`, {class: "research-note"}));
    const other = config.compare;
    const peer = other?.droughtHistory ? new Map(other.droughtHistory.years.map(entry => [entry.year, entry])) : null;
    const peerYear = match => match?.drought == null ? "no value" : count(match.drought) + "%" + (match.complete ? "" : " (incomplete)");
    const describe = entry => `${entry.year} · ` + (entry.drought == null ? "no usable maps"
      : `${count(entry.drought)}% of county land in D2+ · ${entry.weeks} of ${entry.expectedWeeks} weekly maps${entry.complete ? "" : " (incomplete)"}`)
      + (entry.kansas != null ? ` · Kansas ${count(entry.kansas)}%` : "")
      + (peer ? ` · ${other.county.name} ${peerYear(peer.get(entry.year))}` : "")
      + (entry.year === data.year ? "" : " · select to open");
    const figure = readout(historyPlot(years, data.year, peer), years, describe, "Point at a year for its value; select it to open that year.", "year");
    selectableYears(figure, years, entry => {
      if (entry.year === data.year || ![...ui.year.options].some(option => option.value === String(entry.year))) return;
      ui.year.value = String(entry.year);
      syncYearSteps();
      void openProfile();
    });
    card.append(figure);
    if (current?.drought != null && current.complete && position >= 0) {
      card.append(node("p", `${data.year} ranks ${position + 1} of ${usable.length} complete years for drought in ${data.county.name} County (1 is the most drought).`));
    } else if (current?.drought != null) {
      card.append(node("p", `${data.year} is incomplete (${current.weeks} of ${current.expectedWeeks} weekly maps) and is not ranked.`));
    }
    card.append(node("p", "Darker bar: selected year · Lighter bars: incomplete years · Dark lines: Kansas statewide"
      + (peer ? ` · Purple circles: ${other.county.name} County` : ""), {class: "research-note"}));
    const details = node("details", null);
    details.append(node("summary", "Method and drought map files"), node("p", history.method), receipts(history.sources));
    card.append(details);
    return card;
  }

  function precipitationHistoryPlot(years, selected) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Annual county precipitation as a percent of the 1991–2020 normal for each retained year. Bars above the line are wetter than normal and below are drier; lighter bars are incomplete years and the selected year is darker."});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 156, left = 40, right = width - 6, top = 12, middle = 66, span = 52;
    const stride = (right - left) / years.length, bar = Math.max(3, stride * .7);
    canvas.geometry = {width, first: left + stride * .15 + bar / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const reach = Math.max(20, Math.ceil(Math.max(...years.map(entry => Math.abs((entry.percentOfNormal ?? 100) - 100))) / 10) * 10);
    for (const offset of [reach, 0, -reach]) {
      const y = middle - span * offset / reach;
      ctx.strokeStyle = offset === 0 ? "#748278" : "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(`${100 + offset}%`, 2, y + 3);
    }
    for (const [i, entry] of years.entries()) {
      const x = left + i * stride + stride * .15;
      if (entry.percentOfNormal == null) {
        ctx.fillStyle = "#68776a";
        ctx.fillText("×", x, middle - 3);
      } else {
        const offset = entry.percentOfNormal - 100;
        const h = Math.max(1.5, span * Math.min(Math.abs(offset), reach) / reach);
        ctx.fillStyle = entry.year === selected ? "#16342c"
          : offset >= 0 ? (entry.complete ? "#31577c" : "#9db4c8") : (entry.complete ? "#a04e1a" : "#d6a985");
        ctx.fillRect(x, offset >= 0 ? middle - h : middle, bar, h);
      }
      if (entry.year === selected || (entry.year % 5 === 0 && Math.abs(entry.year - selected) > 3)) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.year === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.year), x - 6, 146);
        ctx.font = "10px system-ui";
      }
    }
    return canvas;
  }

  function precipitationHistoryCard(data) {
    const card = node("article", null, {class: "research-card research-history"});
    const note = node("p", "Reading every retained year of PRISM grids…", {class: "research-note", role: "status"});
    card.append(node("h3", "Precipitation across years"), note);
    read("precipitation-history?" + new URLSearchParams({fips: data.county.fips})).then(history => {
      if (!card.isConnected || config.data !== data) return;
      const years = history.years;
      if (!years.some(entry => entry.percentOfNormal != null)) {
        note.textContent = "No year has a comparable PRISM monthly grid and normal for this county.";
        return;
      }
      note.textContent = `Annual total as a percent of the ${PRISM_NORMAL_LABEL} normal · ${history.completeYears} complete years`;
      const wettest = years.find(entry => entry.rank === 1);
      const driest = years.find(entry => entry.rank === history.completeYears);
      const describe = entry => `${entry.year} · ` + (entry.percentOfNormal == null ? "no comparable months"
        : `${count(entry.totalMm)} mm, ${count(entry.percentOfNormal)}% of the ${count(entry.normalMm)} mm normal (${signed(entry.departureMm)} mm)`
          + (entry.complete ? ` · rank ${entry.rank} of ${history.completeYears} (1 is wettest)` : ` · ${entry.months} of 12 months, not ranked`))
        + (entry.year === data.year ? "" : " · select to open");
      const figure = readout(precipitationHistoryPlot(years, data.year), years, describe,
        "Point at a year for its value; select it to open that year.", "year");
      selectableYears(figure, years, entry => {
        if (entry.year === data.year || ![...ui.year.options].some(option => option.value === String(entry.year))) return;
        ui.year.value = String(entry.year);
        syncYearSteps();
        void openProfile();
      });
      card.append(figure);
      const current = years.find(entry => entry.year === data.year);
      if (current?.complete) {
        card.append(node("p", `${data.year} ranks ${current.rank} of ${history.completeYears} complete years for precipitation in ${data.county.name} County (1 is the wettest).`));
      } else if (current?.percentOfNormal != null) {
        card.append(node("p", `${data.year} has ${current.months} of 12 comparable months and is not ranked.`));
      }
      if (wettest && driest && wettest !== driest) {
        card.append(node("p", `Wettest complete year: ${wettest.year} (${count(wettest.percentOfNormal)}% of normal). `
          + `Driest: ${driest.year} (${count(driest.percentOfNormal)}%).`));
      }
      card.append(node("p", "Blue: wetter than normal · Orange: drier · Lighter: incomplete years · Darker: selected year", {class: "research-note"}));
      const details = node("details", null);
      details.append(node("summary", "Method and PRISM grids"), node("p", history.method),
        link("PRISM 1991–2020 climate normals", history.normalUrl, true), receipts(history.sources));
      card.append(details);
    }).catch(error => {
      if (card.isConnected) note.textContent = error.message;
    });
    return card;
  }

  // Annual bars for one county measure; incomplete years are lighter and the selected year is darker.
  function eventYearsPlot(years, selected, options) {
    const {key, label, color, light, suffix, kansas = null, trend = null} = options;
    const canvas = node("canvas", null, {role: "img", "aria-label": label + " for each retained year. The selected year is darker"
      + " and lighter bars are incomplete years." + (kansas ? " Dark lines mark Kansas." : "") + (trend ? " The dashed line is the Sen slope trend." : "")});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 132, left = 34, right = width - 6, top = 10, base = 100;
    const stride = (right - left) / years.length, bar = Math.max(3, stride * .7);
    canvas.geometry = {width, first: left + stride * .15 + bar / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const peak = Math.max(...years.map(entry => Math.max(entry[key] ?? 0, kansas ? entry[kansas] ?? 0 : 0)));
    const step = suffix ? 5 : 2;
    const ceiling = Math.max(step, Math.ceil(peak / step) * step);
    const y = value => base - (base - top) * value / ceiling;
    for (const value of [0, ceiling / 2, ceiling]) {
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(count(value) + suffix, 2, y(value) + 3);
    }
    const x = index => left + index * stride + stride * .15;
    for (const [i, entry] of years.entries()) {
      if (entry[key] == null) {
        ctx.fillStyle = "#68776a";
        ctx.fillText("×", x(i), base - 3);
      } else {
        const h = Math.max(1.5, base - y(entry[key]));
        ctx.fillStyle = entry.year === selected ? "#16342c" : entry[options.complete] ? color : light;
        ctx.fillRect(x(i), base - h, bar, h);
      }
      if (kansas && entry[kansas] != null) {
        ctx.strokeStyle = "#16342c";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x(i) - 1, y(entry[kansas]));
        ctx.lineTo(x(i) + bar + 1, y(entry[kansas]));
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (entry.year === selected || (entry.year % 5 === 0 && Math.abs(entry.year - selected) > 3)) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.year === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.year), x(i) - 6, 120);
        ctx.font = "10px system-ui";
      }
    }
    if (trend) {
      const centre = year => x(years.findIndex(entry => entry.year === year)) + bar / 2;
      const at = year => trend.intercept + trend.senSlopePerYear * year;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, base - top);
      ctx.clip();
      ctx.strokeStyle = "#a04e1a";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(centre(trend.first), y(at(trend.first)));
      ctx.lineTo(centre(trend.last), y(at(trend.last)));
      ctx.stroke();
      ctx.restore();
    }
    return canvas;
  }

  function eventsHistoryCard(data) {
    const card = node("article", null, {class: "research-card research-history research-events-history"});
    const note = node("p", "Reading every retained year of air and storm reports…", {class: "research-note", role: "status"});
    card.append(node("h3", "Air and floods across years"), note);
    read("events-history?" + new URLSearchParams({fips: data.county.fips})).then(history => {
      if (!card.isConnected || config.data !== data) return;
      const {years, air, flood} = history;
      const name = data.county.name;
      const hint = "Point at a year for its value; select it to open that year.";
      const open = entry => {
        if (entry.year === data.year || ![...ui.year.options].some(option => option.value === String(entry.year))) return;
        ui.year.value = String(entry.year);
        syncYearSteps();
        void openProfile();
      };
      const opener = entry => entry.year === data.year ? "" : " · select to open";
      const plural = (value, one, many) => `${count(value)} ${value === 1 ? one : many}`;
      note.textContent = `${air.completeYears} complete monitoring years · ${flood.completeYears} complete Storm Events years`;

      card.append(node("h4", "Days above AQI 100"));
      if (years.some(entry => entry.air != null)) {
        const describe = entry => `${entry.year} · ` + (entry.air == null ? "no days with a reported AQI"
          : `${entry.airElevated} of ${entry.airDays} reported days above AQI 100 (${count(entry.air)}%)`
            + (entry.airComplete ? "" : ` · incomplete, ${entry.airDays} of ${entry.calendarDays} days`))
          + (entry.airKansas != null ? ` · Kansas ${count(entry.airKansas)}% of ${count(entry.airKansasDays)} county-days in ${plural(entry.airKansasCounties, "county", "counties")}` : "")
          + opener(entry);
        const figure = readout(eventYearsPlot(years, data.year, {key: "air", complete: "airComplete", kansas: "airKansas",
          label: "Share of reported days above AQI 100", color: "#3c6e50", light: "#a9c3b0", suffix: "%", trend: air.trend}),
          years, describe, hint, "year");
        selectableYears(figure, years, open);
        card.append(figure, node("p", air.trend ? trendSentence(air.trend, "percentage points", "The share of reported days above AQI 100")
          : `No trend: ${air.trendNote}`),
          node("p", "Green: complete years (75% of days reported) · Lighter: incomplete · Dark lines: all monitored Kansas counties"
            + (air.trend ? " · Dashed: Sen slope" : ""), {class: "research-note"}));
      } else {
        card.append(node("p", `No days with a reported AQI for ${name} County in the local archive. Many Kansas counties have no monitor.`, {class: "research-empty"}));
      }

      card.append(node("h4", "Flood and flash flood reports"));
      if (years.some(entry => entry.flood != null)) {
        const describe = entry => `${entry.year} · ` + (entry.flood == null ? "no Kansas Storm Events records retained for this year"
          : plural(entry.flood, "flood or flash flood report", "flood or flash flood reports")
            + ` · Kansas ${count(entry.floodKansas)}` + (entry.floodComplete ? "" : ` · ${entry.floodMonths} months of records, incomplete`))
          + opener(entry);
        const figure = readout(eventYearsPlot(years, data.year, {key: "flood", complete: "floodComplete",
          label: "Flood and flash flood reports", color: "#31577c", light: "#9db4c8", suffix: ""}), years, describe, hint, "year");
        selectableYears(figure, years, open);
        card.append(figure);
        if (flood.completeYears) {
          card.append(node("p", `${plural(flood.countyReports, "report", "reports")} in ${flood.completeYears} complete years, `
            + `${count(flood.meanPerYear)} a year` + (flood.kansasReports ? `; ${count(flood.sharePercent)}% of ${count(flood.kansasReports)} Kansas reports.` : ".")));
        }
        card.append(node("p", "Blue: complete years · Lighter: incomplete · Reports, not flood frequency", {class: "research-note"}));
      } else {
        card.append(node("p", "No Kansas Storm Events details files are retained in the local archive.", {class: "research-empty"}));
      }

      for (const [part, title] of [[air, "Air method and AirData files"], [flood, "Flood method and Storm Events files"]]) {
        const details = node("details", null);
        details.append(node("summary", title), node("p", part.method), link(part.provider, part.url, true), receipts(part.sources));
        card.append(details);
      }
    }).catch(error => {
      if (card.isConnected) note.textContent = error.message;
    });
    return card;
  }

  // Depth to water by winter, drawn downward so a falling water table reads as a falling line.
  function groundwaterPlot(entries, selected, trend) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Winter depth to water below land surface at this well, in feet, for each winter in its record. Deeper water is lower on the chart; the dashed line is the Sen slope trend when one is estimated and × marks a winter without an unqualified reading."});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 156, left = 46, right = width - 8, top = 14, base = 120;
    const stride = (right - left) / entries.length;
    canvas.geometry = {width, first: left + stride / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const values = entries.map(entry => entry.depthFt).filter(value => value != null);
    const low = Math.min(...values), high = Math.max(...values);
    const pad = Math.max(1, (high - low) * .1);
    const shallow = Math.max(0, Math.floor((low - pad) / 5) * 5), deep = Math.ceil((high + pad) / 5) * 5;
    const y = value => top + (base - top) * (value - shallow) / (deep - shallow);
    for (const value of [shallow, (shallow + deep) / 2, deep]) {
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(`${count(value)} ft`, 2, y(value) + 3);
    }
    const x = index => left + (index + .5) * stride;
    const every = [5, 10, 20, 25, 50].find(years => years * stride >= 30) ?? 100;
    ctx.strokeStyle = "#7d9bb5";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let drawing = false;
    for (const [i, entry] of entries.entries()) {
      if (entry.depthFt == null) {
        drawing = false;
        continue;
      }
      if (drawing) ctx.lineTo(x(i), y(entry.depthFt));
      else ctx.moveTo(x(i), y(entry.depthFt));
      drawing = true;
    }
    ctx.stroke();
    ctx.lineWidth = 1;
    for (const [i, entry] of entries.entries()) {
      if (entry.depthFt == null) {
        if (stride >= 5) {
          ctx.fillStyle = "#68776a";
          ctx.fillText("×", x(i) - 3, base - 3);
        }
      } else {
        ctx.fillStyle = entry.winter === selected ? "#16342c" : "#31577c";
        ctx.beginPath();
        ctx.arc(x(i), y(entry.depthFt), entry.winter === selected ? 4.5 : 3, 0, 2 * Math.PI);
        ctx.fill();
      }
      if (entry.winter === selected || (entry.winter % every === 0 && Math.abs(entry.winter - selected) * stride >= 30)) {
        ctx.fillStyle = entry.winter === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.winter === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.winter), Math.max(left - 12, Math.min(x(i) - 11, width - 26)), 142);
        ctx.font = "10px system-ui";
      }
    }
    if (trend) {
      const index = year => entries.findIndex(entry => entry.winter === year);
      const at = year => trend.intercept + trend.senSlopePerYear * year;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, right - left, base - top);
      ctx.clip();
      ctx.strokeStyle = "#a04e1a";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(x(index(trend.first)), y(at(trend.first)));
      ctx.lineTo(x(index(trend.last)), y(at(trend.last)));
      ctx.stroke();
      ctx.restore();
    }
    return canvas;
  }

  function wellTrend(well) {
    if (!well.trend) return `No trend: needs 8 winters with an unqualified reading; this well has ${well.valuedWinters}.`;
    const t = well.trend;
    const slope = t.senSlopePerYear;
    const change = slope === 0 ? "did not change" : `${slope > 0 ? "deepened" : "rose toward the surface"} by ${precise(Math.abs(slope))} ft per year`;
    const verdict = t.p < .05 ? `${slope > 0 ? "a falling water table" : "a rising water table"} this consistent is unlikely by chance alone at the 5% level.`
      : "no monotonic trend is detected at the 5% level.";
    return `Depth to water ${change} (Sen slope) across ${t.years} winters, ${t.first}–${t.last}. `
      + `Mann–Kendall ${t.p < .0001 ? "p < 0.0001" : "p = " + t.p}: ${verdict}`;
  }

  function groundwaterCard(data) {
    const card = node("article", null, {class: "research-card research-history research-groundwater"});
    const note = node("p", "Reading winter water levels at the county's USGS wells…", {class: "research-note", role: "status"});
    card.append(node("h3", "Groundwater levels"), note);
    read("groundwater?" + new URLSearchParams({fips: data.county.fips})).then(record => {
      if (!card.isConnected || config.data !== data) return;
      const {wells, summary} = record;
      if (!wells.length) {
        note.textContent = `No winter depth-to-water readings at USGS wells in ${data.county.name} County are retained in the local archive.`;
        return;
      }
      note.textContent = `${summary.wells} ${summary.wells === 1 ? "well" : "wells"} with winter readings · ${summary.withTrend} with at least 8 winters`;
      if (summary.withTrend) {
        const median = summary.medianSlopeFtPerYear;
        card.append(node("p", `Of ${summary.withTrend} wells with a trend, ${summary.falling} show the water table falling and `
          + `${summary.rising} rising at the 5% level; ${summary.noTrend} show no detectable trend. Median change: `
          + (median === 0 ? "none." : `${precise(Math.abs(median))} ft per year ${median > 0 ? "deeper" : "shallower"}.`)));
      }
      const label = node("label", "Well", {for: "research-well"});
      const select = node("select", null, {id: "research-well"});
      for (const [index, well] of wells.entries()) {
        select.append(node("option", `${well.name} · ${well.valuedWinters} winters${well.aquifer ? ` · ${well.aquifer}` : ""}`, {value: String(index)}));
      }
      const view = node("div", null, {class: "research-well-view"});
      const show = well => {
        const valued = well.winters.filter(entry => entry.depthFt != null);
        view.replaceChildren();
        if (!valued.length) {
          view.append(node("p", "Every winter reading at this well carries a qualifier, so no winter value is shown.", {class: "research-empty"}));
          return;
        }
        const byWinter = new Map(well.winters.map(entry => [entry.winter, entry]));
        const entries = [];
        for (let year = valued[0].winter; year <= valued.at(-1).winter; year += 1) entries.push(byWinter.get(year) || {winter: year, depthFt: null, readings: 0, qualified: 0});
        const offered = year => [...ui.year.options].some(option => option.value === String(year));
        const describe = entry => `Winter ${entry.winter} (December ${entry.winter - 1} to March ${entry.winter}) · `
          + (entry.depthFt == null ? "no unqualified reading" : `${count(entry.depthFt)} ft below land surface, median of ${entry.readings} ${entry.readings === 1 ? "reading" : "readings"}`)
          + (entry.qualified ? ` · ${entry.qualified} qualified ${entry.qualified === 1 ? "reading" : "readings"} left out` : "")
          + (entry.winter !== data.year && offered(entry.winter) ? " · select to open" : "");
        const figure = readout(groundwaterPlot(entries, data.year, well.trend), entries, describe,
          "Point at a winter for its depth; select an offered year to open it.", "winter");
        selectableYears(figure, entries, entry => {
          if (entry.winter === data.year || !offered(entry.winter)) return;
          ui.year.value = String(entry.winter);
          syncYearSteps();
          void openProfile();
        });
        const facts = [well.aquifer, well.wellDepthFt != null ? `well depth ${count(well.wellDepthFt)} ft` : null,
          `first winter ${well.first.winter} at ${count(well.first.depthFt)} ft`, `latest ${well.latest.winter} at ${count(well.latest.depthFt)} ft`].filter(Boolean);
        view.append(figure, node("p", "Lower is deeper water · Darker: selected year · Dashed orange: Sen slope · ×: no unqualified winter reading", {class: "research-note"}),
          node("p", facts.join(" · ")), node("p", wellTrend(well)), link(`USGS well ${well.site} ↗`, well.url, true));
      };
      select.addEventListener("change", () => show(wells[Number(select.value)]));
      card.append(label, select, view);
      show(wells[0]);
      const csv = node("button", "Download winter levels (CSV)", {class: "button secondary research-csv", type: "button"});
      csv.addEventListener("click", () => downloadCsv(`kfm-groundwater-${data.county.fips}-winters.csv`,
        ["county_fips", "usgs_site", "well_name", "aquifer", "well_depth_ft", "winter", "depth_to_water_ft", "readings", "qualified_readings_left_out",
         "well_sen_slope_ft_per_year", "well_mann_kendall_p"],
        wells.flatMap(well => well.winters.map(entry => [data.county.fips, well.site, well.name, well.aquifer, well.wellDepthFt, entry.winter,
          entry.depthFt, entry.readings, entry.qualified, well.trend?.senSlopePerYear, well.trend?.p]))));
      const details = node("details", null);
      details.append(node("summary", "Method and well files"), node("p", record.method),
        node("p", "Readings", {class: "research-note"}), receipts(record.sources.readings),
        node("p", "Site records", {class: "research-note"}), receipts(record.sources.sites));
      card.append(csv, details);
    }).catch(error => {
      if (card.isConnected) note.textContent = error.message;
    });
    return card;
  }

  // Where this county sits among all Kansas counties for one inventory.
  function standing(item) {
    const state = item.statewide;
    const box = node("div", null, {class: "research-standing"});
    const bar = node("div", null, {class: "research-standing-bar", "aria-hidden": "true"});
    const fill = node("span", null, {class: "research-standing-fill"});
    const median = node("span", null, {class: "research-standing-median"});
    const scale = state.max || 1;
    fill.style.width = (100 * item.count / scale) + "%";
    median.style.left = (100 * state.median / scale) + "%";
    bar.append(fill, median);
    const tie = state.tiedWith ? ` (tied with ${state.tiedWith} ${state.tiedWith === 1 ? "county" : "counties"})` : "";
    const text = item.count
      ? `Rank ${state.rank} of ${state.of} Kansas counties${tie} · Kansas median ${count(state.median)} · most ${count(state.max)}`
      : `None recorded here · ${state.countiesWithRecords} of ${state.of} Kansas counties have records · most ${count(state.max)}`;
    box.append(bar, node("p", text, {class: "research-note"}));
    return box;
  }

  // How the comparison county's value reads for each monthly measure.
  const peerValue = {
    drought: row => row.drought == null ? "no value" : count(row.drought) + "%",
    precip: row => row.precip == null ? "no comparable value" : signed(row.precip) + " mm",
    air: row => row.air == null ? "no reported days" : `${count(row.air)}% of ${row.airDays} days`,
    flood: row => row.flood == null ? "outside the archive months" : count(row.flood),
  };

  function showProfile(data, other = null) {
    const rows = data.months;
    other = other && other.year === data.year && other.county.fips !== data.county.fips ? other : null;
    config.compare = other;
    const peer = other ? new Map(other.months.map(row => [row.month, row])) : null;
    ui.place.textContent = `${data.county.name} County · ${data.year}`;
    ui.description.textContent = "The sources share county and calendar month. Each chart uses its own unit. × marks months without a usable value.";
    ui.series.replaceChildren();
    ui.series.classList.toggle("with-precipitation", Boolean(data.measures.precip));
    ui.months.replaceChildren();
    ui.methods.replaceChildren();
    ui.inventories.replaceChildren();

    const compared = key => peer && (key !== "precip" || other.measures.precip)
      ? row => describeMonth[key](row) + ` · ${other.county.name} ${peerValue[key](peer.get(row.month) || {})}`
      : describeMonth[key];
    for (const key of ["drought", "precip", "air", "flood"]) {
      const measure = data.measures[key];
      if (!measure) continue;
      const card = node("article", null, {class: "research-card"});
      const shown = rows.filter(row => row[key] != null);
      card.append(node("h3", measure.label), node("p", `${measure.unit} · ${shown.length} of 12 months`, {class: "research-note"}));
      if (shown.length && key === "precip") {
        card.append(readout(precipitationPlot(rows, other?.measures.precip ? peer : null), rows, compared("precip")),
          node("p", "Above zero is wetter · Below zero is drier", {class: "research-note"}),
          node("p", precipitationSummary(rows)));
      } else if (shown.length) {
        const max = Math.max(...shown.map(row => row[key]));
        const peak = shown.find(row => row[key] === max);
        const maximum = count(max) + (key === "flood" ? " reports" : "%");
        const peakText = max === 0 ? "Zero in all recorded months" : `Highest ${maximum} in ${month(peak.month)}${shown.filter(row => row[key] === max).length > 1 ? " (first of a tie)" : ""}`;
        card.append(readout(plot(rows, key, measure, peer), rows, compared(key)), node("p", peakText));
        if (key === "drought" && measure.kansas) card.append(node("p", "Dark lines mark Kansas statewide", {class: "research-note"}));
        if (key === "air" && rows.some(row => row.airKansas != null)) card.append(node("p", "Dark lines mark all monitored Kansas counties", {class: "research-note"}));
        if (key === "flood" && measure.kansas) {
          const county = shown.reduce((sum, row) => sum + row.flood, 0);
          const kansas = rows.reduce((sum, row) => sum + (row.flood != null ? row.floodKansas ?? 0 : 0), 0);
          if (kansas) card.append(node("p", `${count(county)} of ${count(kansas)} Kansas reports in these months (${count(100 * county / kansas)}%)`, {class: "research-note"}));
        }
      } else {
        card.append(node("p", "No usable observations in the local archive for this county and year.", {class: "research-empty"}));
      }
      if (peer && shown.length && (key !== "precip" || other.measures.precip)) {
        card.append(node("p", `Purple circles: ${other.county.name} County`, {class: "research-note"}));
      }
      card.append(link(measure.provider, measure.url, true));
      ui.series.append(card);
      const article = node("article", null);
      article.append(node("h3", measure.label), node("p", measure.method));
      const rejected = data.excludedDates[key] || [];
      if (rejected.length) article.append(node("p", `Excluded ${rejected.length} dates with conflicting or invalid values. See the evidence download for those dates.`));
      if (measure.normalUrl) {
        const details = node("details", null);
        details.append(node("summary", "PRISM precipitation and normal grids"), receipts(measure.sources));
        article.append(link("PRISM 1991–2020 climate normals", measure.normalUrl, true), details);
      } else if (measure.sources.length) article.append(receipts(measure.sources));
      if (measure.kansas) {
        const details = node("details", null);
        details.append(node("summary", measure.kansas.provider), node("p", measure.kansas.method), receipts(measure.kansas.sources));
        article.append(details);
      }
      ui.methods.append(article);
    }

    if (data.droughtHistory?.years.some(entry => entry.drought != null)) ui.series.append(historyCard(data));
    if (data.measures.precip) ui.series.append(precipitationHistoryCard(data));
    ui.series.append(eventsHistoryCard(data), groundwaterCard(data));

    const table = node("table", null);
    table.append(node("caption", "Same county and calendar month. — indicates unavailable data."));
    const head = node("thead", null);
    const headers = node("tr", null);
    const statewide = Boolean(data.measures.drought?.kansas);
    const baseHeaders = ["Month", "D2+ land area", "Drought weeks", ...(statewide ? ["Kansas D2+"] : [])];
    const climateHeaders = data.measures.precip ? ["Precipitation (mm)", "Normal (mm)", "From normal (mm)"] : [];
    const airKansas = rows.some(row => row.airKansas != null);
    const floodKansas = rows.some(row => row.floodKansas != null);
    const peerHeaders = peer ? [`${other.county.name} D2+`, ...(data.measures.precip && other.measures.precip ? [`${other.county.name} from normal (mm)`] : []),
                                `${other.county.name} AQI >100`, `${other.county.name} flood reports`] : [];
    for (const label of [...baseHeaders, ...climateHeaders, "Days AQI >100", "Air days reported", ...(airKansas ? ["Kansas AQI >100 (county-days)"] : []),
                         "Flood reports", ...(floodKansas ? ["Kansas flood reports"] : []), ...peerHeaders]) {
      headers.append(node("th", label, {scope: "col"}));
    }
    head.append(headers);
    table.append(head);
    const body = node("tbody", null);
    for (const row of rows) {
      const tr = node("tr", null);
      tr.append(node("th", month(row.month), {scope: "row"}));
      const climate = data.measures.precip ? [row.precipDepthMm, row.precipNormalMm, row.precip].map(value => value == null ? "—" : count(value)) : [];
      const values = [row.drought == null ? "—" : count(row.drought) + "%",
        `${row.droughtWeeks}/${row.calendarWeeks}`, ...(statewide ? [row.droughtKansas == null ? "—" : count(row.droughtKansas) + "%"] : []), ...climate,
        row.air == null ? "—" : `${row.airElevated} days (${count(row.air)}%)`,
        `${row.airDays}/${row.calendarDays}`,
        ...(airKansas ? [row.airKansas == null ? "—" : `${count(row.airKansas)}% of ${count(row.airKansasDays)}`] : []),
        row.flood == null ? "—" : count(row.flood),
        ...(floodKansas ? [row.floodKansas == null ? "—" : `${count(row.floodKansas)} in ${row.floodKansasCounties}`] : [])];
      if (peer) {
        const match = peer.get(row.month) || {};
        values.push(match.drought == null ? "—" : count(match.drought) + "%");
        if (data.measures.precip && other.measures.precip) values.push(match.precip == null ? "—" : count(match.precip));
        values.push(match.air == null ? "—" : `${match.airElevated} days (${count(match.air)}%)`, match.flood == null ? "—" : count(match.flood));
      }
      for (const value of values) tr.append(node("td", value));
      body.append(tr);
    }
    table.append(body);
    ui.months.append(table);
    ui.detail.hidden = false;

    // Inventories with installed records lead; missing ones stay listed so the gap is visible.
    for (const item of [...data.inventories].sort((a, b) => (a.count == null) - (b.count == null))) {
      const article = node("article", null, {class: "research-card research-inventory" + (item.count == null ? " research-unavailable" : "")});
      article.append(node("h3", item.label), node("p", item.count == null ? "Unavailable" : count(item.count), {class: "research-number"}));
      if (item.statewide) article.append(standing(item));
      article.append(node("p", item.method));
      if (item.sources.length) {
        const details = node("details", null);
        details.append(node("summary", "Connection and source"), node("p", item.relationship), receipts(item.sources));
        article.append(details);
      }
      ui.inventories.append(article);
    }
    const shared = rows.filter(row => Object.keys(data.measures).every(key => row[key] != null)).length;
    const pairedClimate = data.measures.precip ? rows.filter(row => row.precip != null && row.droughtWeeks === row.calendarWeeks).length : null;
    ui.status.textContent = pairedClimate == null
      ? `${shared} of 12 months have values from all sources.`
      : `${pairedClimate} of 12 months pair precipitation with complete drought observations. ${shared} months have values from all sources.`;
    if (other) ui.status.textContent += ` Compared with ${other.county.name} County.`;
    const status = byId("workspace-connection");
    if (status) status.textContent = "Local archive connected";
    config.data = data;
    ui.download.disabled = false;
    if (river.data) showRiver(river.data, data);
  }

  // The comparison county uses the same year. A failed comparison never blocks the main view.
  function comparison(selection, signal) {
    const fips = ui.compare.value;
    if (!fips || fips === selection.fips) return Promise.resolve(null);
    return read("county?" + new URLSearchParams({fips, year: selection.year}), signal).catch(() => null);
  }

  async function openProfile() {
    if (config.request) config.request.abort();
    const controller = new AbortController();
    config.request = controller;
    config.data = null;
    ui.download.disabled = true;
    clearRiver("Reading the selected county and year…", true);
    ui.place.textContent = "County timeline";
    ui.description.textContent = "Reading the selected county and year.";
    ui.status.textContent = "Loading county evidence…";
    ui.series.replaceChildren();
    ui.detail.hidden = true;
    ui.inventories.replaceChildren();
    const selection = {fips: ui.county.value, year: ui.year.value};
    const query = new URLSearchParams(selection);
    bookmark(selection);
    if (sampleBookmarkPending && selection.fips === params.get("fips") && selection.year === params.get("year")) {
      const exact = params.get("gauge");
      if (exact && /^[a-f0-9]{32}$/.test(exact)) {
        selectSampleGauge({county:{fips: selection.fips}, year:Number(selection.year)}, exact);
      }
    }
    sampleBookmarkPending = false;
    void read("gauges?" + query, controller.signal).then(result => {
      if (config.request === controller) setGauges(result);
    }).catch(error => {
      if (config.request === controller) river.status.textContent = error.message;
    });
    const other = comparison(selection, controller.signal);
    try {
      const result = await read("county?" + query, controller.signal);
      const peer = await other;
      if (config.request === controller) showProfile(result, peer);
    } catch (error) {
      if (config.request === controller) {
        ui.status.textContent = error.message;
        ui.description.textContent = "Select Explore to retry.";
      }
    }
  }

  const sourceFilters = {
    scope: byId("research-source-scope"), reset: byId("research-source-reset"),
    refresh: byId("research-source-refresh"), metrics: byId("research-catalog-metrics"),
    coverage: byId("research-catalog-coverage"),
  };
  let sourceCatalog = null;
  let pendingSourceFilter = 0;
  const observed = feed => feed.hasArchive || feed.stateEntries.length > 0;
  const scopeMatches = {
    observed,
    "registered-only": feed => feed.registered && !observed(feed),
    unregistered: feed => !feed.registered && observed(feed),
    mapped: feed => feed.researchViews.length > 0,
    unmapped: feed => feed.researchViews.length === 0,
  };

  function filterCatalog() {
    if (!sourceCatalog) return;
    const {feeds, topics} = sourceCatalog;
    const terms = ui.search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const scope = scopeMatches[sourceFilters.scope.value];
    const hasFilter = Boolean(terms.length || ui.topic.value || scope);
    const shown = feeds.filter(feed => {
      const text = [feed.label, feed.id, feed.topic, ...feed.researchViews.map(view => view.label),
        ...feed.stateEntries.map(record => record.store)].join(" ").toLowerCase();
      return (!ui.topic.value || feed.topic === ui.topic.value) && (!scope || scope(feed)) &&
        terms.every(term => text.includes(term));
    });
    ui.results.textContent = shown.length ? `${count(shown.length)} of ${count(feeds.length)} SQL directory entries` :
      "No matches within this directory. Clear filters or check the other local collections.";
    ui.feeds.replaceChildren();
    for (const topic of topics) {
      const group = shown.filter(feed => feed.topic === topic);
      if (!group.length) continue;
      const details = node("details", null, {class: "research-feed-group"});
      details.open = hasFilter;
      details.append(node("summary", `${topic} · ${group.length}`));
      const list = node("ul", null);
      for (const feed of group) {
        const row = node("li", null, {class: "research-source-row"});
        const title = node("div", null, {class: "research-source-title"});
        title.append(node("strong", feed.label), node("small", feed.id));
        title.append(link("Browse Working Data →", feed.href));
        const status = node("div", null, {class: "research-source-status"});
        const badges = node("div", null, {class: "research-source-badges"});
        badges.append(node("span", feed.registered ? "Registered" : "Not registered", {class: "research-source-badge"}),
          node("span", feed.hasArchive ? "Folder observed" : "No folder observed", {class: "research-source-badge"}),
          node("span", feed.stateEntries.length ? "State recorded" : "No state observed", {class: "research-source-badge"}));
        status.append(badges);
        if (feed.store) status.append(node("small", "Configured target: " + feed.store));
        for (const state of feed.stateEntries) status.append(node("small",
          state.store + " · state timestamp: " + (state.updatedAt || "not available")));
        if (feed.researchViews.length) {
          const views = node("div", null, {class: "research-source-views"});
          views.append(node("small", "Mapped Research:"));
          for (const view of feed.researchViews) views.append(link(view.label, "#" + view.section));
          status.append(views);
        } else status.append(node("small", "No mapped Research view in this directory"));
        row.append(title, status);
        list.append(row);
      }
      details.append(list);
      ui.feeds.append(details);
    }
  }

  function showCatalog(catalog) {
    const topics = [...catalog.topics];
    if (catalog.feeds.some(feed => !topics.includes(feed.topic))) topics.push("Other sources");
    sourceCatalog = {...catalog, topics};
    const chosenTopic = ui.topic.value;
    ui.topic.replaceChildren(node("option", "All topics", {value: ""}),
      ...topics.map(topic => node("option", topic, {value: topic})));
    if (topics.includes(chosenTopic)) ui.topic.value = chosenTopic;
    const allFiles = Object.values(catalog.indexed).reduce((a, b) => a + b, 0);
    const scope = catalog.scope;
    const partial = scope.stateStores.some(record => record.status !== "read") || scope.archiveFolders !== "read";
    ui.summary.textContent = `${count(catalog.feeds.length)} distinct SQL directory entries · ${count(allFiles)} present indexed files in Working Data · ${count(catalog.indexed.review || 0)} held for review` +
      (partial ? ". Some evidence lanes were not read; see What was inspected." : ".");
    sourceFilters.metrics.replaceChildren(...[
      [scope.registeredCommands, "Registered SQL commands"],
      [scope.observedEntries, "Observed state or folder"],
      [scope.unregisteredObserved, "Observed but unregistered"],
      [scope.mappedEntries, "Mapped Research views (entries)"],
    ].map(([value, label]) => {
      const metric = node("div", null);
      metric.append(node("strong", count(value)), node("small", label));
      return metric;
    }));
    const storeStatus = {"read": "State table read", "not-present": "Database not present",
      "no-state-table": "State table not present", "unavailable": "Read unavailable"};
    const folderStatus = {"read": "Directory read", "not-present": "Directory not present", "unavailable": "Read unavailable"};
    sourceFilters.coverage.replaceChildren(node("p", "Inventory snapshot: " + catalog.checkedAt),
      ...scope.stateStores.map(record => node("p", record.store + " · " + storeStatus[record.status])),
      node("p", "SQL archive folders · " + folderStatus[scope.archiveFolders]),
      node("p", "Counts overlap: do not add them. Mapped views may require other feeds; timestamps are recorded pipeline state, not source freshness."));
    filterCatalog();
  }

  async function refreshCatalog(force = false) {
    sourceFilters.refresh.disabled = true;
    for (const input of [ui.search, ui.topic, sourceFilters.scope, sourceFilters.reset]) input.disabled = true;
    ui.summary.textContent = "Checking the local SQL source directory…";
    sourceCatalog = null;
    ui.results.textContent = "";
    ui.feeds.replaceChildren();
    sourceFilters.metrics.replaceChildren();
    sourceFilters.coverage.replaceChildren();
    answers.delete("catalog");
    answers.delete("catalog?refresh=1");
    try {
      showCatalog(await read(force ? "catalog?refresh=1" : "catalog"));
      for (const input of [ui.search, ui.topic, sourceFilters.scope, sourceFilters.reset]) input.disabled = false;
    } catch {
      sourceCatalog = null;
      ui.results.textContent = "";
      ui.feeds.replaceChildren();
      sourceFilters.metrics.replaceChildren();
      sourceFilters.coverage.replaceChildren();
      ui.summary.textContent = "Local SQL source directory unavailable. No coverage conclusion can be drawn. Select Refresh sources to retry.";
    } finally {
      sourceFilters.refresh.disabled = false;
    }
  }

  ui.topic.addEventListener("change", filterCatalog);
  sourceFilters.scope.addEventListener("change", filterCatalog);
  ui.search.addEventListener("input", () => {
    clearTimeout(pendingSourceFilter);
    pendingSourceFilter = setTimeout(filterCatalog, 120);
  });
  sourceFilters.reset.addEventListener("click", () => {
    ui.search.value = ""; ui.topic.value = ""; sourceFilters.scope.value = "";
    filterCatalog();
    ui.search.focus();
  });
  sourceFilters.refresh.addEventListener("click", () => void refreshCatalog(true));

  function harvestScatter(pairs) {
    const canvas = node("canvas", null, {role: "img", "aria-label": "Winter-wheat yield plotted against spring drought. The county chooser and evidence table give exact values."});
    const compact = matchMedia("(max-width: 640px)").matches;
    const width = compact ? 320 : 560;
    const height = compact ? 250 : 300;
    const left = 51, right = width - 24, base = height - 54, top = 22;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const peak = Math.max(20, Math.ceil(Math.max(...pairs.map(row => row.yield)) / 20) * 20);
    const points = pairs.map(row => ({
      fips: row.fips,
      x: left + (right - left) * row.drought / 100,
      y: base - (base - top) * row.yield / peak,
    }));
    const context = canvas.getContext("2d");
    if (!context) return {canvas, paint() {}};
    context.scale(ratio, ratio);
    function paint() {
      context.clearRect(0, 0, width, height);
      context.font = "13px system-ui";
      for (let step = 0; step <= 4; step++) {
        const x = left + step * (right - left) / 4;
        const y = base - step * (base - top) / 4;
        context.strokeStyle = "#d3dbd0";
        context.beginPath();
        context.moveTo(x, top);
        context.lineTo(x, base);
        context.moveTo(left, y);
        context.lineTo(right, y);
        context.stroke();
        context.fillStyle = "#41554b";
        context.fillText(count(peak * step / 4), 13, y + 4);
        const label = 25 * step + "%";
        context.fillText(label, x - context.measureText(label).width / 2, base + 22);
      }
      context.fillText("Winter wheat yield (bu / harvested acre)", left, 15);
      context.fillText("Average spring land area in D2+ drought", left, height - 7);
      function dot(point, radius, color) {
        context.fillStyle = color;
        context.beginPath();
        context.arc(point.x, point.y, radius, 0, 2 * Math.PI);
        context.fill();
      }
      for (const point of points) dot(point, 4, "#2e7058");
      const selected = points.find(point => point.fips === harvest.county.value);
      if (selected) {
        dot(selected, 8, "#fffdf7");
        dot(selected, 5.5, "#a04e1a");
      }
    }
    canvas.addEventListener("click", event => {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * width / rect.width;
      const y = (event.clientY - rect.top) * height / rect.height;
      let nearest = null, distance = 16;
      for (const point of points) {
        const candidate = Math.hypot(point.x - x, point.y - y);
        if (candidate < distance) {
          nearest = point;
          distance = candidate;
        }
      }
      if (nearest) {
        harvest.county.value = nearest.fips;
        harvest.county.dispatchEvent(new Event("change"));
      }
    });
    return {canvas, paint};
  }

  const wheatHistory = {
    card: byId("harvest-history"), heading: byId("harvest-history-heading"), status: byId("harvest-history-status"),
    body: byId("harvest-history-body"), csv: byId("harvest-history-csv"), request: null, data: null,
  };

  // Light sand for a drought-free spring through the drought orange at 100%.
  function droughtShade(share) {
    const t = Math.max(0, Math.min(1, share / 100));
    const mix = (a, b) => Math.round(a + (b - a) * t);
    return `rgb(${mix(243, 160)}, ${mix(239, 78)}, ${mix(226, 26)})`;
  }

  function wheatHistoryPlot(years, selected) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Winter-wheat yield in bushels per harvested acre for each harvest year. Orange ticks mark the Kansas county median, and the lower strip is shaded by the spring share of county land in severe drought or worse."});
    const width = matchMedia("(max-width: 640px)").matches ? 340 : 680;
    const height = 172, left = 34, right = width - 6, top = 14, base = 112, strip = 122, stripHeight = 14;
    const stride = (right - left) / years.length, bar = Math.max(3, stride * .7);
    canvas.geometry = {width, first: left + stride * .15 + bar / 2, stride};
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(ratio, ratio);
    ctx.font = "10px system-ui";
    const values = years.flatMap(entry => [entry.yield, entry.kansasMedian]).filter(value => value != null);
    const peak = Math.max(10, Math.ceil(Math.max(0, ...values) / 10) * 10);
    const y = value => base - (base - top) * value / peak;
    for (const value of [0, peak / 2, peak]) {
      ctx.strokeStyle = "#d7dfd4";
      ctx.beginPath();
      ctx.moveTo(left - 4, y(value));
      ctx.lineTo(right, y(value));
      ctx.stroke();
      ctx.fillStyle = "#4b5c51";
      ctx.fillText(count(value), 4, y(value) + 3);
    }
    ctx.fillText("D2+", 4, strip + 10);
    for (const [i, entry] of years.entries()) {
      const x = left + i * stride + stride * .15;
      if (entry.yield == null) {
        ctx.fillStyle = "#68776a";
        ctx.fillText("×", x, base - 3);
      } else {
        const h = Math.max(2, base - y(entry.yield));
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#2e7058";
        ctx.fillRect(x, base - h, bar, h);
      }
      if (entry.kansasMedian != null) {
        ctx.strokeStyle = "#a04e1a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - 1, y(entry.kansasMedian));
        ctx.lineTo(x + bar + 1, y(entry.kansasMedian));
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (entry.drought == null) {
        ctx.strokeStyle = "#b9c3b5";
        ctx.strokeRect(x + .5, strip + .5, bar - 1, stripHeight - 1);
      } else {
        ctx.fillStyle = droughtShade(entry.drought);
        ctx.fillRect(x, strip, bar, stripHeight);
      }
      if (entry.year === selected || (entry.year % 5 === 0 && Math.abs(entry.year - selected) > 3)) {
        ctx.fillStyle = entry.year === selected ? "#16342c" : "#4b5c51";
        ctx.font = entry.year === selected ? "bold 10px system-ui" : "10px system-ui";
        ctx.fillText(String(entry.year), x - 6, 158);
        ctx.font = "10px system-ui";
      }
    }
    return canvas;
  }

  function describeHarvestYear(entry, selected) {
    const crop = entry.yield != null
      ? `${count(entry.yield)} bu/acre · rank ${entry.rank} of ${entry.countiesReporting} counties · ${count(entry.relative)}% of the Kansas median`
      : `no usable yield (${entry.yieldStatus})`;
    const kansas = entry.kansasMedian != null ? ` (${count(entry.kansasMedian)})` : "";
    const spring = entry.drought != null ? `spring D2+ ${count(entry.drought)}%`
      : `spring drought incomplete (${entry.droughtWeeks} of ${entry.expectedWeeks} weeks)`;
    return `${entry.year} · ${crop}${entry.yield != null ? kansas : ""} · ${spring}` + (entry.year === selected ? "" : " · select to compare counties");
  }

  function showWheatHistory(data, selected) {
    wheatHistory.data = data;
    const years = data.years;
    const reported = years.filter(entry => entry.yield != null);
    const springs = years.filter(entry => entry.drought != null).length;
    wheatHistory.heading.textContent = `${data.county.name} County wheat across years`;
    wheatHistory.status.textContent = reported.length
      ? `Yield reported in ${reported.length} of ${years.length} harvest years (${reported[0].year}–${reported.at(-1).year}) · ${springs} springs with every drought week`
      : "No usable county yield estimate for any harvest year in the local capture.";
    const figure = readout(wheatHistoryPlot(years, selected), years, entry => describeHarvestYear(entry, selected),
      "Point at a year for its values; select it to compare every county that year.", "year");
    selectableYears(figure, years, entry => {
      if (entry.year === selected || ![...harvest.year.options].some(option => option.value === String(entry.year))) return;
      harvest.year.value = String(entry.year);
      void openHarvest();
    });
    const parts = [figure, node("p", "Bars: county yield · Darker bar: selected harvest year · Orange ticks: Kansas county median · "
      + "Lower strip: spring D2+ drought, darker is drier; outlined boxes lack a complete spring", {class: "research-note"})];
    const current = years.find(entry => entry.year === selected);
    if (current?.yield != null) {
      parts.push(node("p", `${selected}: rank ${current.rank} of ${current.countiesReporting} Kansas counties with a reported yield (1 is the highest), `
        + `${count(current.relative)}% of the Kansas county median.`));
    }
    const contrast = data.springContrast;
    if (contrast) {
      parts.push(node("p", `Relative yield averaged ${count(contrast.withDrought.meanRelative)}% of the Kansas median in the `
        + `${contrast.withDrought.years} years with spring D2+ drought and ${count(contrast.withoutDrought.meanRelative)}% in the `
        + `${contrast.withoutDrought.years} years without.`));
    }
    const details = node("details", null);
    details.append(node("summary", "Method and source receipts"), ...Object.values(data.methods).map(text => node("p", text)));
    for (const [label, url] of Object.entries(data.providers)) {
      const provider = node("p", null);
      provider.append(link(label, url, true));
      details.append(provider);
    }
    for (const files of Object.values(data.sources)) if (files.length) details.append(receipts(files));
    parts.push(details);
    wheatHistory.body.replaceChildren(...parts);
    wheatHistory.csv.disabled = false;
  }

  async function openWheatHistory(fips, year) {
    wheatHistory.request?.abort();
    const controller = new AbortController();
    wheatHistory.request = controller;
    wheatHistory.card.hidden = false;
    if (wheatHistory.data?.county.fips !== fips) {
      wheatHistory.data = null;
      wheatHistory.csv.disabled = true;
      wheatHistory.body.replaceChildren();
    }
    wheatHistory.status.textContent = "Reading this county's harvest years…";
    try {
      const data = await read("wheat-county?" + new URLSearchParams({fips}), controller.signal);
      if (wheatHistory.request === controller) showWheatHistory(data, year);
    } catch (error) {
      if (wheatHistory.request === controller && error.name !== "AbortError") wheatHistory.status.textContent = error.message;
    } finally {
      if (wheatHistory.request === controller) wheatHistory.request = null;
    }
  }

  const percent = value => value == null ? "Unavailable" : count(value) + "%";
  const availableValue = (value, status, unit) => value == null ? status : count(value) + unit;
  const harvestTable = document.createElement("table");
  function showHarvest(data) {
    const pairs = data.counties.filter(row => row.yield != null && row.drought != null);
    const yieldCount = data.counties.filter(row => row.yield != null).length;
    const droughtCount = data.counties.filter(row => row.drought != null).length;
    harvest.data = data;
    harvest.status.textContent = `${data.year} · ${data.pairs} paired counties · ${yieldCount} with a yield estimate · ${droughtCount} with complete spring drought weeks`;
    if (!yieldCount) harvest.status.textContent += ". No usable annual survey yield estimates in the local capture for this year.";
    harvest.plot.replaceChildren(node("h3", "County yields and spring drought"));
    const chart = pairs.length ? harvestScatter(pairs) : null;
    if (chart) harvest.plot.append(chart.canvas);
    else harvest.plot.append(node("p", "The scatter plot needs county yield and complete spring drought values from the same year."));
    if (data.pearson != null) harvest.plot.append(node("p", `Pearson r = ${count(data.pearson)} across the available county pairs. Each county counts once.`));
    harvest.plot.append(node("p", data.methods.interpretation));

    const inspected = harvest.county.value || ui.county.value;
    harvest.county.replaceChildren(...data.counties.map(row => node("option", row.county, {value: row.fips})));
    if (data.counties.some(row => row.fips === inspected)) harvest.county.value = inspected;
    harvest.county.onchange = () => {
      const selected = data.counties.find(row => row.fips === harvest.county.value);
      if (!selected) return;
      const metrics = node("dl", null);
      for (const [label, value] of [
        ["Winter-wheat yield", availableValue(selected.yield, selected.yieldStatus, " bu / harvested acre")],
        ["Harvested acres", availableValue(selected.harvestedAcres, selected.acresStatus, " acres")],
        ["Spring D2+ land area", percent(selected.drought)],
        ["Usable drought weeks", `${selected.droughtWeeks} of ${selected.expectedWeeks}`],
      ]) {
        const metric = node("div", null);
        metric.append(node("dt", label), node("dd", value));
        metrics.append(metric);
      }
      const query = new URLSearchParams({fips: selected.fips, year: data.year, wheatYear: data.year});
      harvest.selection.replaceChildren(metrics, link("Open county timeline ↗", "/research?" + query + "#county-year"));
      if (chart) chart.paint();
      void openWheatHistory(selected.fips, data.year);
    };
    harvest.county.onchange();
    harvest.methods.replaceChildren(...Object.values(data.methods).map(method => node("p", method)));
    for (const [label, url] of Object.entries(data.providers)) {
      const provider = node("p", null);
      provider.append(link(label, url, true));
      harvest.methods.append(provider);
    }
    for (const files of Object.values(data.sources)) {
      if (files.length) harvest.methods.append(receipts(files));
    }
    const head = node("thead", null);
    const fields = node("tr", null);
    for (const label of ["County", "Yield (bu / acre)", "Harvested acres", "Mean spring D2+ area", "Observed weeks"]) {
      fields.append(node("th", label, {scope: "col"}));
    }
    head.append(fields);
    const body = node("tbody", null);
    for (const row of data.counties) {
      const line = node("tr", null);
      line.append(node("th", row.county, {scope: "row"}));
      for (const value of [availableValue(row.yield, row.yieldStatus, ""), availableValue(row.harvestedAcres, row.acresStatus, ""),
                           percent(row.drought), `${row.droughtWeeks}/${row.expectedWeeks}`]) line.append(node("td", value));
      body.append(line);
    }
    harvestTable.replaceChildren(node("caption", "County observations and reported gaps for the selected harvest year"), head, body);
    harvest.table.replaceChildren(harvestTable);
    harvest.results.hidden = false;
    harvest.details.hidden = false;
    harvest.download.disabled = false;
  }

  async function openHarvest() {
    harvest.request?.abort();
    const controller = new AbortController();
    harvest.request = controller;
    harvest.download.disabled = true;
    harvest.data = null;
    harvest.results.hidden = true;
    harvest.details.hidden = true;
    harvest.status.textContent = "Reading wheat and drought evidence…";
    const query = new URLSearchParams({year: harvest.year.value});
    bookmark({wheatYear: harvest.year.value});
    try {
      const result = await read("wheat?" + query, controller.signal);
      if (harvest.request === controller) showHarvest(result);
    } catch (error) {
      if (harvest.request === controller) harvest.status.textContent = error.message;
    }
  }

  byId("research-csv").addEventListener("click", () => {
    const data = config.data;
    if (!data) return;
    const peerMonths = new Map((config.compare?.months || []).map(row => [row.month, row]));
    downloadCsv(`kfm-county-${data.county.fips}-${data.year}-months.csv`,
      ["county_fips", "county", "month", "drought_d2_area_pct", "drought_weeks", "calendar_tuesdays", "kansas_d2_area_pct",
       "precip_mm", "precip_normal_mm", "precip_departure_mm", "precip_valid_cells", "normal_valid_cells",
       "air_days_over_aqi_100", "air_days_reported", "air_pct_days_over_100", "calendar_days",
       "kansas_air_pct_county_days_over_100", "kansas_air_county_days", "kansas_air_counties",
       "flood_reports", "kansas_flood_reports", "kansas_flood_counties",
       "compare_fips", "compare_county", "compare_drought_d2_area_pct", "compare_precip_departure_mm", "compare_air_pct_days_over_100",
       "compare_flood_reports"],
      data.months.map(row => [row, peerMonths.get(row.month)]).map(([row, match]) =>
        [data.county.fips, data.county.name, row.month, row.drought, row.droughtWeeks, row.calendarWeeks, row.droughtKansas,
        row.precipDepthMm, row.precipNormalMm, row.precip, row.precipPixels, row.precipNormalPixels,
        row.airElevated, row.airDays, row.air, row.calendarDays, row.airKansas, row.airKansasDays, row.airKansasCounties,
        row.flood, row.floodKansas, row.floodKansasCounties,
        config.compare?.county.fips, config.compare?.county.name, match?.drought, match?.precip, match?.air, match?.flood]));
  });
  byId("river-csv").addEventListener("click", () => {
    const data = river.data;
    if (!data) return;
    const context = config.data?.county.fips === data.county.fips && config.data.year === data.year ? config.data : null;
    const precipitation = new Map((context?.months || []).map(row => [row.month, row.precip]));
    downloadCsv(`kfm-river-${data.gauge.site}-${data.year}-months.csv`,
      ["usgs_site", "gauge", "month", "median_cfs", "highest_daily_mean_cfs", "reference_median_cfs", "reference_years",
       "reference_percentile", "flow_condition",
       "usable_days", "calendar_days", "provisional_days", "qualified_days", "county_precip_departure_mm"],
      data.months.map(row => [data.gauge.site, data.gauge.name, row.month, row.medianCfs, row.highestDailyMeanCfs, row.referenceCfs,
        row.referenceYears.length, row.percentile, row.flowClass, row.days, row.calendarDays, row.provisionalDays, row.qualifiedDays, precipitation.get(row.month)]));
  });
  samples.csv.addEventListener("click", () => {
    const data = samples.data;
    if (!data) return;
    downloadCsv(`kfm-water-samples-${data.gauge.site}-${data.year}.csv`,
      ["usgs_site", "parameter_code", "measure", "unit", "fraction", "method", "date", "time", "time_zone",
       "reported_value", "value", "result_status", "qualifier", "detection_condition", "detection_limits",
       "daily_flow_cfs", "flow_approval", "flow_qualifier"],
      data.groups.flatMap(group => group.rows.map(row => [data.gauge.site, group.parameterCode, group.label, group.unit, group.fraction,
        [group.methodContext, group.method].filter(Boolean).join(" "), row.date, row.time, row.timeZone,
        row.reportedValue, row.value, row.status, row.qualifier, row.detection,
        row.detectionLimits.map(limit => [limit.type, limit.value, limit.unit].filter(Boolean).join(" ")).join("; "),
        row.flow?.valueCfs, row.flow?.approval, row.flow?.qualifier])));
  });
  wheatHistory.csv.addEventListener("click", () => {
    const data = wheatHistory.data;
    if (!data) return;
    downloadCsv(`kfm-wheat-history-${data.county.fips}.csv`,
      ["county_fips", "county", "harvest_year", "yield_bu_per_acre", "yield_status", "harvested_acres", "acres_status",
       "kansas_median_yield", "counties_reporting", "rank", "relative_yield_pct", "spring_d2_area_pct", "drought_weeks", "expected_weeks"],
      data.years.map(row => [data.county.fips, data.county.name, row.year, row.yield, row.yieldStatus, row.harvestedAcres, row.acresStatus,
        row.kansasMedian, row.countiesReporting, row.rank, row.relative, row.drought, row.droughtWeeks, row.expectedWeeks]));
  });
  samples.historyCsv.addEventListener("click", () => {
    const data = samples.historyData;
    if (!data) return;
    downloadCsv(`kfm-water-samples-${data.gauge.site}-${data.parameterCode}-annual.csv`,
      ["usgs_site", "parameter_code", "measure", "unit", "fraction", "method", "year", "results", "unqualified_values",
       "below_detection", "median", "min", "max"],
      data.years.map(row => [data.gauge.site, data.parameterCode, data.label, data.unit, data.fraction,
        [data.methodContext, data.method].filter(Boolean).join(" "), row.year, row.results, row.values, row.censored,
        row.median, row.min, row.max]));
  });
  byId("harvest-csv").addEventListener("click", () => {
    const data = harvest.data;
    if (!data) return;
    downloadCsv(`kfm-wheat-drought-${data.year}-counties.csv`,
      ["county_fips", "county", "harvest_year", "yield_bu_per_acre", "yield_status", "harvested_acres", "acres_status",
       "spring_d2_area_pct", "drought_weeks", "expected_weeks"],
      data.counties.map(row => [row.fips, row.county, data.year, row.yield, row.yieldStatus, row.harvestedAcres, row.acresStatus,
        row.drought, row.droughtWeeks, row.expectedWeeks]));
  });

  // Step through years from the selector. Pointing at or focusing a step
  // starts that year's read, so the answer is usually ready by the click.
  const yearStep = {prev: byId("research-year-prev"), next: byId("research-year-next")};
  function steppedYear(delta) {
    const target = String(Number(ui.year.value) + delta);
    return [...ui.year.options].some(option => option.value === target) ? target : null;
  }
  function syncYearSteps() {
    yearStep.prev.disabled = ui.year.disabled || !steppedYear(-1);
    yearStep.next.disabled = ui.year.disabled || !steppedYear(1);
  }
  for (const [button, delta] of [[yearStep.prev, -1], [yearStep.next, 1]]) {
    const prefetch = () => {
      const year = steppedYear(delta);
      if (year) read("county?" + new URLSearchParams({fips: ui.county.value, year})).catch(() => {});
    };
    button.addEventListener("pointerenter", prefetch);
    button.addEventListener("focus", prefetch);
    button.addEventListener("click", () => {
      const year = steppedYear(delta);
      if (!year) return;
      ui.year.value = year;
      syncYearSteps();
      void openProfile();
    });
  }
  ui.year.addEventListener("change", syncYearSteps);
  ui.compare.addEventListener("change", async () => {
    bookmark({compare: ui.compare.value || null});
    const data = config.data;
    if (!data) return;
    const request = config.request;
    const peer = await comparison({fips: data.county.fips, year: String(data.year)});
    if (config.data === data && config.request === request) {
      showProfile(data, peer);
      if (ui.compare.value && !peer && ui.compare.value !== data.county.fips) {
        ui.status.textContent += " The comparison county could not be read.";
      }
    }
  });

  ui.select.addEventListener("submit", event => {
    event.preventDefault();
    void openProfile();
  });
  ui.download.addEventListener("click", () => {
    const data = config.data;
    if (data) downloadEvidence(config.compare ? {...data, comparison: config.compare} : data, `kfm-county-${data.county.fips}-${data.year}.json`);
  });
  river.download.addEventListener("click", () => {
    if (river.data) downloadEvidence(river.data, `kfm-river-${river.data.gauge.site}-${river.data.year}.json`);
  });
  samples.detail.addEventListener("toggle", () => {
    if (samples.detail.open) void openSamples();
  });
  samples.download.addEventListener("click", () => {
    if (samples.data) downloadEvidence(samples.data, `kfm-water-samples-${samples.data.gauge.site}-${samples.data.year}.json`);
  });
  harvest.form.addEventListener("submit", event => {
    event.preventDefault();
    void openHarvest();
  });
  harvest.download.addEventListener("click", () => {
    if (harvest.data) downloadEvidence(harvest.data, `kfm-wheat-drought-${harvest.data.year}.json`);
  });

  function showReadiness(overview) {
    const labels = {partial: "Partial", missing: "Needs data"};
    for (const jump of document.querySelectorAll(".research-jumps a[href^='#']")) {
      const section = jump.getAttribute("href").slice(1);
      const related = overview.questions.filter(q => q.section === section);
      if (!related.length) continue;
      const state = related.some(q => q.status === "ready") ? "ready"
        : related.some(q => q.status === "partial") ? "partial" : "missing";
      jump.dataset.state = state;
      if (state === "ready") continue;
      const missing = [...new Set(related.flatMap(q => q.missing))];
      jump.append(node("span", labels[state], {class: "research-state", title: "Not installed: " + missing.join(", ")}));
    }
  }

  read("overview").then(showReadiness).catch(() => {});
  void refreshCatalog();
  read("locations").then(catalog => {
    for (const county of catalog.counties) {
      ui.county.append(node("option", county.name, {value: county.fips}));
      ui.compare.append(node("option", county.name, {value: county.fips}));
    }
    if (catalog.counties.some(c => c.fips === params.get("compare"))) ui.compare.value = params.get("compare");
    ui.compare.disabled = false;
    for (let year = catalog.latestYear; year >= catalog.firstYear; year--) ui.year.append(node("option", String(year)));
    ui.county.value = catalog.counties.some(c => c.fips === params.get("fips")) ? params.get("fips") : "20173";
    const requested = Number(params.get("year"));
    ui.year.value = requested >= catalog.firstYear && requested <= catalog.latestYear ? String(requested) : String(catalog.latestYear - 1);
    for (const input of ui.select.querySelectorAll("select, button")) input.disabled = false;
    syncYearSteps();
    harvest.year.replaceChildren(...Array.from(ui.year.options, option => option.cloneNode(true)));
    const wheatYear = Number(params.get("wheatYear"));
    harvest.year.value = wheatYear >= catalog.firstYear && wheatYear <= catalog.latestYear ? String(wheatYear) : ui.year.value;
    for (const input of harvest.form.querySelectorAll("select, button")) input.disabled = false;
    if (params.has("wheatYear") || location.hash === "#harvest") void openHarvest();
    return openProfile();
  }).catch(error => {
    ui.status.textContent = error.message;
    clearRiver("County options are unavailable. Refresh this page to retry.", true);
  });
})();
