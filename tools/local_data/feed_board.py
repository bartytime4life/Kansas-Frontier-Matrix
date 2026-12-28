"""Private Dev feed monitor. Read systemd state and a bounded journal on stdin."""
from datetime import datetime, timedelta, timezone
from html import escape
import json
import re
import subprocess
import sys

from tools.local_data.sql_feed_recovery import CADENCE_MAX_AGE_HOURS, report, timestamp

FEED = re.compile(r"[a-z0-9][a-z0-9-]{0,63}")
FCC_TIMER = "kfm-fcc-asr-readiness.timer"
FCC_GATE = "kfm-fcc-asr-readiness.service"
HINTS = {
    "towers": "Check FCC archive readiness separately from the SQL import. The next time is a readiness check.",
    "idigbio-fossils": "Legacy iDigBio data stopped updating in May 2026. Review GBIF coverage and rights separately.",
    "newspaper-directory": "The Thursday job checks for work. A full directory refresh has a separate 28-day cycle.",
    "eia-seds": "HTTP 403 means EIA refused the bulk file or the key. See 'Add an EIA key' in the SQL feeds runbook.",
    "nrhp": "Review NPS access policy and layer availability. Preserve location restrictions.",
    "bridges": "Verify the FHWA Kansas release and schema before importing any replacement.",
    "captures": "Check the pipeline lock owner and intake queue. Never break an active lock.",
}


def installed_timers():
    output = subprocess.run(["systemctl", "--user", "list-unit-files", "--no-legend",
                             "--no-pager", "kfm-sql-feed-*.timer", FCC_TIMER],
                            check=True, capture_output=True, text=True, timeout=20).stdout
    names = [line.split()[0] for line in output.splitlines() if line.strip()]
    if not names or not all(name == FCC_TIMER or re.fullmatch(r"kfm-sql-feed-[a-z0-9-]+\.timer", name) for name in names):
        raise ValueError("Unexpected feed timer inventory")
    return names


def units(patterns, fields):
    output = subprocess.run(["systemctl", "--user", "show", *patterns, "--no-pager",
                             "--property=" + fields], check=True, capture_output=True,
                            text=True, timeout=20).stdout
    return [dict(line.split("=", 1) for line in block.splitlines() if "=" in line)
            for block in output.strip().split("\n\n") if block]


def inventory(timers, services, stream, now):
    schedule = {}
    for unit in timers:
        if unit.get("Id") == FCC_TIMER:
            if unit.get("Triggers") != FCC_GATE or "towers" in schedule:
                raise ValueError("Unexpected or duplicated FCC timer target")
            schedule["towers"] = unit
            continue
        match = re.fullmatch(r"kfm-sql-feed@([a-z0-9-]+)\.service", unit.get("Triggers", ""))
        if (not match or not FEED.fullmatch(match[1]) or match[1] in schedule
                or unit.get("Id") != f"kfm-sql-feed-{match[1]}.timer"):
            raise ValueError("Unexpected or duplicated timer target")
        schedule[match[1]] = unit
    if not schedule:
        raise ValueError("No installed feed timers")
    states = {unit["Id"]: unit for unit in services}
    result = report(stream, selected=schedule, observations=None, bulk=None, bulk_feeds=(), now=now)
    rows = []
    for item in result["feeds"]:
        name = item["feed"]
        timer = schedule[name]
        service = states.get(f"kfm-sql-feed@{name}.service", {})
        state = service.get("ActiveState")
        code = item.get("failure_code", "")
        if not re.fullmatch(r"HTTP_[45][0-9]{2}|PIPELINE_LOCK_BUSY|FETCH_FAILED", code):
            code = "Other failure" if code else ""
        status = item["status"]
        if status == "overdue" and item["max_age_source"] == "legacy-fallback":
            # The runbook lists the directory outside the default cadence table.
            # Only use its weekly window when the installed calendar agrees.
            weekly = timer.get("TimersCalendar", "").partition(";")[0].strip()
            if name == "newspaper-directory" and weekly == "{ OnCalendar=Thu *-*-* 17:15:00 America/Chicago":
                age = now - timestamp(item["last_completed_at"])
                status = "overdue" if age > timedelta(hours=CADENCE_MAX_AGE_HOURS[168]) else "completed"
            else:
                status = "cadence unverified"
        if state == "failed" or service.get("Result") not in (None, "success"):
            status = "failed"
        if state in ("activating", "active"):
            status = "running"
        elif service.get("Job"):
            status = "queued"
        elif not state or service.get("LoadState", "loaded") != "loaded":
            status = "service unknown"
        next_run = timer.get("NextElapseUSecRealtime") or "Unknown"
        if not re.fullmatch(r"[a-zA-Z]{3} [0-9-]{10} [0-9:]{8} [A-Za-z0-9+:-]{1,10}", next_run):
            next_run = "Unknown"
        held = item.get("hold", {}).get("count", 0)
        enabled = timer.get("ActiveState") == "active"
        attention = status != "completed" or not enabled or bool(held)
        note = HINTS.get(name, "")
        if timer["Id"] == FCC_TIMER:
            gate = states.get(FCC_GATE, {})
            gate_state = gate.get("ActiveState")
            if gate.get("LoadState") != "loaded":
                label = "unknown"
            elif gate_state in ("active", "activating"):
                label = "running"
            elif gate.get("Job"):
                label = "queued"
            elif gate_state == "failed" or gate.get("Result") not in (None, "success"):
                label = "failed"
            else:
                label = "idle"
            note = f"FCC readiness check · {label}. " + note
            attention = attention or label != "idle"
        rows.append(dict(feed=name, status=status, active_timer=enabled, next_run=next_run,
                         last_completed_utc=item["last_completed_at"], last_failure=code,
                         held=held, attention=attention, note=note))
    priority = {"failed": 0, "review-required": 1, "retryable-failure": 1, "queued": 2, "running": 3}
    return {"checked_utc": result["checked_at"], "release": "HOLD",
            "feeds": sorted(rows, key=lambda row: (not row["attention"], priority.get(row["status"], 4), row["feed"]))}


