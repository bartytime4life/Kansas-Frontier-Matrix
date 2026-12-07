"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const root = "/api/workspace/acceptance";
  const validId = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
  const validDigest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  let token = "";
  let criteria = {}, starts = [""], page = 0, next = null, listRequest = 0, detailRequest = 0;
  let selected = null;
  const statusLabels = {reviewed:"Reviewed locally", ready:"Ready for routing", review:"Needs review", blocked:"Blocked"};
  const recordLabels = {
    "matches-index":"Receipt matches indexed record",
    "not-matched":"Matching SQL capture receipt unavailable or outside this adapter's scope",
    "not-linked":"No supported linked receipt",
    "unavailable":"Receipt unavailable",
    "mismatch":"Receipt differs from indexed record",
    "not-recorded":"No indexed operator review",
    "historical-or-reopened":"Earlier review is no longer current or was reopened",
    "no-current-record":"No current indexed Qwen result",
    "historical-or-unbound":"Qwen result no longer binds to the current indexed decision",
    "indexed":"Current indexed record",
  };
  const conciseLabels = {
    "matches-index":"Matches index", "not-matched":"Not matched",
    "not-linked":"Not linked", "unavailable":"Unavailable", "mismatch":"Mismatch",
    "not-recorded":"Not recorded", "historical-or-reopened":"Historical / reopened",
    "no-current-record":"No current result", "historical-or-unbound":"Historical / unbound", "indexed":"Indexed",
  };
  const centralTime = new Intl.DateTimeFormat("en-US", {
    timeZone:"America/Chicago", year:"numeric", month:"short", day:"numeric", hour:"numeric",
    minute:"2-digit", timeZoneName:"short"
  });

  function node(tag, value) {
    const el = document.createElement(tag);
    if (value !== undefined) el.textContent = String(value);
    return el;
  }

  function label(labels, value) {
    return Object.prototype.hasOwnProperty.call(labels, value) ? labels[value] : value || "Unknown";
  }

  function valueText(value) {
    return value == null || value === "" ? "Unknown" : Array.isArray(value) ? value.join(", ") || "None recorded" : value;
  }
  function checkedTime(value) {
    const time = new Date(value);
    return typeof value === "string" && Number.isFinite(time.getTime()) ? centralTime.format(time) : "time unknown";
  }

  async function read(path) {
    const response = await fetch(root + path, {
      cache:"no-store", credentials:"same-origin", redirect:"error",
      headers:{"X-KFM-Session":token}
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        $("dataset-reconnect").hidden = false;
        throw new Error("An active administrator session is required. Sign in again or reconnect.");
      }
      throw new Error("The local dataset evidence is unavailable. Check the configured Working Data volume and index; try again.");
    }
    return response.json();
  }

  function section(holder, title, entries) {
    const group = node("details"), dl = node("dl");
    for (const [name, value] of entries) dl.append(node("dt", name), node("dd", valueText(value)));
    group.append(node("summary", title), dl);
    holder.append(group);
  }

  function receiptFields(receipt) {
    return [["Receipt check", label(recordLabels, receipt?.state)],
            ["Local receipt reference", receipt?.reference], ["Receipt SHA-256", receipt?.sha256]];
  }

  function renderRecord(record) {
    const holder = $("dataset-fields");
    holder.replaceChildren();
    const states = {
      "not-indexed":"This item ID is absent from the current index.",
      "missing":"The index marks this item missing. Its earlier reviews cannot establish current availability.",
      "edition-changed":"The indexed digest differs from the requested edition. Return to Research and obtain a fresh result.",
      "digest-unavailable":"The index does not retain a valid digest. A current edition and its review cannot be established.",
      "matched":"Requested edition matches the indexed digest. Original bytes were not rehashed.",
      "current-index":"Current indexed record; no expected edition digest was supplied."
    };
    $("dataset-detail-status").textContent = label(states, record.state) + " Checked " + checkedTime(record.checkedAt) + ".";
    if (!record.item) {
      section(holder, "Edition identity", [["Item ID", record.id], ["Requested SHA-256", record.requestedSha256],
        ["Indexed SHA-256", record.indexedSha256], ["Checked at (UTC)", record.checkedAt]]);
      return;
    }
    const item = record.item, source = record.sourceReceipt, origin = record.studioHandoff, operator = record.operator, ai = record.qwen;
    $("dataset-detail-heading").textContent = item.name || "Selected edition";
    const summary = node("div");
    summary.className = "dataset-summary";
    for (const [heading, value] of [["Indexed routing", label(statusLabels, item.status)],
      [origin ? "Intake handoff" : "Capture receipt", origin ? (origin.state === "matched" ? "Matched" : "Unresolved") : label(conciseLabels, source.state)], ["Operator review", label(conciseLabels, operator.receipt?.state || operator.state)],
      ["Qwen review", (ai.outcome ? ai.outcome + " · " : "") + label(conciseLabels, ai.receipt?.state || ai.state)]]) {
      const box = node("div");
      box.append(node("small", heading), node("strong", value));
      summary.append(box);
    }
    const current = node("a", "Open native Working Data detail");
    current.href = "/working-data?item=" + record.id;
    holder.append(summary, current);
    section(holder, "Edition identity", [["Item ID", record.id], ["Requested SHA-256", record.requestedSha256],
      ["Indexed SHA-256", record.indexedSha256], ["Checked at (UTC)", record.checkedAt]]);
    section(holder, "Indexed file and coverage", [["Domain", item.domain], ["Lane", item.lane], ["Format", item.kind],
      ["Native routing status", label(statusLabels, item.status)], ["Indexed bytes", item.bytes],
      ["Source ID", item.sourceId], ["Dataset ID", item.datasetId], ["Declared version", item.version],
      ["Content start", item.timeStart], ["Content end", item.timeEnd], ["Kansas scope", item.kansas],
      ["Declared capture time", item.capturedAt], ["Last profile time", item.analyzedAt], ["Declared license", item.license],
      ["Declared redistribution", item.redistribution], ["Declared sensitivity", item.sensitivity],
      ["Indexed holds", item.holds], ["Blocking issues", item.blockingIssues], ["Profile issues", item.profileIssues]]);
    if (origin) {
      section(holder, "Native Intake handoff", [["Handoff chain", origin.state === "matched" ? "Matches receipt, saved review and index" : "Unresolved"],
        ["Captured review version", origin.reviewVersion], ["Review SHA-256", origin.reviewSha256],
        ["Capture relation", origin.relation], ["Native receipt state", origin.receiptState],
        ["Receipt SHA-256", origin.receiptSha256], ["Saved review state", origin.reviewState], ["Index state", origin.indexState]]);
      if (origin.inspectionHref) {
        const link = node("a", origin.state === "matched" ? "Inspect captured Intake review" : "Inspect declared Intake reference (unresolved)");
        link.href = origin.inspectionHref;
        holder.append(link);
      }
    } else section(holder, "Source capture receipt", [["Feed", source.feed], ["Provider host", source.providerHost],
      ["Retrieved at", source.retrievedAt], ...receiptFields(source)]);
    section(holder, "Operator decision", [["Indexed decision state", label(recordLabels, operator.state)],
      ["Decision", operator.decision], ["Revision", operator.revision], ["Reviewed at", operator.reviewedAt],
      ["Review rights", operator.rights], ["Review sensitivity", operator.sensitivity], ...receiptFields(operator.receipt)]);
    section(holder, "Local Qwen evidence", [["Indexed result state", label(recordLabels, ai.state)], ["Recorded outcome", ai.outcome],
      ["Reviewed at", ai.reviewedAt], ["Model", ai.model], ["Model digest", ai.modelDigest],
      ["Configured pin vs. recorded attribution", ai.pinState], ["Prompt version", ai.promptVersion], ["Inspected coverage", ai.coverage],
      ["Input SHA-256", ai.inputSha256], ["Response SHA-256", ai.responseSha256], ["Acceptance basis", ai.acceptanceBasis],
      ["Retained hold reasons", ai.holdReasons], ...receiptFields(ai.receipt)]);
    holder.append(node("p", "Public release: HOLD. Receipt comparisons are bounded. Model input and response bytes, scientific measurements and recovery require separate checks."));
  }

  function highlightSelection() {
    for (const row of $("dataset-list").children) {
      row.dataset.selected = String(!!selected && row.dataset.item === selected.id && row.dataset.digest === (selected.sha || ""));
    }
  }

  async function openRecord(id, sha, focus) {
    if (!validId(id) || (sha != null && !validDigest(sha))) return;
    selected = {id, sha};
    highlightSelection();
    const request = ++detailRequest, query = new URLSearchParams({item:id});
    if (sha) query.set("sha256", sha);
    $("dataset-detail").hidden = false;
    $("dataset-detail-heading").textContent = "Selected edition";
    $("dataset-fields").replaceChildren();
    $("dataset-detail-status").textContent = "Reading the selected indexed record…";
    if (focus) {
      history.replaceState(history.state, "", root + "/page?" + query + "#dataset-evidence");
      $("dataset-detail-heading").focus({preventScroll:true});
      $("dataset-detail").scrollIntoView({block:"start"});
    }
    try {
      const result = await read("/dataset?" + query);
      if (request !== detailRequest) return;
      if (result.schema !== "kfm.studio-dataset-evidence/v1" || result.id !== id || result.requestedSha256 !== (sha || null))
        throw new Error("The dataset response does not match the requested edition.");
      renderRecord(result);
    } catch (error) {
      if (request === detailRequest) {
        $("dataset-fields").replaceChildren();
        $("dataset-detail-status").textContent = error.message;
      }
    }
  }

  async function loadPage(position, cursors, selectedCriteria) {
    const request = ++listRequest, query = new URLSearchParams(selectedCriteria);
    if (cursors[position]) query.set("after", cursors[position]);
    $("dataset-list").replaceChildren();
    $("dataset-list-status").textContent = "Reading a bounded page of the local index…";
    $("dataset-previous").disabled = $("dataset-next").disabled = true;
    try {
      const result = await read("/datasets?" + query);
      if (request !== listRequest) return;
      if (result.schema !== "kfm.studio-dataset-page/v1" || !Array.isArray(result.items) || result.items.length > 40 ||
          (result.nextAfter != null && !validId(result.nextAfter))) throw new Error("Unexpected dataset index response.");
      starts = cursors; page = position; criteria = selectedCriteria; next = result.nextAfter;
      const domains = $("dataset-domains");
      domains.replaceChildren();
      for (const domain of result.domains || []) {
        const option = node("option");
        option.value = domain;
        domains.append(option);
      }
      $("dataset-list-status").textContent = result.items.length
        ? `Page ${page + 1} · ${result.items.length} indexed record${result.items.length === 1 ? "" : "s"} · checked ${checkedTime(result.checkedAt)}. Pages reflect the index at read time.`
        : "No matching indexed records on this page. Other KFM lanes and unindexed files may still exist.";
      for (const item of result.items) {
        if (!validId(item.id)) continue;
        const row = node("li"), display = node("div");
        row.dataset.item = item.id;
        row.dataset.digest = validDigest(item.sha256) ? item.sha256 : "";
        display.append(node("strong", item.name || item.id), node("small",
          [item.domain || "Domain unknown", item.kind, item.present ? label(statusLabels, item.status) : "Missing per index"].filter(Boolean).join(" · ")));
        const button = node("button", "Inspect");
        button.type = "button";
        button.setAttribute("aria-label", "Inspect " + (item.name || item.id));
        button.addEventListener("click", () => openRecord(item.id, validDigest(item.sha256) ? item.sha256 : null, true));
        row.append(display, button);
        $("dataset-list").append(row);
      }
      highlightSelection();
      $("dataset-previous").disabled = page === 0;
      $("dataset-next").disabled = !next;
    } catch (error) {
      if (request === listRequest) $("dataset-list-status").textContent = error.message;
    }
  }

  $("dataset-search").addEventListener("submit", event => {
    event.preventDefault();
    loadPage(0, [""], {search:$("dataset-query").value.trim(), domain:$("dataset-domain").value.trim(), status:$("dataset-filter").value});
  });
  $("dataset-reset").addEventListener("click", () => {
    $("dataset-search").reset();
    loadPage(0, [""], {});
  });
  $("dataset-refresh").addEventListener("click", () => {
    loadPage(page, starts, criteria);
    if (selected) openRecord(selected.id, selected.sha, false);
  });
  $("dataset-previous").addEventListener("click", () => {
    if (page) loadPage(page - 1, starts, criteria);
  });
  $("dataset-next").addEventListener("click", () => {
    if (next) loadPage(page + 1, [...starts.slice(0, page + 1), next], criteria);
  });

  async function connect(renew = false) {
    // Capture the requested edition before waiting for the shared handshake.
    const params = new URLSearchParams(location.search), ids = params.getAll("item"), hashes = params.getAll("sha256");
    $("dataset-reconnect").hidden = true;
    try {
      const session = await window.kfmAcceptanceSession(renew);
      if (session.user?.role !== "admin")
        throw new Error("Dataset evidence requires the local Studio administrator account.");
      token = session.token;
      $("dataset-connection").textContent = "Connected to the local Studio. Select an indexed record.";
      $("dataset-browser").hidden = false;
      if (ids.length || hashes.length) {
        if (ids.length === 1 && validId(ids[0]) && (hashes.length === 0 || hashes.length === 1 && validDigest(hashes[0])))
          openRecord(ids[0], hashes[0] || null, false);
        else $("dataset-connection").textContent = "The requested edition reference is invalid. Search for a record below.";
      }
      if (params.has("intake") && !ids.length) {
        $("dataset-list-status").textContent = "Select Find records to browse the index.";
      } else loadPage(0, [""], {});
    } catch (error) {
      token = "";
      $("dataset-browser").hidden = true;
      $("dataset-connection").textContent = error.message;
      $("dataset-reconnect").hidden = false;
    }
  }
  $("dataset-reconnect").addEventListener("click", () => void connect(true));
  connect();
})();
