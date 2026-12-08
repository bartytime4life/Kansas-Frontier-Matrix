"""Unwired POSIX candidate for explicitly selected evidence checks.

No HTTP route, scheduler, model or shell entry point. The future supervisor
must own exact authorization, mount qualification and native writer exclusion.
"""
from contextlib import contextmanager, ExitStack
from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import re
import stat
import time
from types import SimpleNamespace

from tools.local_data import manage
from tools.local_data.intake_studio import handoff, integrity_contract, intake_evidence

MIB = 1 << 20
DEFAULT_PAYLOAD = 512 * MIB
MAX_PAYLOAD = 4 << 30
MAX_METADATA = 64 * MIB
MAX_FILE = handoff.MAX_BYTES


class Refused(RuntimeError):
    """Stable candidate failure code; never contains private filesystem paths."""


@dataclass(frozen=True)
class Selection:
    file_id: str
    sha256: str
    revision: int
    scope: str
    review_sha256: str | None = None

    def __post_init__(self):
        if (not isinstance(self.file_id, str) or not re.fullmatch(r"[a-f0-9]{32}", self.file_id)
                or not isinstance(self.sha256, str) or not re.fullmatch(r"[a-f0-9]{64}", self.sha256)
                or type(self.revision) is not int or not 1 <= self.revision <= 9999999999
                or self.scope not in integrity_contract.SCOPES
                or (self.scope == "original" and self.review_sha256 is not None)
                or (self.scope != "original" and (not isinstance(self.review_sha256, str)
                    or not re.fullmatch(r"[a-f0-9]{64}", self.review_sha256)))):
            raise Refused("SELECTION_INVALID")


def plan(selection, size, payload_limit=DEFAULT_PAYLOAD):
    """Metadata-only; no I/O, discovery or hash."""
    if type(size) is not int or not 1 <= size <= MAX_FILE:
        raise Refused("FILE_LIMIT")
    if type(payload_limit) is not int or not 1 <= payload_limit <= MAX_PAYLOAD:
        raise Refused("BUDGET_INVALID")
    required = size * (2 if selection.scope == "complete-chain" else 1)
    if required > payload_limit:
        raise Refused("LIMIT_EXCEEDED")
    return {"plannedPayloadBytes": required, "payloadLimit": payload_limit,
            "byteVerification": False, "releaseState": "HOLD"}


def identity(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns,
            info.st_nlink, info.st_uid, info.st_mode)


@contextmanager
def directory(path):
    """Walk absolute directory components by descriptor, never follow symlinks."""
    path = Path(path)
    if (os.name != "posix" or not hasattr(os, "O_NOFOLLOW")
            or not path.is_absolute() or path.anchor != "/" or ".." in path.parts):
        raise Refused("UNSAFE_PATH")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
    fd = os.open("/", flags)
    try:
        for part in path.parts[1:]:
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        yield fd
    finally:
        os.close(fd)


class Reader:
    """One shared read budget, deadline and identity set for explicit paths.

    The deadline is cooperative between syscalls; a supervisor must provide
    process isolation and a hard deadline before any HTTP activation.
    """
    def __init__(self, *, payload_limit=DEFAULT_PAYLOAD, metadata_limit=MAX_METADATA,
                 seconds=120, cancelled=lambda: False, clock=time.monotonic):
        if (type(payload_limit) is not int or not 1 <= payload_limit <= MAX_PAYLOAD
                or type(metadata_limit) is not int or not 1 <= metadata_limit <= MAX_METADATA
                or type(seconds) is not int or not 1 <= seconds <= 300):
            raise Refused("BUDGET_INVALID")
        self.limits = {"payload": payload_limit, "metadata": metadata_limit}
        self.counts = {"payload": 0, "metadata": 0}
        self.clock = clock
        self.deadline = clock() + seconds
        self.cancelled = cancelled
        self.seen = {}
        self.roots = {}

    def checkpoint(self):
        if self.cancelled():
            raise Refused("CANCELLED")
        if self.clock() >= self.deadline:
            raise Refused("TIMEOUT")

    @contextmanager
    def bound_roots(self, *roots):
        """Pin approved private roots for the duration of this candidate run.

        Same-device and descriptor checks are not a mount-ID qualification.
        The supervisor must still coordinate writers and mount continuity.
        """
        if self.roots or self.seen or any(self.counts.values()):
            raise Refused("READER_REUSE")
        with ExitStack() as stack:
            for root in roots:
                root = Path(root)
                fd = stack.enter_context(directory(root))
                info = os.fstat(fd)
                if info.st_uid != os.geteuid() or info.st_mode & 0o077:
                    raise Refused("UNSAFE_ROOT")
                self.roots[root] = (fd, info.st_dev, info.st_ino)
            try:
                self.check_roots()
                yield
                self.check_roots()
            finally:
                self.roots.clear()

    def check_roots(self):
        self.checkpoint()
        for root, (_, dev, ino) in self.roots.items():
            info = root.lstat()
            if (not stat.S_ISDIR(info.st_mode) or (info.st_dev, info.st_ino) != (dev, ino)
                    or info.st_uid != os.geteuid() or info.st_mode & 0o077):
                raise Refused("STALE_SELECTION")

    @contextmanager
    def parent_descriptor(self, path):
        self.check_roots()
        candidates = [(root, pin) for root, pin in self.roots.items() if root in path.parents]
        if len(candidates) != 1 or ".." in path.parts:
            raise Refused("UNSAFE_PATH")
        root, (pinned, dev, _) = candidates[0]
        fd = os.dup(pinned)
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC
        try:
            for part in path.relative_to(root).parts[:-1]:
                self.checkpoint()
                child = os.open(part, flags, dir_fd=fd)
                os.close(fd)
                fd = child
                info = os.fstat(fd)
                if info.st_dev != dev or info.st_uid != os.geteuid() or info.st_mode & 0o022:
                    raise Refused("UNSAFE_PATH")
            yield fd, dev
        finally:
            os.close(fd)

    @contextmanager
    def opened(self, path):
        path = Path(path)
        with self.parent_descriptor(path) as (parent, dev):
            before = os.stat(path.name, dir_fd=parent, follow_symlinks=False)
            if (not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_uid != os.geteuid()
                    or before.st_dev != dev or before.st_mode & 0o022):
                raise Refused("UNSAFE_PATH")
            fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC,
                         dir_fd=parent)
            try:
                after = os.fstat(fd)
                if identity(before) != identity(after):
                    raise Refused("STALE_SELECTION")
                yield fd, after
                if (identity(os.fstat(fd)) != identity(after)
                        or identity(os.stat(path.name, dir_fd=parent, follow_symlinks=False)) != identity(after)
                        or identity(path.lstat()) != identity(after)):
                    raise Refused("STALE_SELECTION")
                self.check_roots()
            finally:
                os.close(fd)

    def _read(self, path, limit, kind, expected_size=None):
        self.checkpoint()
        with self.opened(path) as (fd, before):
            size = before.st_size
            if expected_size is not None and size != expected_size:
                raise Refused("MISMATCH")
            if size > limit or size > self.limits[kind] - self.counts[kind]:
                raise Refused("LIMIT_EXCEEDED")
            digest = hashlib.sha256()
            chunks = []
            remaining = size
            while remaining:
                self.checkpoint()
                chunk = os.read(fd, min(MIB, remaining))
                self.counts[kind] += len(chunk)
                if not chunk:
                    raise Refused("STALE_SELECTION")
                digest.update(chunk)
                if kind == "metadata":
                    chunks.append(chunk)
                remaining -= len(chunk)
            self.checkpoint()
            old = self.seen.setdefault(Path(path), identity(before))
            if old != identity(before):
                raise Refused("STALE_SELECTION")
        return b"".join(chunks) if kind == "metadata" else (digest.hexdigest(), size)

    def read(self, path, limit):
        return self._read(path, limit, "metadata")

    def hash(self, path, limit, *, expected_size=None):
        return self._read(path, limit, "payload", expected_size)

    def recheck(self):
        for path, expected in self.seen.items():
            self.checkpoint()
            with self.opened(path) as (_, info):
                if identity(info) != expected:
                    raise Refused("STALE_SELECTION")
        self.checkpoint()


