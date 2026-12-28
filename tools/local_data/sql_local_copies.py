"""Nightly chunked copies of the live databases on another local disk, and a slow full check that needs no full-size scratch copy.

``nightly`` runs ``sql_chunks.snapshot`` and then its light check (``verify``) for each database, one after another. One
failing does not stop the next. It takes no pipeline lock, so feeds never wait for it, and it stops before the disk would drop
under ``--min-free-percent``. The result of the run is written to ``--status`` for whatever raises alerts.

``image-check`` is the slow one. It streams the newest copy into a compressed read-only squashfs image, mounts it, proves the
file inside has the copy's recorded SHA-256, runs ``PRAGMA quick_check`` or ``integrity_check`` on it and compares the row
counts. The image takes about a fifth of the database's size, so it fits on a solid-state disk, where the b-tree walk that takes
days on a spinning disk takes hours. It holds no lock at any point. Mounting goes through udisks, which needs no root.
"""
from __future__ import annotations

import argparse
from contextlib import closing, contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

from tools.local_data import sql_chunks as chunks

NAME = "copy.sqlite"
IMAGE_SHARE = 4   # an image has measured under a fifth of the database; ask for a quarter of its size before starting


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _udisks(*args: str) -> str:
    done = subprocess.run(["udisksctl", *args, "--no-user-interaction"], capture_output=True, text=True, timeout=120)
    if done.returncode:
        raise chunks.ChunkError("IMAGE_MOUNT_FAILED " + done.stderr.strip()[:200])
    return done.stdout


def _target(device: str) -> str:
    return subprocess.run(["findmnt", "-n", "-o", "TARGET", device], capture_output=True, text=True).stdout.strip()


@contextmanager
def mounted(image: Path):
    found = re.search(r" as (/dev/loop\d+)", _udisks("loop-setup", "-r", "-f", str(image)))
    if not found:
        raise chunks.ChunkError("IMAGE_MOUNT_FAILED")
    device = found.group(1)
    try:
        if not _target(device):
            try:
                _udisks("mount", "-b", device)
            except chunks.ChunkError:
                time.sleep(2)   # a desktop session may have mounted it first
        target = _target(device)
        if not target:
            raise chunks.ChunkError("IMAGE_MOUNT_FAILED")
        yield Path(target)
    finally:
        # The loop device clears itself once unmounted.
        for _ in range(10):
            if not _target(device) or subprocess.run(["udisksctl", "unmount", "-b", device, "--no-user-interaction"],
                                                     capture_output=True).returncode == 0:
                break
            time.sleep(3)


def build_image(dest: Path, name: str, image: Path) -> None:
    # The command runs through a shell inside mksquashfs, so every part is quoted.
    feed = shlex.join([sys.executable, "-m", "tools.local_data.sql_chunks", "cat", "--dest", str(dest), "--manifest", name])
    owner = f"{os.getuid()} {os.getgid()}"
    subprocess.run(["mksquashfs", "-", str(image), "-p", f"/ d 0500 {owner}", "-p", f"{NAME} f 0400 {owner} {feed}",
                    "-comp", "zstd", "-Xcompression-level", "3", "-noappend", "-no-progress", "-quiet"],
                   check=True, cwd=Path(__file__).resolve().parents[2], stdout=subprocess.DEVNULL)


