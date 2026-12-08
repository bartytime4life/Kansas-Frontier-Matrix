"""Unwired candidate receipt envelope and private no-overwrite persistence."""
import hashlib
import os
from pathlib import Path
import re
import stat
import uuid

from tools.local_data import manage
from tools.local_data.intake_studio.evidence_integrity import Refused, directory

MAX_RECEIPT = 32 << 10
MAX_RECEIPTS = 1024


def envelope(payload):
    if not isinstance(payload, dict) or payload.get("releaseState") != "HOLD":
        raise Refused("RECEIPT_INVALID")
    authority = payload.get("authority")
    if not isinstance(authority, dict) or not authority or any(flag is not False for flag in authority.values()):
        raise Refused("RECEIPT_INVALID")
    body = manage.canonical(payload)
    raw = manage.canonical({"schema": "kfm.evidence-integrity/v1", "algorithm": "SHA-256",
                            "digest": hashlib.sha256(body).hexdigest(), "payload": payload})
    if len(raw) > MAX_RECEIPT:
        raise Refused("RECEIPT_LIMIT")
    return raw


def persist(studio_root, run_id, payload):
    """Trusted caller only; pre-existing private directory outside Git.

    No auto-create, no overwrite or cleanup of earlier observations. A failure
    after link/fsync is an uncertain persistence outcome; do not report success.
    """
    if not isinstance(run_id, str) or not re.fullmatch(r"[a-f0-9]{32}", run_id):
        raise Refused("RECEIPT_ID_INVALID")
    root = manage.external_root(str(studio_root))
    raw = envelope(payload)
    folder = root / "evidence-integrity-receipts"
    with directory(folder) as fd:
        info = os.fstat(fd)
        if info.st_uid != os.geteuid() or stat.S_IMODE(info.st_mode) != 0o700:
            raise Refused("UNSAFE_RECEIPT_STORAGE")
        count = 0
        with os.scandir(fd) as entries:
            for entry in entries:
                count += 1
                if count >= MAX_RECEIPTS:
                    raise Refused("RECEIPT_CAPACITY")
                if (not re.fullmatch(r"[a-f0-9]{32}\.json", entry.name)
                        or not entry.is_file(follow_symlinks=False)):
                    raise Refused("UNSAFE_RECEIPT_STORAGE")
        temporary = ".receipt-" + uuid.uuid4().hex
        target = run_id + ".json"
        out = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW,
                      0o600, dir_fd=fd)
        try:
            with os.fdopen(out, "wb") as handle:
                handle.write(raw)
                handle.flush()
                os.fsync(handle.fileno())
            os.link(temporary, target, src_dir_fd=fd, dst_dir_fd=fd, follow_symlinks=False)
            os.fsync(fd)
        finally:
            os.unlink(temporary, dir_fd=fd)
        os.fsync(fd)
    return hashlib.sha256(raw).hexdigest()
