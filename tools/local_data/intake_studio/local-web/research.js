"use strict";

(() => {
  const byId = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const config = { data: null, request: null };
  const ui = {
    select: byId("research-select"), county: byId("research-county"), year: byId("research-year"),
    place: byId("research-place"), description: byId("research-place-description"), status: byId("research-status"),
    download: byId("research-download"), series: byId("research-timelines"), detail: byId("research-month-details"),
    months: byId("research-months"), methods: byId("research-methods"), inventories: byId("research-inventories"),
    summary: byId("research-catalog-summary"), topic: byId("research-topic"), search: byId("research-search"),
    feeds: byId("research-feeds"), results: byId("research-results"),
  };
  const harvest = {
    form: byId("harvest-form"), year: byId("harvest-year"), county: byId("harvest-county"),
    download: byId("harvest-download"), status: byId("harvest-status"), results: byId("harvest-results"),
    plot: byId("harvest-plot"), selection: byId("harvest-county-details"), details: byId("harvest-details"),
    methods: byId("harvest-methods"), table: byId("harvest-table"), data: null, request: null,
  };
  const numbers = new Intl.NumberFormat("en-US", {maximumFractionDigits: 2});
  const count = value => numbers.format(value);
  const monthName = new Intl.DateTimeFormat("en-US", {month: "short", timeZone: "UTC"});
  const month = key => monthName.format(new Date(key + "-01T00:00:00Z"));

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
    for (const [key, value] of Object.entries(values)) url.searchParams.set(key, value);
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

  async function read(path, signal) {
    const token = await session;
    const response = await fetch("/api/workspace/research/" + path, {
      cache: "no-store", credentials: "same-origin", redirect: "error", signal,
      headers: {"X-KFM-Session": token},
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load the local archive.");
    return result;
  }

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
      list.append(item);
    }
    return list;
  }

  function plot(rows, key, measure) {
    const canvas = node("canvas", null, {role: "img", "aria-label": measure.label + " by month. Exact values are in the monthly evidence table."});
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
    const ceiling = key === "flood" ? Math.max(1, ...rows.map(row => row[key] ?? 0)) : 100;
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
      if ([0, 3, 6, 9, 11].includes(index)) {
        ctx.fillStyle = "#4b5c51";
        ctx.fillText(month(row.month), x, 124);
      }
    });
    return canvas;
  }

  function precipitationPlot(rows) {
    const canvas = node("canvas", null, {role: "img", "aria-label":
      "Monthly precipitation departure from the 1991–2020 normal in millimeters. Positive means wetter, negative means drier, and × marks a gap."});
    const width = 360, height = 132, center = 58, span = 43, left = 35;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const context = canvas.getContext("2d");
    if (!context) return canvas;
    context.scale(ratio, ratio);
    context.font = "10px system-ui";
    const ceiling = Math.max(10, Math.ceil(Math.max(...rows.map(row => Math.abs(row.precip ?? 0))) / 10) * 10);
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

  function showProfile(data) {
    const rows = data.months;
    ui.place.textContent = `${data.county.name} County · ${data.year}`;
    ui.description.textContent = "The sources share county and calendar month. Each chart uses its own unit. × marks months without a usable value.";
    ui.series.replaceChildren();
    ui.series.classList.toggle("with-precipitation", Boolean(data.measures.precip));
    ui.months.replaceChildren();
    ui.methods.replaceChildren();
    ui.inventories.replaceChildren();

    for (const key of ["drought", "precip", "air", "flood"]) {
      const measure = data.measures[key];
      if (!measure) continue;
      const card = node("article", null, {class: "research-card"});
      const shown = rows.filter(row => row[key] != null);
      card.append(node("h3", measure.label), node("p", `${measure.unit} · ${shown.length} of 12 months`, {class: "research-note"}));
      if (shown.length && key === "precip") {
        card.append(precipitationPlot(rows),
          node("p", "Above zero is wetter · Below zero is drier", {class: "research-note"}),
          node("p", precipitationSummary(rows)));
      } else if (shown.length) {
        const max = Math.max(...shown.map(row => row[key]));
        const peak = shown.find(row => row[key] === max);
        const maximum = count(max) + (key === "flood" ? " reports" : "%");
        const peakText = max === 0 ? "Zero in all recorded months" : `Highest ${maximum} in ${month(peak.month)}${shown.filter(row => row[key] === max).length > 1 ? " (first of a tie)" : ""}`;
        card.append(plot(rows, key, measure), node("p", peakText));
      } else {
        card.append(node("p", "No usable observations in the local archive for this county and year.", {class: "research-empty"}));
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
      ui.methods.append(article);
    }

    const table = node("table", null);
    table.append(node("caption", "Same county and calendar month. — indicates unavailable data."));
    const head = node("thead", null);
    const headers = node("tr", null);
    const baseHeaders = ["Month", "D2+ land area", "Drought weeks"];
    const climateHeaders = data.measures.precip ? ["Precipitation (mm)", "Normal (mm)", "From normal (mm)"] : [];
    for (const label of [...baseHeaders, ...climateHeaders, "Days AQI >100", "Air days reported", "Flood reports"]) {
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
        `${row.droughtWeeks}/${row.calendarWeeks}`, ...climate,
        row.air == null ? "—" : `${row.airElevated} days (${count(row.air)}%)`,
        `${row.airDays}/${row.calendarDays}`, row.flood == null ? "—" : count(row.flood)];
      for (const value of values) tr.append(node("td", value));
      body.append(tr);
    }
    table.append(body);
    ui.months.append(table);
    ui.detail.hidden = false;

    for (const item of data.inventories) {
      const article = node("article", null, {class: "research-card research-inventory"});
      article.append(node("h3", item.label), node("p", item.count == null ? "Unavailable" : count(item.count), {class: "research-number"}),
        node("p", item.method));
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
    const status = byId("workspace-connection");
    if (status) status.textContent = "Local archive connected";
    config.data = data;
    ui.download.disabled = false;
  }

  async function openProfile() {
    if (config.request) config.request.abort();
    const controller = new AbortController();
    config.request = controller;
    config.data = null;
    ui.download.disabled = true;
    ui.place.textContent = "County timeline";
    ui.description.textContent = "Reading the selected county and year.";
    ui.status.textContent = "Loading county evidence…";
    ui.series.replaceChildren();
    ui.detail.hidden = true;
    ui.inventories.replaceChildren();
    const selection = {fips: ui.county.value, year: ui.year.value};
    const query = new URLSearchParams(selection);
    bookmark(selection);
    try {
      const result = await read("county?" + query, controller.signal);
      if (config.request === controller) showProfile(result);
    } catch (error) {
      if (config.request === controller) {
        ui.status.textContent = error.message;
        ui.description.textContent = "Select Explore to retry.";
      }
    }
  }

  function showCatalog(catalog) {
    const topics = [...catalog.topics];
    if (catalog.feeds.some(feed => !topics.includes(feed.topic))) topics.push("Other sources");
    for (const topic of topics) ui.topic.append(node("option", topic, {value: topic}));
    const allFiles = Object.values(catalog.indexed).reduce((a, b) => a + b, 0);
    ui.summary.textContent = `${count(catalog.feeds.length)} feeds · ${count(allFiles)} files in Working Data · ${count(catalog.indexed.review || 0)} held for review`;

    function filter() {
      const search = ui.search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const hasFilter = Boolean(search.length || ui.topic.value);
      const shown = catalog.feeds.filter(feed => {
        const text = [feed.label, feed.id, feed.topic].join(" ").toLowerCase();
        return (!ui.topic.value || feed.topic === ui.topic.value) && search.every(term => text.includes(term));
      });
      ui.results.textContent = shown.length ? `${shown.length} of ${catalog.feeds.length} feeds` : "No matches. Try a provider, feed name or broader topic.";
      ui.feeds.replaceChildren();
      for (const topic of topics) {
        const group = shown.filter(feed => feed.topic === topic);
        if (!group.length) continue;
        const details = node("details", null, {class: "research-feed-group"});
        details.open = hasFilter;
        details.append(node("summary", `${topic} · ${group.length}`));
        const list = node("ul", null);
        for (const feed of group) {
          const row = node("li", null);
          const info = [
            feed.hasArchive ? "Local archive folder" : "No local SQL archive folder",
          ];
          if (feed.lastChecked) info.push("Pipeline state updated " + feed.lastChecked.slice(0, 10));
          row.append(link(feed.label, feed.href), node("small", info.join(" · ")));
          list.append(row);
        }
        details.append(list);
        ui.feeds.append(details);
      }
    }
    ui.topic.addEventListener("change", filter);
    ui.search.addEventListener("input", filter);
    filter();
  }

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

    harvest.county.replaceChildren(...data.counties.map(row => node("option", row.county, {value: row.fips})));
    if (data.counties.some(row => row.fips === ui.county.value)) harvest.county.value = ui.county.value;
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

  ui.select.addEventListener("submit", event => {
    event.preventDefault();
    void openProfile();
  });
  ui.download.addEventListener("click", () => {
    const data = config.data;
    if (data) downloadEvidence(data, `kfm-county-${data.county.fips}-${data.year}.json`);
  });
  harvest.form.addEventListener("submit", event => {
    event.preventDefault();
    void openHarvest();
  });
  harvest.download.addEventListener("click", () => {
    if (harvest.data) downloadEvidence(harvest.data, `kfm-wheat-drought-${harvest.data.year}.json`);
  });

  read("catalog").then(catalog => {
    showCatalog(catalog);
    for (const county of catalog.counties) ui.county.append(node("option", county.name, {value: county.fips}));
    for (let year = catalog.latestYear; year >= catalog.firstYear; year--) ui.year.append(node("option", String(year)));
    ui.county.value = catalog.counties.some(c => c.fips === params.get("fips")) ? params.get("fips") : "20173";
    const requested = Number(params.get("year"));
    ui.year.value = requested >= catalog.firstYear && requested <= catalog.latestYear ? String(requested) : String(catalog.latestYear - 1);
    for (const input of ui.select.querySelectorAll("select, button")) input.disabled = false;
    harvest.year.replaceChildren(...Array.from(ui.year.options, option => option.cloneNode(true)));
    const wheatYear = Number(params.get("wheatYear"));
    harvest.year.value = wheatYear >= catalog.firstYear && wheatYear <= catalog.latestYear ? String(wheatYear) : ui.year.value;
    for (const input of harvest.form.querySelectorAll("select, button")) input.disabled = false;
    if (params.has("wheatYear") || location.hash === "#harvest") void openHarvest();
    return openProfile();
  }).catch(error => {
    ui.status.textContent = error.message;
    ui.summary.textContent = "Local feed index unavailable. Refresh this page to retry.";
  });
})();
