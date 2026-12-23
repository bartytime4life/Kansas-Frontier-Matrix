#!/usr/bin/python3
"""Loopback intake review and explicitly configured private Working Data capture."""

from __future__ import annotations
from contextlib import contextmanager
import argparse, hashlib, io, json, mimetypes, os, re, secrets, shutil, sqlite3, stat, subprocess, sys, tempfile, threading, time, uuid, zipfile
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, quote

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parents[2]))
from tools.local_data.intake_studio import handoff  # noqa: E402
from tools.local_data.file_io import hash_regular, read_regular  # noqa: E402
from tools.local_data.intake_studio.large_upload import UploadSessions  # noqa: E402
# Largest evidence file the Studio stores. Files above SINGLE_UPLOAD_BYTES use
# resumable, chunk-verified upload sessions instead of one request body.
MAX_BYTES = 2 * 1024 ** 3
SINGLE_UPLOAD_BYTES = 25 * 1024 * 1024
UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024
STREAM_BLOCK_BYTES = 1024 * 1024
DOMAINS = {
    "hydrology": (
        "water",
        "river",
        "stream",
        "aquifer",
        "groundwater",
        "watershed",
        "flood",
        "usgs",
    ),
    "geology": (
        "geology",
        "geologic",
        "bedrock",
        "limestone",
        "mineral",
        "stratigraphy",
    ),
    "soil": ("soil", "ssurgo", "erosion", "clay"),
    "agriculture": ("agriculture", "crop", "farm", "wheat", "irrigation"),
    "flora": ("flora", "plant", "botanical", "vegetation"),
    "fauna": ("fauna", "wildlife", "bird", "animal"),
    "habitat": ("habitat", "ecosystem", "wetland", "prairie"),
    "atmosphere": ("weather", "atmosphere", "rainfall", "temperature", "climate"),
    "hazards": ("hazard", "tornado", "earthquake", "wildfire", "disaster"),
    "archaeology": ("archaeology", "archaeological", "artifact", "burial"),
    "people-dna-land": ("genealogy", "census", "ancestry", "dna", "landowner"),
    "roads-rail-trade": ("railroad", "railway", "highway", "transportation", "trade"),
    "settlements-infrastructure": (
        "settlement",
        "infrastructure",
        "municipal",
        "building",
        "town",
    ),
}
SURFACES = [
    "Reference library",
    "Map evidence attachment",
    "Dataset source documentation",
    "Historical timeline",
    "Story / interpretive context",
    "Unassigned",
]
RIGHTS = [
    "Unknown",
    "Owned by me",
    "Permission documented",
    "Public domain",
    "Restricted",
]
SENSITIVITY = [
    "Unknown",
    "Public",
    "Private / personal",
    "Sensitive location / cultural",
]
DECISIONS = ["Needs review", "Ready for integration review", "Keep quarantined"]
REVIEW_FIELDS = [
    "title",
    "source",
    "rights",
    "sensitivity",
    "domain",
    "surface",
    "description",
    "location",
    "observedAt",
    "reviewer",
    "decision",
]


def source_fingerprint():
    """Identity of executable/client bytes, independent of Git or installation path."""
    digest = hashlib.sha256()
    # Include the combined workspace and its local-data dependencies. Otherwise
    # a launcher could reuse an older Qwen implementation with the same identity.
    files = set(APP.parent.glob("*.py")) | set(APP.glob("*.py")) | set(APP.glob("*.sh"))
    for directory in (APP / "local-web", APP.parent / "intake_desk"):
        files.update(path for path in directory.iterdir() if path.suffix in {".html", ".js", ".css"})
    for path in sorted(files, key=lambda path:path.relative_to(APP.parent).as_posix()):
        digest.update(path.relative_to(APP.parent).as_posix().encode() + b"\0")
        digest.update(path.read_bytes())
        digest.update(b"\0")
    return digest.hexdigest()


def now():
    return datetime.now(timezone.utc).isoformat()


def suggest(text, description=""):
    combined = (text + "\n" + description)[:300000]
    out = []
    for domain, words in DOMAINS.items():
        evidence = []
        for word in words:
            m = re.search(r"\b" + re.escape(word) + r"\b", combined, re.I)
            if m:
                evidence.append(
                    {
                        "term": word,
                        "excerpt": combined[
                            max(0, m.start() - 60) : m.end() + 100
                        ].replace("\n", " "),
                    }
                )
        if evidence:
            out.append(
                {
                    "domain": domain,
                    "surface": "Reference library",
                    "score": len(evidence),
                    "evidence": evidence[:4],
                    "reason": "Rule-based topic suggestion from matched text, not a verified classification or automatic integration.",
                }
            )
    return sorted(out, key=lambda x: (-x["score"], x["domain"]))[:4]


