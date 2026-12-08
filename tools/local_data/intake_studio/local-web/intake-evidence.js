"use strict";

(() => {
  const $ = id => document.getElementById(id);
  const root = "/api/workspace/acceptance";
  const idOK = value => typeof value === "string" && /^[a-f0-9]{32}$/.test(value);
  const hashOK = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  const versionOK = value => Number.isInteger(value) && value >= 1 && value <= 9999999999;
  let token = "", requestId = 0, selected = null;
  const states = {
    "not-found": "No current Intake record exists for this ID.",
    "original-changed": "The stored original digest differs from the requested original. No current review is attributed to it.",
    "revision-changed": "The saved Intake review revision changed. Return to Intake and select the new saved version.",
    "exact-record": "Requested original and saved review revision match the current Intake record.",
    "original-matches-current-review": "Original digest matches. Current review and selected historical handoff are distinct.",
    "current-pointer": "Current record only. No original digest or review revision was supplied by this reference.",
    "matched": "Saved handoff receipt, review snapshot digest and indexed edition match.",
    "unresolved": "The recorded handoff is not fully matched. No verified Working Data link is offered.",
    "not-recorded": "No native handoff is recorded in this Intake history.",
    "invalid-records": "Recorded handoff references are invalid; native history needs inspection.",
    "review-not-found": "Requested handoff review digest is not recorded in the current Intake history.",
    "conflicting-records": "Conflicting native records for this review digest. Preserve and inspect them separately.",
    "matches-record": "Matches saved transfer record", "matches-digest": "Matches saved review digest",
    "matches-edition": "Matches indexed edition", "current-captured-review": "Current recorded capture",
    "historical-handoff": "Historical capture", "unavailable": "Unavailable", "mismatch": "Mismatch", "invalid": "Invalid receipt",
    "not-checked": "Not checked", "not-indexed": "Not indexed", "missing": "Missing in index",
    "not-configured": "Working Data not configured", "connected": "Connected"
  };
  const label = value => Object.hasOwn(states, value) ? states[value] : value ?? "Unknown";

  function node(tag, value) {
    const element = document.createElement(tag);
    if (value != null) element.textContent = String(value);
    return element;
  }

  function group(holder, title, rows, open = false) {
    const detail = node("details"), dl = node("dl");
    detail.open = open;
    detail.append(node("summary", title));
    for (const [key, value] of rows) dl.append(node("dt", key), node("dd", value ?? "Unknown"));
    detail.append(dl);
    holder.append(detail);
  }

  function bookmark(selection) {
    const url = new URL(location.href);
    for (const name of ["item", "sha256", "intake", "intakeSha256", "intakeRevision", "intakeReview"]) url.searchParams.delete(name);
    if (selection) {
      url.searchParams.set("intake", selection.file);
      for (const [key, value] of [["intakeSha256", selection.sha], ["intakeRevision", selection.revision], ["intakeReview", selection.review]])
        if (value != null) url.searchParams.set(key, value);
    }
    url.hash = "intake-evidence";
    history.replaceState(history.state, "", url);
  }

  function renderIntegrity(holder, value) {
    const plan = value.integrityPlan;
    const panel = node("section");
    panel.className = "integrity-preview";
    panel.id = "intake-integrity-preview";
    const title = node("h4", "Evidence integrity");
    title.id = "intake-integrity-title";
    panel.setAttribute("aria-labelledby", title.id);
    panel.append(title, node("p", "Original and capture payloads: NOT CHECKED. Public release: HOLD."));
    if (!plan || plan.schema !== "kfm.integrity-plan-preview/v1" ||
        plan.mode !== "metadata-only" || plan.executionEnabled !== false ||
        !Array.isArray(plan.scopes)) {
      panel.append(node("p", "Metadata plan unavailable; no verification authorized."));
      holder.append(panel);
      return;
    }
    const names = {"original": "Original Intake payload",
      "capture": "Selected Working Data capture", "complete-chain": "Complete original-to-capture chain"};
    const label = node("label", "Verification scope (preview only)");
    const select = node("select");
    select.id = "intake-integrity-scope";
    for (const scope of plan.scopes) {
      if (!Object.hasOwn(names, scope.scope)) continue;
      const option = node("option", names[scope.scope]);
      option.value = scope.scope;
      option.disabled = !scope.selectionMatched;
      select.append(option);
    }
    label.htmlFor = select.id;
    const status = node("p");
    status.id = "intake-integrity-plan-status";
    status.setAttribute("role", "status");
    const checks = node("dl");
    checks.className = "integrity-preview-checks";
    function update() {
      checks.replaceChildren();
      const scope = plan.scopes.find(entry => entry.scope === select.value);
      if (!scope || !Number.isSafeInteger(scope.payloadBytes) || scope.payloadBytes < 0) {
        status.textContent = "Metadata estimate unavailable.";
        return;
      }
      const rows = [["Original Intake payload", scope.scope !== "capture"],
        ["Historical capture manifest and review", scope.scope !== "original"],
        ["Quarantine payload", scope.scope !== "original"],
        ["Native snapshots, version binding and receipt", scope.scope !== "original"]];
      for (const [name, included] of rows)
        checks.append(node("dt", name), node("dd", included ? "Not checked" : "Outside scope"));
      status.textContent = "Estimated payload reads: " + scope.payloadBytes.toLocaleString("en-US") +
        " bytes. " + (scope.selectionMatched ? "Exact selection metadata matched. " :
          "Bind an exact original or select a recorded historical capture first. ") +
        (scope.withinDefaultBudget ? "Within default payload budget." : "Exceeds default payload budget.");
    }
    select.addEventListener("change", update);
    update();
    const disabled = node("button", "Verification not enabled");
    disabled.type = "button"; disabled.disabled = true;
    panel.append(label, select, status, checks, disabled);
    if (value.requestedSha256 !== value.originalSha256 ||
        value.requestedRevision !== value.currentRevision) {
      const bind = node("button", "Bind exact original identity (metadata only)");
      bind.type = "button";
      bind.className = "dataset-secondary";
      bind.addEventListener("click", () => void openRecord({file:value.id, sha:value.originalSha256,
        revision:value.currentRevision, review:value.requestedReviewSha256 ?? undefined}, true));
      panel.append(bind);
    }
    panel.append(node("p", "No payload reads or receipt writes are triggered by this preview. " +
      "Verification execution is disabled pending separate authorization and safety qualification."));
    holder.append(panel);
  }

  function render(value) {
    const holder = $("intake-evidence-fields");
    holder.replaceChildren();
    $("intake-evidence-status").textContent = label(value.state) + " Checked " + value.checkedAt + ".";
    const record = value.record;
    if (!record) {
      group(holder, "Record identity", [["File ID", value.id], ["Requested original SHA-256", value.requestedSha256],
        ["Recorded original SHA-256", value.originalSha256], ["Requested revision", value.requestedRevision],
        ["Current revision", value.currentRevision]], true);
      if (value.state !== "not-found") {
        const link = node("a", "Open current Intake detail separately");
        link.href = "/?file=" + value.id;
        holder.append(link);
      }
      return;
    }
    $("intake-evidence-heading").textContent = record.name || "Intake original";
    const current = node("a", "Open native Intake detail");
    current.href = "/?file=" + value.id;
    holder.append(current);
    const cards = node("div"); cards.className = "dataset-summary";
    for (const [key, text] of [["Current review", record.decision], ["Extraction", record.extractionStatus],
      ["Sensitivity flags", record.sensitivityFlagCount], ["Recorded handoffs", value.handoffs.length + value.omittedHandoffs]]) {
      const box = node("div");
      box.append(node("small", key), node("strong", text ?? "Unknown"));
      cards.append(box);
    }
    holder.append(cards);
    group(holder, "Original and current review identity", [
      ["File ID", value.id], ["Original SHA-256 (recorded)", value.originalSha256],
      ["Saved revision", value.currentRevision], ["Original bytes (recorded)", record.bytes],
      ["Format", record.mime], ["Uploaded", record.uploadedAt], ["Domain", record.domain],
      ["Proposed surface", record.surface], ["Rights", record.rights], ["Sensitivity", record.sensitivity],
      ["Extraction text truncated", record.textTruncated ? "Yes" : "Not recorded as truncated"],
      ["Source context", record.sourceRecorded ? "Supplied" : "Not supplied"],
      ["Title", record.titleRecorded ? "Supplied" : "Not supplied"], ["Reviewer", record.reviewerRecorded ? "Supplied" : "Not supplied"],
      ["Native history events", record.historyCount]
    ]);
    const detail = node("div");
    detail.className = "intake-handoff-selected";
    const handoff = value.selectedHandoff;
    detail.append(node("h4", "Selected handoff evidence"), node("p", label(handoff.state)));
    if (handoff.reviewSha256) group(detail, "Capture and edition checks", [
      ["Capture relation", label(handoff.relation)], ["Captured review version", handoff.reviewVersion],
      ["Saved review SHA-256", handoff.reviewSha256], ["Working Data item ID", handoff.itemId],
      ["Source ID", handoff.sourceId], ["Workspace", label(handoff.workspaceState)],
      ["Native transfer receipt", label(handoff.receiptState)], ["Receipt SHA-256", handoff.receiptSha256],
      ["Saved review snapshot", label(handoff.reviewState)], ["Working Data index", label(handoff.indexState)]
    ], true);
    if (handoff.datasetHref && handoff.state === "matched") {
      const link = node("a", "Inspect exact Working Data edition and Qwen evidence");
      link.href = handoff.datasetHref;
      detail.append(link);
    }
    const list = node("div");
    list.className = "intake-handoff-list";
    list.append(node("h4", "Recorded handoff history"));
    if (!value.handoffs.length) list.append(node("p", "No supported handoff records."));
    for (const entry of value.handoffs) {
      const button = node("button", "Review " + entry.reviewVersion + " · " + label(entry.relation) +
        (entry.conflicting ? " · conflict" : ""));
      button.type = "button";
      button.className = "dataset-secondary";
      button.setAttribute("aria-pressed", String(handoff.reviewSha256 === entry.reviewSha256));
      button.addEventListener("click", () => void openRecord({file:value.id, sha:value.originalSha256,
        revision:value.currentRevision, review:entry.reviewSha256}, true));
      list.append(button);
    }
    if (value.omittedHandoffs) list.append(node("p", `${value.omittedHandoffs} older handoffs are not listed here. Native history and exact edition links are retained.`));
    if (value.invalidHandoffRecords) list.append(node("p", `${value.invalidHandoffRecords} invalid handoff references were not resolved. Review native history.`));
    const grid = node("div");
    grid.className = "intake-handoff-grid";
    grid.append(list, detail); holder.append(grid);
    renderIntegrity(holder, value);
    holder.append(node("p", "Private metadata checks only. Original payload and manifest were not reverified. No OCR text, source description or Qwen response is included; public release remains HOLD."));
  }

  async function openRecord(selection, focus = false) {
    const {file, sha, revision, review} = selection;
    if (!idOK(file) || sha != null && !hashOK(sha) || revision != null && (!sha || !versionOK(revision))
        || review != null && (!sha || !hashOK(review))) {
      ++requestId; selected = null;
      $("intake-evidence-fields").replaceChildren();
      $("intake-evidence-heading").textContent = "Selected Intake original";
      $("intake-evidence-refresh").disabled = true;
      $("intake-evidence-status").textContent = "Invalid Intake reference. Use the native Inbox link or a 32-character file ID.";
      return;
    }
    selected = selection;
    const sequence = ++requestId, query = new URLSearchParams({file});
    for (const [key, value] of [["sha256", sha], ["revision", revision], ["review", review]])
      if (value != null) query.set(key, value);
    $("intake-evidence-file").value = file;
    $("intake-evidence-heading").textContent = "Selected Intake original";
    $("intake-evidence-fields").replaceChildren();
    $("intake-evidence-status").textContent = "Reading bounded local Intake metadata…";
    $("intake-evidence-refresh").disabled = true;
    if (focus) {
      bookmark(selection);
      $("intake-evidence-heading").focus({preventScroll:true});
      $("intake-evidence-heading").scrollIntoView({block:"start"});
    }
    try {
      const response = await fetch(root + "/intake?" + query, {cache:"no-store", credentials:"same-origin",
        redirect:"error", headers:{"X-KFM-Session":token}});
      if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ?
        "An active administrator session is required." : "Native Intake evidence is unavailable. Check the local record and retry.");
      const value = await response.json();
      if (sequence !== requestId) return;
      if (value.schema !== "kfm.studio-intake-evidence/v1" || value.id !== file ||
          value.requestedSha256 !== (sha ?? null) || value.requestedRevision !== (revision ?? null) ||
          value.requestedReviewSha256 !== (review ?? null)) throw new Error("Intake response identity differs from the request.");
      render(value);
    } catch (error) {
      if (sequence === requestId) {
        $("intake-evidence-fields").replaceChildren();
        $("intake-evidence-status").textContent = error.message;
        $("intake-evidence-reconnect").hidden = false;
      }
    } finally {
      if (sequence === requestId) $("intake-evidence-refresh").disabled = false;
    }
  }

  $("intake-evidence-form").addEventListener("submit", event => {
    event.preventDefault();
    void openRecord({file:$("intake-evidence-file").value.trim()}, true);
  });
  $("intake-evidence-refresh").addEventListener("click", () => {
    if (selected) void openRecord(selected);
  });
  $("intake-evidence-clear").addEventListener("click", () => {
    ++requestId; selected = null; bookmark(null);
    $("intake-evidence-form").reset();
    $("intake-evidence-fields").replaceChildren();
    $("intake-evidence-heading").textContent = "Selected Intake original";
    $("intake-evidence-status").textContent = "Select an Intake original.";
    $("intake-evidence-refresh").disabled = true;
    $("intake-evidence-file").focus();
  });

  async function connect(renew = false) {
    const params = new URLSearchParams(location.search);
    $("intake-evidence-reconnect").hidden = true;
    try {
      const session = await window.kfmAcceptanceSession(renew);
      if (session.user?.role !== "admin")
        throw new Error("Intake evidence requires the local administrator account.");
      token = session.token;
      $("intake-evidence-access").textContent = "Connected to the private Intake record store.";
      $("intake-evidence-form").hidden = false;
      const names = ["intake","intakeSha256","intakeRevision","intakeReview"];
      if (!names.some(name => params.has(name))) return;
      if (names.some(name => params.getAll(name).length > 1)) throw new Error("Duplicate Intake reference fields.");
      const raw = params.get("intakeRevision");
      const revision = raw === null ? null : /^[1-9][0-9]{0,9}$/.test(raw) ? Number(raw) : NaN;
      void openRecord({file:params.get("intake"), sha:params.get("intakeSha256"),
        revision, review:params.get("intakeReview")});
    } catch (error) {
      token = "";
      $("intake-evidence-access").textContent = error.message;
      $("intake-evidence-status").textContent = "No Intake evidence loaded. Reconnect to retry the exact reference.";
      $("intake-evidence-form").hidden = true;
      $("intake-evidence-fields").replaceChildren();
      $("intake-evidence-heading").textContent = "Selected Intake original";
      $("intake-evidence-reconnect").hidden = false;
    }
  }
  $("intake-evidence-reconnect").addEventListener("click", () => void connect(true));
  void connect();
})();