def verify_candidate(selection, record, transfer, item, *, studio_root, working_root,
                     reader, revalidate):
    """Internal candidate only. Caller must hold native writer exclusion.

    revalidate is a trusted supervisor callback that compares the authenticated
    selection, committed record, transfer/index and mount identity again. No
    receipt is generated here; callers must never represent a raised error as
    byte success. Actual host qualification and route binding are not included.
    """
    if (record.get("id") != selection.file_id or record.get("sha256") != selection.sha256
            or record.get("version") != selection.revision):
        raise Refused("STALE_SELECTION")
    plan(selection, record["size"], reader.limits["payload"])
    reader.checkpoint()
    if revalidate() is not True:
        raise Refused("STALE_SELECTION")
    studio_root = manage.external_root(str(studio_root))
    if selection.scope != "original":
        working_root = manage.external_root(str(working_root))
        if (studio_root == working_root or studio_root in working_root.parents
                or working_root in studio_root.parents):
            raise Refused("UNSAFE_PATH")
    roots = (studio_root,) if selection.scope == "original" else (studio_root, working_root)
    with reader.bound_roots(*roots):
        checks = {}
        if selection.scope != "original":
            if not isinstance(transfer, dict) or transfer.get("reviewSha256") != selection.review_sha256:
                raise Refused("STALE_SELECTION")
            folder = working_root / intake_evidence.transfer_folder(selection.file_id, selection.review_sha256)
            review = reader.read(folder / "review.json", handoff.MAX_REVIEW_BYTES)
            manifest_raw = reader.read(folder / "capture-manifest.json", manage.MAX_MANIFEST_BYTES)
            receipt = reader.read(folder / "receipt.json", 16 << 10)
            manifest = integrity_contract.bind_capture(record, transfer, item, review, manifest_raw, receipt)
            checks.update(historicalBinding="MATCHED", reviewSnapshot="BYTE_MATCHED",
                          captureManifest="MATCHED", transferReceipt="MATCHED")
        if selection.scope != "capture":
            digest, _ = reader.hash(studio_root / "objects" / selection.sha256 / "original",
                                    MAX_FILE, expected_size=record["size"])
            if digest != selection.sha256:
                raise Refused("MISMATCH")
            checks["originalPayload"] = "BYTE_MATCHED"
        if selection.scope != "original":
            limits = SimpleNamespace(max_items=1, max_file_bytes=MAX_FILE, max_total_bytes=MAX_FILE)
            manage.verify_capture(working_root, manifest, limits, reader=reader.read, hasher=reader.hash)
            checks.update(quarantinePayload="BYTE_MATCHED", nativeSnapshots="MATCHED",
                          immutableVersionBinding="MATCHED", nativeIngestReceipt="MATCHED")
        reader.recheck()
        if revalidate() is not True:
            raise Refused("STALE_SELECTION")
        reader.recheck()
        return {"outcome": "BYTE_MATCHED", "scope": selection.scope, "checks": checks,
                "bytesRead": dict(reader.counts), "releaseState": "HOLD",
                "authority": {**integrity_contract.AUTHORITY, "inference": False,
                              "intake_review": False}}