def _sha(path: Path) -> str:
    with open(path, "rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def image_check(dest: Path, work: Path, *, stem: str | None = None, level: str = "quick", min_free: float = 20, now=_now,
                build=build_image, mount=mounted) -> dict:
    if level not in chunks.LEVELS:
        raise chunks.ChunkError("CHECK_LEVEL_INVALID")
    dest = dest.absolute()
    started = time.monotonic()
    path, manifest = chunks._newest(dest, stem)
    chunks._space(work, manifest["bytes"] // IMAGE_SHARE, min_free)
    with tempfile.TemporaryDirectory(prefix="image-", dir=work) as folder:
        image = Path(folder) / "copy.img"
        build(dest, path.name, image)
        with mount(image) as root:
            copy = root / NAME
            if copy.stat().st_size != manifest["bytes"] or _sha(copy) != manifest["sha256"]:
                raise chunks.ChunkError("SNAPSHOT_DIGEST_MISMATCH")
            hashed = time.monotonic()
            with closing(sqlite3.connect(copy.as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
                db.execute("PRAGMA cache_size=-262144")
                result = db.execute(f"PRAGMA {level}_check").fetchall()
                counts = chunks._counts(db)
            if result != [("ok",)]:
                raise chunks.ChunkError("SNAPSHOT_INTEGRITY_FAILED")
            if any(counts[k] != manifest[k] for k in counts):
                raise chunks.ChunkError("SNAPSHOT_COUNTS_MISMATCH")
        size = image.stat().st_size
    receipt = {"format": chunks.CHECK_FORMAT, "snapshot": path.name, "sha256": manifest["sha256"], "bytes": manifest["bytes"],
               "level": level, "result": "ok", "checked_at": now().strftime("%Y%m%dT%H%M%SZ"), "image_bytes": size,
               "seconds": round(time.monotonic() - started, 1), "check_seconds": round(time.monotonic() - hashed, 1), **counts}
    if path.is_file():
        (dest / "checks").mkdir(mode=0o700, exist_ok=True)
        chunks._write_json(dest / "checks" / path.name, receipt)
    return {"state": "verified", **receipt}


def nightly(copies: list[tuple[Path, Path]], *, keep: int, min_free: float, status: Path | None = None, now=_now,
            device_check: bool = True) -> dict:
    report = {"started_at": now().isoformat(), "state": "complete", "databases": {}}
    for db_path, dest in copies:
        entry = {}
        try:
            entry["copy"] = chunks.snapshot(db_path, dest, keep=keep, min_free=min_free, device_check=device_check)
            entry["hash"] = chunks.verify(dest, stem=db_path.stem)
            entry["state"] = "complete"
        except (chunks.ChunkError, OSError, sqlite3.Error) as error:
            entry.update(state="failed", reason=str(error)[:300])
            report["state"] = "failed"
        report["databases"][db_path.stem] = entry
    report["finished_at"] = now().isoformat()
    disk = [shutil.disk_usage(dest) for _, dest in copies if dest.is_dir()]
    if disk:
        report["free_percent"] = round(100 * disk[-1].free / disk[-1].total, 1)
    if status is not None:
        chunks._write_json(status, report)
    return report


def _pair(value: str) -> tuple[Path, Path]:
    db, _, dest = value.partition("=")
    if not db or not dest:
        raise argparse.ArgumentTypeError("use DATABASE=DESTINATION")
    return Path(db), Path(dest)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    night = sub.add_parser("nightly", help="Copy each database and re-hash the copy")
    night.add_argument("--copy", type=_pair, action="append", required=True, metavar="DATABASE=DESTINATION")
    night.add_argument("--keep", type=int, default=2)
    night.add_argument("--min-free-percent", type=float, default=20)
    night.add_argument("--status", type=Path)
    slow = sub.add_parser("image-check", help="Full SQLite check of the newest copy, inside a compressed image")
    slow.add_argument("--dest", type=Path, required=True)
    slow.add_argument("--stem")
    slow.add_argument("--work", type=Path, required=True, help="Folder on a fast disk for the image")
    slow.add_argument("--level", choices=chunks.LEVELS, default="quick")
    slow.add_argument("--min-free-percent", type=float, default=20)
    args = parser.parse_args(argv)
    os.umask(0o077)
    if args.command == "nightly":
        report = nightly(args.copy, keep=args.keep, min_free=args.min_free_percent, status=args.status)
        print(json.dumps(report, sort_keys=True))
        return int(report["state"] != "complete")
    try:
        print(json.dumps(image_check(args.dest, args.work, stem=args.stem, level=args.level, min_free=args.min_free_percent),
                         sort_keys=True))
    except (chunks.ChunkError, OSError, sqlite3.Error, subprocess.SubprocessError) as error:
        print(json.dumps({"state": "failed", "command": args.command, "reason": str(error)[:300]}, sort_keys=True))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
