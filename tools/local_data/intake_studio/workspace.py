"""Mount the established Working Data and immutable Library desks in Studio."""
from pathlib import Path
import hashlib
import json
import re
import sqlite3
from urllib.parse import urlsplit

from tools.local_data import intake, intake_service
from tools.local_data.file_io import read_regular
from tools.local_data.intake_studio import handoff
from tools.local_data.manage import relative_path, safe_text, timestamp, unique_object

APP = Path(__file__).resolve().parent
DESK = APP.parent / "intake_desk"
VIEWS = {"working": ("/working-data", "Working Data", "working-nav"),
         "library": ("/library", "Data Library", "library-nav")}


def matched_source_receipt(root, item):
    """Project the receipt bound to the indexed raw file, without exposing its URL."""
    if item.get("present") != 1 or item.get("lane") != "raw":
        return None
    try:
        original = relative_path(item.get("store_path"))
        lane = Path(original).relative_to("data/raw/sql-feeds")
        if len(lane.parts) < 2 or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", lane.parts[0]):
            return None
        path = Path("data/receipts/ingest/sql-feeds") / lane.with_name(lane.name + ".json")
        raw = read_regular(root / path, 256 << 10)
        record = json.loads(raw, object_pairs_hook=unique_object)
        if (record["format"] != "kfm-sql-feed-receipt-v1" or record["feed"] != lane.parts[0]
                or record["path"] != original or record["sha256"] != item.get("sha256")
                or not re.fullmatch(r"[a-f0-9]{64}", record["sha256"])
                or type(record["bytes"]) is not int or record["bytes"] != item.get("size_bytes")):
            return None
        if not safe_text(record["source_url"], 8192):
            return None
        source = urlsplit(record["source_url"])
        if (source.scheme not in {"http", "https"} or source.username is not None or source.password is not None
                or not safe_text(source.hostname, 253)):
            return None
        timestamp(record["retrieved_at"])
        return {"feed": record["feed"], "providerHost": source.hostname, "retrievedAt": record["retrieved_at"],
                "path": path.as_posix(), "sha256": hashlib.sha256(raw).hexdigest()}
    except (OSError, ValueError, TypeError, KeyError):
        return None