def flags_for(text):
    rules = [
        (
            r"\b(burial|archaeolog\w*|sacred|tribal|indigenous)\b",
            "Possible cultural or archaeological sensitivity. Review rights and exact-location disclosure.",
        ),
        (
            r"\b(dna|social security|patient|payroll|paycheck|birth date|medical)\b",
            "Possible personal information. Keep private until reviewed.",
        ),
        (
            r"\b(endangered|rare species|nesting site)\b",
            "Possible sensitive species location. Consider generalization.",
        ),
        (
            r"\b(substation|pipeline|critical infrastructure)\b",
            "Possible infrastructure sensitivity. Review precision and access.",
        ),
    ]
    return [reason for pattern, reason in rules if re.search(pattern, text, re.I)]


def retain_sensitivity(record):
    """Conservative read projection; never rewrite stored history or objects.

    Earlier studio versions could erase description flags. Recover those holds
    from saved review context, including the previousReview snapshots. This
    desk has no clearance authority: editing text or selecting Public cannot
    remove a recorded flag. A separate governed process must handle clearance.
    """
    flags = list(record["analysis"]["flags"])
    flags += flags_for(record["review"]["description"])
    for event in record["history"]:
        flags += event.get("sensitivityFlags", [])
        for key in ("previousReview", "review"):
            flags += flags_for(event.get(key, {}).get("description", ""))
    record["analysis"]["flags"] = list(dict.fromkeys(flags))
    if flags and record["review"]["decision"] == "Ready for integration review":
        # A legacy ready label cannot override a recovered restriction. Reads
        # remain side-effect free; the next explicit save persists this hold.
        record["review"]["decision"] = "Needs review"
    return record


def signature(raw):
    if raw.startswith(b"%PDF-"):
        return "application/pdf"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    if raw[:4] in (b"II*\x00", b"MM\x00*"):
        return "image/tiff"
    raise ValueError("Unsupported file content. Choose a PDF, JPEG, PNG, WebP or TIFF.")


def clean_name(name):
    return re.sub(r"[\x00-\x1f\x7f\\/]", "_", name)[:180].strip(" .") or "uploaded-file"


def integration(review):
    return {
        "state": "QUARANTINED_REVIEW_ONLY",
        "logicalOwner": "data/",
        "proposedLane": "Capture into existing KFM quarantine through the reviewed local-data intake workflow; WORK staging only after its checks.",
        "domain": review["domain"],
        "surface": review["surface"],
        "publicUse": "No publication; owner review required",
        "basis": [
            "docs/doctrine/directory-rules.md via accepted ADR-0029",
            "docs/runbooks/raw-data-intake.md",
            "Domain lane inventory is PROPOSED, not an adopted new registry.",
        ],
    }