def render(data):
    rows = data["feeds"]
    alerts = sum(row["attention"] for row in rows)
    counts = {state: sum(row["status"] == state for row in rows)
              for state in ("failed", "queued", "running", "completed")}
    parts = ['''<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>KFM · Feed monitor</title><style>
*{box-sizing:border-box}body{background:#0a1921;color:#eef6f8;font:16px/1.5 system-ui;margin:4vw auto;padding:0 5%;max-width:1320px}
header{border-top:3px solid #81d9cc;padding-top:1em;color:#91dbd2;letter-spacing:.1em}
h1{font-size:clamp(2rem,5vw,3.6rem);line-height:1.1;margin:.5em 0}p,small{color:#b7ced7}
input,button,select{font:inherit;color:inherit;background:#183442;border:1px solid #688896;border-radius:7px;padding:10px;max-width:100%}
.summary{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0}
.summary button{flex:1;text-align:left;min-width:125px}
.summary b{display:block;font-size:1.6rem;color:#91dbd2}
.summary button:first-child b{color:#ffcd89}
button[aria-pressed=true]{outline:2px solid #91dbd2}
nav{display:flex;gap:12px;flex-wrap:wrap;margin:1em 0}button{cursor:pointer}
article{display:grid;grid-template-columns:1.2fr 1fr 1.3fr 1.4fr;gap:10px;padding:16px;background:#112731;margin:6px 0;border-left:4px solid #72d9bd;overflow-wrap:anywhere}
article[data-review="yes"]{border-color:#efb463}article[data-review="yes"] strong{color:#ffcd89}
article>*{min-width:0}article[hidden]{display:none}small{display:block}aside{grid-column:1/-1;color:#cadde5}
@media(max-width:700px){article{grid-template-columns:1fr 1fr}nav>*{width:100%}}
</style><header>KANSAS FRONTIER MATRIX · PRIVATE · HOLD</header><h1>Feed monitor</h1>''',
             f'<b>{len(rows)} installed timers · {alerts} for review</b><p>Snapshot {escape(data["checked_utc"])}. '
             'Completion refers to a journal event. Provider freshness, credentials and publication require separate checks. '
             'A queued retry can still show the previous failure. Missing times mean evidence was unavailable.</p>',
             '<div class="summary">' + "".join(
                 f'<button type="button" data-state="{state}" aria-pressed="false"><b>{count}</b>{state.title()}</button>'
                 for state, count in counts.items()) + '</div>',
             '''<nav aria-label="Feed controls"><input type="search" aria-label="Search feeds" placeholder="Find a feed or failure">
<select aria-label="Show feeds"><option value="all">All feeds</option><option value="yes">For review</option><option value="no">Completed without flags</option></select>
<button id="sort">Sort by name</button><button id="save">Export shown JSON</button>
<button onclick="print()">Print or save PDF</button></nav><p role="status"></p><main>''']
    for index, row in enumerate(rows):
        safe = {k: escape(str(v)) if v is not None else "Unknown" for k, v in row.items()}
        flag = "yes" if row["attention"] else "no"
        parts.append(f'''<article data-index="{index}" data-state="{safe['status']}" data-review="{flag}"><div><b>{safe["feed"]}</b>
<small>Timer {'active' if row['active_timer'] else 'inactive or unknown'}</small></div>
<div><strong>{safe["status"]}</strong><small>{safe["last_failure"]}</small></div>
<div><small>Last completion · UTC</small>{safe["last_completed_utc"]}</div>
<div><small>Next on Dev</small>{safe["next_run"]}</div>''')
        if row["held"]:
            parts.append(f'<aside>Last reported held count · {safe["held"]}</aside>')
        if row["note"]:
            parts.append(f'<aside>{safe["note"]}</aside>')
        parts.append("</article>")
    # Escape angle brackets to keep inert JSON inside the script element.
    payload = json.dumps(data).replace("<", r"\u003c").replace(">", r"\u003e")
    parts.append(f'</main><script type="application/json" id="snapshot">{payload}</script>')
    parts.append('''<script>
const snapshot=JSON.parse(document.getElementById('snapshot').textContent);
const main=document.querySelector('main'),sort=document.getElementById('sort');
const record=el=>snapshot.feeds[Number(el.dataset.index)];
let alphabetical=false;
sort.onclick=()=>{
 alphabetical=!alphabetical;
 const rows=Array.from(main.querySelectorAll('article'));
 rows.sort((a,b)=>alphabetical?record(a).feed.localeCompare(record(b).feed):a.dataset.index-b.dataset.index);
 main.append(...rows);sort.textContent=alphabetical?'Restore priority order':'Sort by name';
};
document.getElementById('save').onclick=()=>{
 const feeds=Array.from(main.querySelectorAll('article:not([hidden])'),record);
 const blob=new Blob([JSON.stringify({...snapshot,feeds,inventory_count:snapshot.feeds.length},null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='KFM-feed-selection.json';
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
const q=document.querySelector('input'), filter=document.querySelector('select');
const buttons=document.querySelectorAll('button[data-state]');
let selected='';
for(const button of buttons)button.onclick=()=>{
 selected=selected===button.dataset.state?'':button.dataset.state;
 filter.value='all';update()
};
function update(){
 for(const button of buttons)button.setAttribute('aria-pressed',String(selected===button.dataset.state));
 let n=0;for(const el of document.querySelectorAll('article')){
 el.hidden=(selected && selected!==el.dataset.state) || (filter.value!=='all' && filter.value!==el.dataset.review) ||
 !el.textContent.toLowerCase().includes(q.value.toLowerCase().trim());if(!el.hidden)n++}
 document.querySelector('[role=status]').textContent=n+' feeds shown'}
q.oninput=filter.onchange=()=>{selected='';update()};update();
</script></html>''')
    return "".join(parts)


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--json"]):
        raise SystemExit("Use --json or no options")
    names = installed_timers()
    # Wildcard service queries omit unloaded, inactive oneshot units.
    service_names = ["kfm-sql-feed@" + name.removeprefix("kfm-sql-feed-").removesuffix(".timer")
                     + ".service" for name in names if name != FCC_TIMER]
    if FCC_TIMER in names:
        service_names.extend([FCC_GATE, "kfm-sql-feed@towers.service"])
    timers = units(names, "Id,Triggers,ActiveState,NextElapseUSecRealtime,TimersCalendar")
    if {timer.get("Id") for timer in timers} != set(names):
        raise SystemExit("Incomplete timer inventory")
    data = inventory(timers,
                     units(service_names, "Id,ActiveState,Result,Job,LoadState"),
                     sys.stdin.buffer, datetime.now(timezone.utc))
    if all(row["status"] == "service unknown" for row in data["feeds"]):
        raise SystemExit("No service state available")
    print(json.dumps(data, indent=2) if sys.argv[1:] else render(data))