class Workspace:
    def __init__(self, store, port, token):
        self.store = store
        self.desks = {}
        if store.kfm_root:
            root = intake.resolve_root(str(store.kfm_root))
            inbox = store.inbox.expanduser().resolve() if store.inbox else None
            if inbox is not None and (not inbox.is_dir() or inbox == root or root in inbox.parents or inbox in root.parents):
                raise ValueError("INBOX_MUST_BE_SEPARATE_FROM_STORE")
            self.desks["working"] = intake_service.Desk(root, inbox=inbox,
                raster_python=store.raster_python, max_files=intake.MAX_CONFIGURED_FILES)
        if store.library_root:
            root = intake.resolve_root(str(store.library_root))
            archive = intake.external_root(str(store.archive_root)) if store.archive_root else None
            if archive is not None and not archive.is_dir():
                raise ValueError("ARCHIVE_ROOT_MISSING")
            self.desks["library"] = intake_service.Desk(root, catalog_only=True, archive_root=archive)
        self.handlers = {}
        for name, desk in self.desks.items():
            desk.token = token
            origin = (lambda item: handoff.studio_origin(self.store, item)) if name == "working" else None
            receipt = matched_source_receipt if name == "working" else None
            self.handlers[name] = intake_service.handler(desk, port=port, studio_origin=origin, source_receipt=receipt)
        self.ai = None
        if "working" in self.desks and store.qwen_model:
            from tools.local_data.ai_acceptance import Manager, Qwen
            client=Qwen(store.qwen_model,store.qwen_digest)
            root=self.desks['working'].root
            if getattr(store,'automation_config',None):
                import json
                from tools.local_data.smart_intake import SmartManager,Packets,BACKUP_UNITS,recorded_reader
                config=json.loads(store.automation_config.read_text())
                if config.get('model') != client.model or config.get('model_digest') != client.digest:
                    raise ValueError('AI_AUTOMATION_MODEL_PIN_MISMATCH')
                builder=Packets(root)
                if config.get('preparation_cache'):
                    from tools.local_data.review_cache import Cache,CachedQwen,CachedPackets
                    cache=Cache(config['preparation_cache']);client=CachedQwen(client.model,client.digest,cache)
                    builder=CachedPackets(builder,client,cache)
                self.ai=SmartManager(root,client,check_volume=store.check_volume,packet_builder=builder,owner_policy=config.get('owner_policy'),
                    owner_policies=[s['sha256'] for s in config.get('additional_owner_policies',[])],
                    recorded_reviews=recorded_reader(config),
                    resolution_status=config.get('resolution_status'),
                    preparation_status=config.get('preparation_status'),backup_units=BACKUP_UNITS,
                    maintenance_file=config['maintenance_directory']+'/phase.json' if config.get('maintenance_directory') else None)
            else:
                self.ai = Manager(root,client,check_volume=store.check_volume)

    def dispatch(self, request, method):
        parsed = urlsplit(request.path)
        if parsed.path.startswith("/api/workspace/research/"):
            from tools.local_data.intake_studio import research
            return research.dispatch(request, method, self.store, parsed)
        if parsed.path.startswith("/api/workspace/acceptance/"):
            from tools.local_data.intake_studio.acceptance import dispatch
            return dispatch(request, method, self.store)
        match = re.fullmatch(r"/api/workspace/(working|library)(/.*)", parsed.path)
        if not match:
            return request.respond(404, {"error": "WORKSPACE_ROUTE_NOT_FOUND"})
        if not request.guard(header="X-KFM-Session"):
            return
        name, suffix = match.groups()
        if name not in self.handlers:
            return request.respond(503, {"error": "WORKSPACE_NOT_CONFIGURED"})
        if suffix.startswith("/ai-review/"):
            return self.ai_request(request,method,name,suffix)
        if method == "POST" and suffix != "/cancel":
            try:
                self.store.check_volume()
            except RuntimeError as error:
                return request.respond(409, {"error": str(error)})
        # Dispatch directly to the existing HTTP handler, with the same request
        # streams and capability. No extra socket, public CORS route or iframe.
        handler = self.handlers[name]
        delegated = handler.__new__(handler)
        delegated.__dict__.update(request.__dict__)
        delegated.path = "/api" + suffix + ("?" + parsed.query if parsed.query else "")
        getattr(delegated, "do_" + method)()
        request.close_connection = delegated.close_connection

    def ai_request(self,request,method,name,suffix):
        if name != "working":
            return request.respond(403,{"error":"AI_WORKING_DATA_ONLY"})
        if self.ai is None:
            return request.respond(200,{"enabled":False,"reason":"Local Qwen review is not configured."}) if method=="GET" and suffix=="/ai-review/status" else request.respond(403,{"error":"AI_NOT_CONFIGURED"})
        from tools.local_data.ai_acceptance import ProviderError
        try:
            if method=="GET" and suffix=="/ai-review/status":
                return request.respond(200,self.ai.status())
            if method!="POST" or suffix not in {"/ai-review/start","/ai-review/pause","/ai-review/resume","/ai-review/cancel"}:
                return request.respond(404,{"error":"AI_ROUTE_NOT_FOUND"})
            if request.headers.get("Origin") != request.server.origin:
                return request.respond(403,{"error":"PRIVATE_REVIEW_ORIGIN_REQUIRED"})
            if request.headers.get("Content-Type")!="application/json" or request.headers.get("Transfer-Encoding"):
                return request.respond(415,{"error":"JSON_REQUIRED"})
            length = int(request.headers.get("Content-Length","0"))
            if not 0<length<=4096: raise ValueError("REQUEST_BYTE_LIMIT")
            request.connection.settimeout(5)
            value = json.loads(request.rfile.read(length))
            if suffix=="/ai-review/start":
                result = self.ai.start(value)
            else:
                if value!={}: raise ValueError("EMPTY_CONTROL_REQUIRED")
                result = self.ai.control(suffix.rsplit("/",1)[-1])
            return request.respond(200,result)
        except ProviderError as error:
            return request.respond(503,{"error":str(error)})
        except sqlite3.Error:
            return request.respond(503,{"error":"AI_WORKING_DATA_BUSY_RETRY"})
        except (ValueError,RuntimeError,OSError) as error:
            code = str(error)
            return request.respond(409 if "BUSY" in code or "RUNNING" in code else 400,
                {"error":code if re.fullmatch(r"[A-Z][A-Z0-9_]{2,90}",code) else "AI_REQUEST_FAILED"})


