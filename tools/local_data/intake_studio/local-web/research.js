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
      const date = file.retrieved ? file.retrieved.slice(0, 10) : "Capture date unavailable";
      const state = {reviewed:"Accepted locally", review:"Held for review", blocked:"Blocked", ready:"Ready for routing"}[file.itemStatus];
      item.append(node("small", [file.provider, date, state].filter(Boolean).join(" · ")),
        node("code", file.sha256));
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

  function showProfile(data) {
    const rows = data.months;
    ui.place.textContent = `${data.county.name} County · ${data.year}`;
    ui.description.textContent = "The sources share county and calendar month. Each chart uses its own unit. × marks months without a usable value.";
    ui.series.replaceChildren();
    ui.months.replaceChildren();
    ui.methods.replaceChildren();
    ui.inventories.replaceChildren();

    for (const [key, measure] of Object.entries(data.measures)) {
      const card = node("article", null, {class: "research-card"});
      const shown = rows.filter(row => row[key] != null);
      card.append(node("h3", measure.label), node("p", `${measure.unit} · ${shown.length} of 12 months`, {class: "research-note"}));
      if (shown.length) {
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
      if (measure.sources.length) article.append(receipts(measure.sources));
      ui.methods.append(article);
    }

    const table = node("table", null);
    table.append(node("caption", "Same county and calendar month. — indicates unavailable data."));
    const head = node("thead", null);
    const headers = node("tr", null);
    for (const label of ["Month", "D2+ land area", "Drought weeks", "Days AQI >100", "Air days reported", "Flood reports"]) {
      headers.append(node("th", label, {scope: "col"}));
    }
    head.append(headers);
    table.append(head);
    const body = node("tbody", null);
    for (const row of rows) {
      const tr = node("tr", null);
      tr.append(node("th", month(row.month), {scope: "row"}));
      const values = [row.drought == null ? "—" : count(row.drought) + "%",
        `${row.droughtWeeks}/${row.calendarWeeks}`,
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
    ui.status.textContent = `${shared} of 12 months have values from all three sources. Check coverage before comparing patterns.`;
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
    const query = new URLSearchParams({fips: ui.county.value, year: ui.year.value});
    history.replaceState(history.state, "", location.pathname + "?" + query + location.hash);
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

  ui.select.addEventListener("submit", event => {
    event.preventDefault();
    void openProfile();
  });
  ui.download.addEventListener("click", () => {
    const data = config.data;
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + "\n"], {type: "application/json"}));
    const trigger = node("a", null, {href: url, download: `kfm-county-${data.county.fips}-${data.year}.json`});
    trigger.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  });

  read("catalog").then(catalog => {
    showCatalog(catalog);
    for (const county of catalog.counties) ui.county.append(node("option", county.name, {value: county.fips}));
    for (let year = catalog.latestYear; year >= catalog.firstYear; year--) ui.year.append(node("option", String(year)));
    ui.county.value = catalog.counties.some(c => c.fips === params.get("fips")) ? params.get("fips") : "20173";
    const requested = Number(params.get("year"));
    ui.year.value = requested >= catalog.firstYear && requested <= catalog.latestYear ? String(requested) : String(catalog.latestYear - 1);
    for (const input of ui.select.querySelectorAll("select, button")) input.disabled = false;
    return openProfile();
  }).catch(error => {
    ui.status.textContent = error.message;
    ui.summary.textContent = "Local feed index unavailable. Refresh this page to retry.";
  });
})();