class Store:
    def __init__(self, root, runtime, *, kfm_root=None, pipeline_lock=None, store_check=None, working_connection=None,
                 library_root=None, archive_root=None, raster_python=None, inbox=None, qwen_model=None, qwen_digest=None, automation_config=None):
        self.root = Path(root).expanduser().resolve()
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        os.chmod(self.root, 0o700)
        self.objects = self.root / "objects"
        self.objects.mkdir(exist_ok=True, mode=0o700)
        self.runtime = Path(runtime).expanduser().resolve()
        self.kfm_root = Path(kfm_root) if kfm_root else None
        self.pipeline_lock = Path(pipeline_lock) if pipeline_lock else None
        self.store_check = Path(store_check) if store_check else None
        self.working_connection = Path(working_connection) if working_connection else None
        self.library_root = Path(library_root) if library_root else None
        self.archive_root = Path(archive_root) if archive_root else None
        self.raster_python = Path(raster_python) if raster_python else None
        self.inbox = Path(inbox) if inbox else None
        self.qwen_model, self.qwen_digest = qwen_model, qwen_digest
        self.automation_config=Path(automation_config).resolve() if automation_config else None
        self.lock = threading.RLock()
        self.extract_lock = threading.Lock()
        self.uploads = UploadSessions(self.root, max_bytes=MAX_BYTES, chunk_bytes=UPLOAD_CHUNK_BYTES,
                                      check_head=signature)
        with self.db() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, data TEXT NOT NULL)"
            )

    @contextmanager
    def db(self):
        db = sqlite3.connect(self.root / "intake.sqlite", timeout=10)
        try:
            db.execute("PRAGMA journal_mode=WAL")
            with db:
                yield db
        finally:
            db.close()

    def _load_record(self, id):
        with self.db() as db:
            row = db.execute("SELECT data FROM files WHERE id=?", (id,)).fetchone()
        if not row:
            raise KeyError("File not found.")
        return json.loads(row[0])

    def get(self, id):
        return retain_sensitivity(self._load_record(id))

    def list(self):
        with self.db() as db:
            return [
                retain_sensitivity(json.loads(r[0]))
                for r in db.execute("SELECT data FROM files ORDER BY rowid DESC")
            ]

    def save(self, record):
        with self.db() as db:
            db.execute(
                "INSERT OR REPLACE INTO files VALUES(?,?)",
                (record["id"], json.dumps(record, ensure_ascii=False)),
            )

    @contextmanager
    def open_original(self, record):
        """Yield the original, verified in full and rewound; never silently repair.

        The same descriptor is hashed and then read, so callers stream exactly
        the bytes that passed the check without holding them in memory.
        """
        path = self.objects / record["sha256"] / "original"
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        except OSError as error:
            raise ValueError("Original integrity check failed. Read refused.") from error
        with os.fdopen(fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode):
                raise ValueError("Original integrity check failed. Read refused.")
            digest = hashlib.sha256()
            count = 0
            try:
                while count <= MAX_BYTES:
                    block = stream.read(STREAM_BLOCK_BYTES)
                    if not block:
                        break
                    count += len(block)
                    digest.update(block)
            except OSError as error:
                raise ValueError("Original integrity check failed. Read refused.") from error
            if count != record["size"] or digest.hexdigest() != record["sha256"]:
                raise ValueError(
                    "Original integrity check failed. Read refused; preserve the inbox for recovery."
                )
            stream.seek(0)
            yield stream

    def verify_original(self, record):
        with self.open_original(record):
            pass

    def original_bytes(self, record):
        """Return the exact bytes verified for this record; never silently repair."""
        with self.open_original(record) as stream:
            return stream.read(record["size"])

    def capabilities(self):
        sandbox = all(Path(p).is_file() for p in ("/usr/bin/bwrap", "/usr/bin/prlimit"))
        pillow = (
            subprocess.run(
                ["/usr/bin/python3", "-c", "import PIL"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            ).returncode
            == 0
        )
        ocr = (self.runtime / "root/usr/bin/tesseract").is_file()
        pdf = all(
            Path("/usr/bin", p).is_file() for p in ("pdfinfo", "pdftoppm", "pdftotext")
        )
        return {
            "pdf": sandbox and pillow and ocr and pdf,
            "ocr": sandbox and pillow and ocr,
            "images": sandbox and pillow and ocr,
            "sandbox": sandbox,
            "pillow": pillow,
            "ocrRuntime": ocr,
            "pdfTools": pdf,
            "note": "Dependency presence only; successful extraction is verified per file.",
        }

    def ingest(self, name, body):
        if not 0 < len(body) <= MAX_BYTES:
            raise ValueError("File must contain 1 byte to 2 GiB.")
        signature(body[:20])
        fd, staged = tempfile.mkstemp(prefix="upload-", dir=self.root)
        with os.fdopen(fd, "wb") as stream:
            stream.write(body)
        return self.ingest_file(name, Path(staged))

    def ingest_upload(self, upload_id, *, owner):
        staged, name = self.uploads.take(upload_id, owner=owner)
        return self.ingest_file(name, staged)

    def ingest_file(self, name, staged):
        """Ingest a staged regular file inside this Store's root; the file is consumed."""
        try:
            with open(staged, "rb") as stream:
                mime = signature(stream.read(20))
            digest, size = hash_regular(staged, MAX_BYTES)
            if size < 1:
                raise ValueError("File must contain 1 byte to 2 GiB.")
            return self._ingest_staged(name, staged, mime, digest, size)
        finally:
            if os.path.lexists(staged):
                os.unlink(staged)

    def _ingest_staged(self, name, staged, mime, digest, size):
        dest = self.objects / digest
        with self.extract_lock:
            duplicate = dest.exists()
            if duplicate:
                self.verify_original({"sha256": digest, "size": size})
            if not duplicate:
                work = Path(tempfile.mkdtemp(prefix="extract-", dir=self.root))
                try:
                    os.replace(staged, work / "original")
                    cmd = [
                        "/usr/bin/prlimit",
                        "--as=1610612736",
                        "--cpu=90",
                        "--fsize=67108864",
                        "--",
                        "/usr/bin/bwrap",
                        "--die-with-parent",
                        "--unshare-all",
                        "--new-session",
                        "--cap-drop",
                        "ALL",
                        "--ro-bind",
                        "/usr",
                        "/usr",
                        "--symlink",
                        "usr/lib",
                        "/lib",
                        "--symlink",
                        "usr/lib64",
                        "/lib64",
                        "--proc",
                        "/proc",
                        "--dev",
                        "/dev",
                        "--tmpfs",
                        "/tmp",
                        "--dir",
                        "/etc",
                        "--ro-bind",
                        str(APP / "intake_worker.py"),
                        "/worker.py",
                        "--ro-bind",
                        str(self.runtime / "root"),
                        "/ocr",
                        "--bind",
                        str(work),
                        "/work",
                        "--ro-bind",
                        str(work / "original"),
                        "/work/original",
                        "--chdir",
                        "/work",
                        "--clearenv",
                        "--setenv",
                        "PATH",
                        "/usr/bin:/bin",
                        "--setenv",
                        "LANG",
                        "C.UTF-8",
                        "/usr/bin/python3",
                        "/worker.py",
                    ]
                    try:
                        p = subprocess.run(
                            cmd,
                            stdin=subprocess.DEVNULL,
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.PIPE,
                            timeout=100,
                        )
                        if p.returncode or not (work / "analysis.json").is_file():
                            raise ValueError("Sandbox extraction did not complete.")
                        analysis = json.loads((work / "analysis.json").read_text())
                    except Exception:
                        analysis = {
                            "status": "Failed",
                            "method": "Sandboxed extraction unavailable",
                            "pages": None,
                            "text": "",
                            "metadata": {},
                            "textTruncated": False,
                            "warnings": [
                                "Local extraction failed or exceeded its limit. Original retained; manual review is available."
                            ],
                            "suggestions": [],
                            "flags": [],
                        }
                    analysis["suggestions"] = suggest(analysis["text"])
                    analysis["flags"] += flags_for(analysis["text"])
                    (work / "analysis.json").write_text(json.dumps(analysis))
                    for child in work.iterdir():
                        if child.name not in (
                            "original",
                            "analysis.json",
                            "preview.png",
                        ):
                            child.unlink()
                    work.rename(dest)
                finally:
                    if work.exists():
                        shutil.rmtree(work)
            analysis = json.loads((dest / "analysis.json").read_text())
        name = clean_name(name)
        at = now()
        review = {
            "title": Path(name).stem,
            "source": "",
            "rights": "Unknown",
            "sensitivity": "Unknown",
            "domain": "Unassigned",
            "surface": "Unassigned",
            "description": "",
            "location": "",
            "observedAt": "",
            "reviewer": "",
            "decision": "Needs review",
        }
        record = {
            "id": uuid.uuid4().hex,
            "version": 1,
            "name": name,
            "mime": mime,
            "size": size,
            "sha256": digest,
            "uploadedAt": at,
            "analysis": analysis,
            "preview": (dest / "preview.png").exists(),
            "review": review,
            "history": [
                {
                    "at": at,
                    "action": "Uploaded into private local review inbox; no KFM admission",
                    "version": 1,
                }
            ],
            "occurrences": [{"at": at, "name": name}],
            "integration": integration(review),
        }
        self.save(record)
        return record, duplicate

    def review(self, id, value):
        with self.lock:
            record = self._load_record(id)
            old = dict(record["review"])
            retain_sensitivity(record)
            if value.get("version") != record["version"]:
                raise RuntimeError("This record changed. Reload it before saving.")
            if set(value) - set(REVIEW_FIELDS) - {"version"}:
                raise ValueError("Unexpected review field.")
            for key in REVIEW_FIELDS:
                if not isinstance(value.get(key), str) or len(value[key]) > 10000:
                    raise ValueError(
                        "Review fields must be text, at most 10,000 characters."
                    )
            r = {key: value[key].strip() for key in REVIEW_FIELDS}
            if (
                r["rights"] not in RIGHTS
                or r["sensitivity"] not in SENSITIVITY
                or r["domain"] not in [*DOMAINS, "Unassigned"]
                or r["surface"] not in SURFACES
                or r["decision"] not in DECISIONS
            ):
                raise ValueError("Invalid review selection.")
            if r["decision"] == "Ready for integration review":
                if (
                    not all(r[k] for k in ("title", "source", "reviewer"))
                    or r["rights"] in ("Unknown", "Restricted")
                    or r["sensitivity"] != "Public"
                    or r["domain"] == "Unassigned"
                    or r["surface"] == "Unassigned"
                ):
                    raise ValueError(
                        "Choose a destination, supply source and reviewer, document usable rights, and confirm Public sensitivity; otherwise keep the file in review."
                    )
                if record["analysis"]["status"] == "Failed":
                    raise ValueError(
                        "Extraction failed. Keep this file quarantined and resolve the parsing failure before preparing integration review."
                    )
                if record["analysis"]["flags"]:
                    raise ValueError(
                        "Sensitivity flags require a separate governed review. Export the held package; this desk cannot clear those flags."
                    )
            changed = any(
                r[k] != record["review"][k]
                for k in REVIEW_FIELDS
                if k not in ("decision", "reviewer")
            )
            if (
                changed
                and record["review"]["decision"] == "Ready for integration review"
            ):
                r["decision"] = "Needs review"
            record["version"] += 1
            record["review"] = r
            # Raw extraction stays immutable; operator description can add explicit suggestion context.
            record["analysis"]["suggestions"] = suggest(
                record["analysis"]["text"], r["description"]
            )
            original = json.loads(
                (self.objects / record["sha256"] / "analysis.json").read_text()
            )
            record["analysis"]["flags"] = list(
                dict.fromkeys(
                    original["flags"]
                    + record["analysis"]["flags"]
                    + flags_for(r["description"])
                )
            )
            if (
                record["analysis"]["flags"]
                and r["decision"] == "Ready for integration review"
            ):
                r["decision"] = "Needs review"
            record["integration"] = integration(r)
            record["history"].append(
                {
                    "at": now(),
                    "action": "Review saved; publication hold retained",
                    "version": record["version"],
                    "previousReview": old,
                    "review": dict(r),
                    "sensitivityFlags": list(record["analysis"]["flags"]),
                }
            )
            self.save(record)
            return record

    def send(self, id, value):
        with self.lock:
            if not self.kfm_root:
                raise ValueError("Working Data is not configured on this Studio. Ask the operator to connect it.")
            if not isinstance(value, dict) or set(value) != {"version"} or type(value["version"]) is not int:
                raise ValueError("Send requires the saved review revision.")
            record = self.get(id)
            previous = record.get("transfer")
            already = bool(previous and record["integration"].get("state") == "CAPTURED_IN_WORKING_DATA")
            versions = {record["version"], previous["reviewVersion"]} if already else {record["version"]}
            if value["version"] not in versions:
                raise RuntimeError("This record changed. Reload and review the saved revision before sending.")
            r = record["review"]
            if (r["decision"] != "Ready for integration review" or not all(r[k] for k in ("title", "source", "reviewer"))
                    or r["rights"] in ("Unknown", "Restricted") or r["sensitivity"] != "Public"
                    or r["domain"] not in DOMAINS or r["surface"] not in SURFACES[:-1]
                    or record["analysis"]["status"] == "Failed" or record["analysis"]["flags"]):
                raise ValueError("Save a ready review with usable rights, Public sensitivity, a source, reviewer and destination before sending.")
            digest, _ = hash_regular(self.objects / record["sha256"] / "original", MAX_BYTES, expected_size=record["size"])
            if digest != record["sha256"]:
                raise ValueError("Original integrity check failed. Send refused.")
            self.check_volume()
            if already:
                # Check the stored capture as well as the Studio original on retry.
                manifest = json.loads(read_regular(self.kfm_root / previous["manifestPath"], handoff.MAX_REVIEW_BYTES))
                from tools.local_data import manage, intake
                args = manage.parser().parse_args(["verify", "--root", str(self.kfm_root), "--manifest", "unused"])
                manifest = manage.validate_manifest(manifest, args)
                handoff.validate_root(manage.external_root(str(self.kfm_root)))
                manage.inspect_objects(self.kfm_root, manifest, None, args)
                manage.check_snapshots(self.kfm_root, manifest, required=True)
                intake.get_item(self.kfm_root, previous["itemId"])
                return record, True
            try:
                transfer = handoff.capture(self, record)
            except ValueError as error:
                if str(error) in {"INTAKE_BUSY", "STORE_LOCKED"}:
                    raise RuntimeError("Working Data is busy. Try Send to KFM again when its current job finishes.") from None
                raise
            record["version"] += 1
            record["transfer"] = transfer
            record["integration"] = {**integration(r), "state": transfer["state"], "itemId": transfer["itemId"],
                                     "proposedLane": "Captured privately in Working Data; public integration remains a proposal."}
            record["history"].append({"at": now(), "action": "Sent to KFM Working Data; publication hold retained",
                                      "version": record["version"], "transfer": transfer})
            self.save(record)
            return record, False

    def check_volume(self):
        if self.store_check:
            try:
                subprocess.run(["/usr/bin/python3", str(self.store_check)], check=True,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15)
            except (OSError, subprocess.SubprocessError):
                raise RuntimeError("The KFM data volume is unavailable. Reconnect it before continuing.") from None

    def working_url(self, item_id=None):
        if self.kfm_root:
            suffix = "?item=" + item_id if isinstance(item_id, str) and re.fullmatch(r"[a-f0-9]{32}", item_id) else ""
            return "/working-data" + suffix
        if self.working_connection:
            try:
                url = json.loads(read_regular(self.working_connection, 4096))["url"]
                match = re.fullmatch(r"http://127\.0\.0\.1:([0-9]{4,5})/#kfm-intake=[A-Za-z0-9_-]+", url) if isinstance(url, str) else None
                if match and 1024 <= int(match[1]) <= 65535:
                    return url
            except (OSError, ValueError, KeyError):
                pass
        return None

    def export(self, id):
        out = io.BytesIO()
        self.export_to(id, out)
        return out.getvalue()

    def export_to(self, id, out):
        """Write the held review package as a ZIP to a binary file object."""
        record = self.get(id)
        obj = self.objects / record["sha256"]
        content = {
            "kind": "KFM_LOCAL_INTAKE_REVIEW_PROPOSAL",
            "schemaVersion": 1,
            "exportedAt": now(),
            "authority": {
                "sourceAdmission": False,
                "promotion": False,
                "publication": False,
            },
            "record": record,
            "nextStep": "Review this package with the existing tools/local_data intake workflow. No source admission or release has occurred.",
        }
        original_name = "original/" + record["name"]
        with self.open_original(record) as original, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
            items = {
                "review-proposal.json": json.dumps(
                    content, indent=2, ensure_ascii=False
                ).encode(),
                "extracted-text.txt": record["analysis"]["text"].encode(),
                original_name: None,
                "README.txt": b"PRIVATE HELD REVIEW PACKAGE. Original preserved. OCR is derivative, not root truth. No admission, promotion, publication or public website change. Use existing KFM local-data review and capture workflow.",
            }
            if (obj / "preview.png").exists():
                items["preview.png"] = (obj / "preview.png").read_bytes()
            checksums = {}
            for name, b in items.items():
                if b is not None:
                    z.writestr(name, b)
                    checksums[name] = hashlib.sha256(b).hexdigest()
                    continue
                # The original is streamed from the verified descriptor. Large
                # originals are stored, not recompressed; file_size selects zip64.
                info = zipfile.ZipInfo(name, date_time=time.gmtime()[:6])
                info.compress_type = (zipfile.ZIP_DEFLATED if record["size"] <= SINGLE_UPLOAD_BYTES
                                      else zipfile.ZIP_STORED)
                info.file_size = record["size"]
                with z.open(info, "w") as target:
                    shutil.copyfileobj(original, target, STREAM_BLOCK_BYTES)
                checksums[name] = record["sha256"]
            z.writestr("checksums.json", json.dumps(checksums, indent=2))


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port, store):
        self.store = store
        self.source_fingerprint = source_fingerprint()
        self.token = secrets.token_urlsafe(32)
        super().__init__(("127.0.0.1", port), Handler)
        self.origin = f"http://127.0.0.1:{self.server_port}"
        from tools.local_data.intake_studio.workspace import Workspace
        self.workspace = Workspace(store, self.server_port, self.token)