def page(name):
    _, title, active = ("/research", "Research", "research-nav") if name == "research" else VIEWS[name]
    studio = (APP / "local-web/index.html").read_text()
    sidebar = re.search(r'<aside class="sidebar">.*?</aside>', studio, re.S).group()
    sidebar = sidebar.replace('<span id="count">0</span>', '')
    sidebar = sidebar.replace('nav-item active', 'nav-item').replace(' aria-current="page"', '')
    sidebar = re.sub(r'<a\b[^>]*id="' + active + r'"[^>]*>',
                     lambda m: m[0].replace('class="nav-item"', 'class="nav-item active" aria-current="page"'), sidebar)
    sidebar = sidebar.replace('Connecting to local storage…', 'Private files and catalogs on this PC')
    if name == "research":
        desk = (APP / "local-web/research.html").read_text()
        css = "/workspace/research.css"
        icon = '<link rel="icon" href="/workspace/research-icon.svg" type="image/svg+xml">'
    else:
        desk = (DESK / "index.html").read_text().split('<body>', 1)[1].rsplit('</body>', 1)[0]
        desk = desk.replace('<main>', '<div class="desk-content">').replace('</main>', '</div>')
        desk = desk.replace('src="/desk.js"', 'src="/workspace/desk.js"').replace('src="/reviews.js"', 'src="/workspace/reviews.js"')
        desk = desk.replace('src="/ai-review.js"','src="/workspace/ai-review.js"')
        css = "/workspace/desk.css"
        icon = ""
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>KFM · {title}</title>
<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="{css}">{icon}</head>
<body data-kfm-workspace="{name}"><a class="skip" href="#data-main">Skip to workspace</a>{sidebar}
<main id="data-main" class="data-main"><header class="topbar"><span>WORKSPACE / {title.upper()}</span>
<span class="local-badge" id="workspace-connection">Connecting locally…</span></header>
<div class="data-workspace">{desk}</div></main></body></html>'''


def asset(path):
    files = {"/workspace/desk.js": ("desk.js", "application/javascript"),
             "/workspace/ai-review.js": ("ai-review.js", "application/javascript"),
             "/workspace/reviews.js": ("reviews.js", "application/javascript"),
             "/workspace/desk.css": ("desk.css", "text/css")}
    filename, mime = files[path]
    content = (DESK / filename).read_text()
    if filename.endswith(".js"):
        # Same-origin workspace now requires the HttpOnly account cookie.
        # The standalone Desk keeps its separate token-only implementation.
        content = re.sub(r"credentials\s*:\s*([\"'])omit\1", 'credentials: "same-origin"', content)
    if filename == "desk.css":
        # Scope the mature desk styles so the shared Studio sidebar keeps its
        # layout. The desk's own main is a div inside the shared page main.
        content = re.sub(r"\bbody\b", ":scope", content.replace(":root", ":scope"))
        content = re.sub(r"\bmain\b", ".desk-content", content)
        content = "@scope (.data-workspace) {\n" + content + '''
:scope { --bg:#f5f4ec; --panel:#fffef9; --ink:#19392f; --muted:#5b6a60;
  --line:#d6dbcf; --accent:#173d32; --ok:#2f6f4e; --warn:#9a6512; --bad:#963c2d; }
.bar { padding:24px 0 18px; background:transparent; }
.brand { letter-spacing:normal; font-size:14px; align-items:flex-start; gap:6px; flex:1; min-width:280px; }
.brand strong { font-family:Georgia,serif; font-size:28px; font-weight:normal; }
.toggle { white-space:nowrap; }
h2, h3 { font-family:system-ui,-apple-system,"Segoe UI",sans-serif; }
.cards { grid-template-columns:repeat(5,minmax(0,1fr)); }
.cards.catalog-cards { grid-template-columns:repeat(4,minmax(0,1fr)); }
.cards .wide { grid-column:1/-1; }
.desk-content { padding:20px 0 40px; }
.workspace { grid-template-columns:minmax(280px,5fr) minmax(320px,7fr); }
.map-panel, .list-panel { min-width:0; }
@media(max-width:1250px) { .workspace { grid-template-columns:1fr; } }
@media(max-width:1000px) { .cards,.cards.catalog-cards { grid-template-columns:repeat(2,minmax(0,1fr)); } }
}
.data-main { max-width:none; }
.data-workspace { min-width:0; }
'''
    return content, mime