class Handler(BaseHTTPRequestHandler):
    server_version = "KFM-Local-Intake/1"

    def log_message(self, *args):
        pass

    def respond(self, code, body, kind="application/json", attachment=None):
        kind = (kind or "application/octet-stream").replace("\r", "").replace("\n", "")
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        if isinstance(body, str):
            body = body.encode()
        if not isinstance(kind, str):
            kind = str(kind)
        kind = kind.replace("\r", "").replace("\n", "").replace("\x00", "").strip()
        if not kind:
            kind = "application/octet-stream"
        self._send_headers(code, kind, len(body), attachment)
        self.wfile.write(body)

    def respond_stream(self, code, reader, length, kind, attachment=None):
        """Send exactly `length` bytes from a binary reader without buffering them."""
        self._send_headers(code, kind, length, attachment)
        remaining = length
        try:
            while remaining:
                block = reader.read(min(STREAM_BLOCK_BYTES, remaining))
                if not block:
                    break
                self.wfile.write(block)
                remaining -= len(block)
        except (BrokenPipeError, ConnectionResetError):
            pass
        if remaining:
            # Headers are already sent: end the connection so the client sees
            # a short body instead of a second response.
            self.close_connection = True

    def _send_headers(self, code, kind, length, attachment):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Permissions-Policy", "camera=(self), microphone=(), geolocation=()"
        )
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; media-src 'self' blob:; font-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        )
        if attachment:
            raw_attachment = re.sub(r"[\r\n\x00-\x1f\x7f]+", "", str(attachment)).strip()
            if not raw_attachment:
                raw_attachment = "download"
            # Safe ASCII fallback for legacy filename parameter (quoted-string safe).
            fallback_attachment = re.sub(r'[^A-Za-z0-9._-]+', "_", raw_attachment).strip("._-")
            if not fallback_attachment:
                fallback_attachment = "download"
            # RFC 5987 encoding for full-fidelity UTF-8 filename.
            encoded_attachment = quote(raw_attachment, safe="")
            content_disposition = (
                f'attachment; filename="{fallback_attachment}"; filename*=UTF-8\'\'{encoded_attachment}'
            )
            # Final sink hardening: remove anything outside visible ASCII.
            # Guarantees no CR/LF/control-char header injection at write time.
            content_disposition = re.sub(r"[^\x20-\x7e]+", "", content_disposition).strip()
            self.send_header("Content-Disposition", content_disposition)
        self.end_headers()

    def guard(self, token=True, header="X-KFM-Token"):
        if self.headers.get("Host") != self.server.origin[7:]:
            self.respond(403, {"error": "Exact loopback address required."})
            return False
        if self.headers.get("Origin") not in (
            None,
            self.server.origin,
        ) or self.headers.get("Sec-Fetch-Site") not in (None, "same-origin", "none"):
            self.respond(403, {"error": "Same-origin local access required."})
            return False
        if token and not secrets.compare_digest(
            self.headers.get(header, ""), self.server.token
        ):
            self.respond(
                403, {"error": "Session expired. Refresh this local workspace."}
            )
            return False
        return True

    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith("/api/workspace/"):
            return self.server.workspace.dispatch(self, "GET")
        if not self.guard(token=path.startswith("/api/") and path != "/api/session"):
            return
        try:
            if path == "/api/session":
                return self.respond(
                    200,
                    {
                        "app": "kfm-local-intake-studio",
                        "sourceFingerprint": self.server.source_fingerprint,
                        "token": self.server.token,
                        "storagePath": str(self.server.store.root),
                        "sendToKfmAvailable": self.server.store.kfm_root is not None,
                        "workspaceViews": list(self.server.workspace.desks),
                        "maxBytes": MAX_BYTES,
                        "singleUploadBytes": SINGLE_UPLOAD_BYTES,
                        "uploadChunkBytes": UPLOAD_CHUNK_BYTES,
                        "capabilities": self.server.store.capabilities(),
                        "authority": {
                            "publication": False,
                            "sourceAdmission": False,
                            "productionData": False,
                        },
                    },
                )
            if path == "/api/files":
                return self.respond(200, {"files": self.server.store.list()})
            if path == "/api/working-data":
                return self.respond(200, {"url": self.server.store.working_url()})
            m = re.fullmatch(r"/api/uploads/([a-f0-9]{32})", path)
            if m:
                return self.respond(200, {"upload": self.server.store.uploads.status(
                    m[1], owner=self.headers.get("X-KFM-Principal", ""))})
            if path in ("/working-data", "/library", "/research"):
                from tools.local_data.intake_studio.workspace import page
                view = {"/working-data": "working", "/library": "library", "/research": "research"}[path]
                return self.respond(200, page(view), "text/html")
            if path in ("/workspace/research.js", "/workspace/research.css", "/workspace/research-icon.svg"):
                from tools.local_data.intake_studio.research import ASSETS
                name, mime = ASSETS[path]
                return self.respond(200, (APP / "local-web" / name).read_bytes(), mime)
            if path in ("/workspace/desk.js", "/workspace/reviews.js", "/workspace/ai-review.js", "/workspace/desk.css"):
                from tools.local_data.intake_studio.workspace import asset
                content, mime = asset(path)
                return self.respond(200, content, mime)
            m = re.fullmatch(
                r"/api/files/([a-f0-9]{32})(?:/(preview|original|export))?", path
            )
            if m:
                record = self.server.store.get(m[1])
                obj = self.server.store.objects / record["sha256"]
                if not m[2]:
                    return self.respond(200, {"file": record})
                if m[2] == "export":
                    safe_id = m[1] if re.fullmatch(r"[a-f0-9]{32}", m[1]) else "00000000000000000000000000000000"
                    with tempfile.TemporaryFile(dir=self.server.store.root) as package:
                        self.server.store.export_to(safe_id, package)
                        length = package.tell()
                        package.seek(0)
                        return self.respond_stream(
                            200, package, length, "application/zip",
                            "kfm-held-review-" + safe_id[:8] + ".zip",
                        )
                if m[2] == "preview":
                    return self.respond(
                        200, (obj / "preview.png").read_bytes(), "image/png"
                    )
                ext = {
                    "application/pdf": "pdf",
                    "image/png": "png",
                    "image/jpeg": "jpg",
                    "image/webp": "webp",
                    "image/tiff": "tiff",
                }[record["mime"]]
                with self.server.store.open_original(record) as original:
                    return self.respond_stream(
                        200, original, record["size"], "application/octet-stream",
                        "original-" + m[1][:8] + "." + ext,
                    )
            # Static assets are explicit; user-supplied files are never served as executable content.
            if path in ("/", "/index.html", "/app.js", "/style.css"):
                file = APP / "local-web" / ("index.html" if path == "/" else path[1:])
            else:
                raise KeyError()
            if not file.is_file() or file.is_symlink():
                raise KeyError()
            kind = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
            return self.respond(200, file.read_bytes(), kind)
        except (KeyError, FileNotFoundError):
            self.respond(404, {"error": "Not found."})
        except ValueError as e:
            self.respond(400, {"error": str(e)})
        except Exception:
            self.respond(
                500, {"error": "Local read failed. Original files remain preserved."}
            )

    def do_POST(self):
        if urlsplit(self.path).path.startswith("/api/workspace/"):
            return self.server.workspace.dispatch(self, "POST")
        if not self.guard():
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            path = urlsplit(self.path)
            chunk = re.fullmatch(r"/api/uploads/([a-f0-9]{32})/chunk", path.path)
            maximum = (SINGLE_UPLOAD_BYTES if path.path == "/api/upload"
                       else UPLOAD_CHUNK_BYTES if chunk else 150000)
            if not 0 < length <= maximum:
                return self.respond(
                    413,
                    {
                        "error": "Request is empty or too large. Files over 25 MB upload in parts."
                    },
                )
            self.connection.settimeout(30)
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError("Upload interrupted. Choose the file again.")
            if path.path == "/api/upload":
                name = parse_qs(path.query).get("name", ["uploaded-file"])[0]
                record, duplicate = self.server.store.ingest(name, body)
                return self.respond(201, {"file": record, "duplicate": duplicate})
            uploads = self.server.store.uploads
            # Set by the account gateway from the signed-in session, never by the client.
            owner = self.headers.get("X-KFM-Principal", "")
            if path.path == "/api/uploads":
                value = json.loads(body)
                if not isinstance(value, dict) or set(value) != {"name", "size"}:
                    raise ValueError("Start an upload with its name and size.")
                return self.respond(201, {"upload": uploads.create(value["name"], value["size"], owner=owner)})
            if chunk:
                offset = parse_qs(path.query).get("offset", [""])
                if len(offset) != 1 or not re.fullmatch(r"[0-9]{1,10}", offset[0]):
                    raise ValueError("Upload part needs one numeric offset.")
                return self.respond(200, {"upload": uploads.append(
                    chunk[1], int(offset[0]), body, self.headers.get("X-KFM-Chunk-SHA256", ""), owner=owner)})
            m = re.fullmatch(r"/api/uploads/([a-f0-9]{32})/(complete|cancel)", path.path)
            if m and m[2] == "complete":
                record, duplicate = self.server.store.ingest_upload(m[1], owner=owner)
                return self.respond(201, {"file": record, "duplicate": duplicate})
            if m:
                uploads.cancel(m[1], owner=owner)
                return self.respond(200, {"cancelled": True})
            m = re.fullmatch(r"/api/files/([a-f0-9]{32})/send", path.path)
            if m:
                record, already = self.server.store.send(m[1], json.loads(body))
                return self.respond(200, {"file": record, "alreadySent": already,
                                          "workingDataUrl": self.server.store.working_url(record["transfer"]["itemId"])})
            m = re.fullmatch(r"/api/files/([a-f0-9]{32})/review", path.path)
            if m:
                value = json.loads(body)
                if not isinstance(value, dict):
                    raise ValueError("Invalid review.")
                return self.respond(
                    200, {"file": self.server.store.review(m[1], value)}
                )
            self.respond(404, {"error": "Unknown action."})
        except RuntimeError as e:
            self.respond(409, {"error": str(e)})
        except (ValueError, KeyError) as e:
            self.respond(400, {"error": str(e)})
        except Exception:
            self.respond(
                500,
                {
                    "error": "Local operation did not finish. Original files remain preserved. Reload and retry safely."
                },
            )


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8776)
    parser.add_argument(
        "--store", default=str(Path.home() / ".local/share/kfm-intake-studio")
    )
    parser.add_argument(
        "--runtime", default=str(Path.home() / ".local/share/kfm-intake-runtime")
    )
    parser.add_argument("--kfm-root", type=Path, help="explicit initialized private Working Data store")
    parser.add_argument("--pipeline-lock", type=Path, help="shared local pipeline flock file")
    parser.add_argument("--store-check", type=Path, help="trusted Python volume-identity check run before each send")
    parser.add_argument("--working-connection", type=Path, help="private Working Data connection JSON for the success link")
    parser.add_argument("--library-root", type=Path, help="private immutable imported catalog shown inside Studio")
    parser.add_argument("--archive-root", type=Path, help="original archive for Library file locators")
    parser.add_argument("--raster-python", type=Path, help="trusted spatial preview Python for Working Data")
    parser.add_argument("--inbox", type=Path, help="existing read-only downloads inbox for Working Data")
    parser.add_argument("--qwen-model", help="installed local Qwen model used for admin smart acceptance")
    parser.add_argument("--qwen-digest", help="exact installed Ollama model digest; required with --qwen-model")
    parser.add_argument("--automation-config", type=Path, help="trusted local review automation configuration")
    a = parser.parse_args()
    if bool(a.qwen_model) != bool(a.qwen_digest):
        parser.error("--qwen-model and --qwen-digest must be supplied together")
    if a.automation_config and not (a.qwen_model and a.kfm_root and a.store_check):
        parser.error("--automation-config requires pinned Qwen, Working Data and the volume guard")
    store = Store(a.store, a.runtime, kfm_root=a.kfm_root, pipeline_lock=a.pipeline_lock,
                  store_check=a.store_check, working_connection=a.working_connection,
                  library_root=a.library_root, archive_root=a.archive_root, raster_python=a.raster_python, inbox=a.inbox,
                  qwen_model=a.qwen_model, qwen_digest=a.qwen_digest, automation_config=a.automation_config)
    server = Server(a.port, store)
    print(f"KFM Local Intake: {server.origin}", flush=True)
    print(f"Private inbox: {store.root}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
