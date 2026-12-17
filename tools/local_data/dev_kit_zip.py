"""Offline Linux helper for disposable KFM kits. Never runs extracted code."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
import zipfile

MOUNT = Path("/run/media/user/DATA14TB")
LABEL = Path("/dev/disk/by-label/DATA14TB")
GRAIN = "1413c7651e79c1dc3321538f643235b3683d61f61a3ce19a4e2185ee3eb60637"
GIB = 1024**3


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def mounted_root():
    dev = MOUNT.stat().st_dev
    label = LABEL.stat()
    require(MOUNT.resolve() == MOUNT and MOUNT.is_mount()
            and stat.S_ISBLK(label.st_mode) and label.st_rdev == dev
            and dev != Path("/").stat().st_dev, "DATA14TB mount mismatch")
    return MOUNT / "KFM-disposable-kits"


def private(path):
    s = path.lstat()
    require(stat.S_ISDIR(s.st_mode) and s.st_uid == os.getuid()
            and not s.st_mode & 0o077 and s.st_dev == path.parent.stat().st_dev,
            "need private same-device directory: " + str(path))


def digest(stream):
    h = hashlib.sha256()
    for block in iter(lambda: stream.read(1024**2), b""):
        h.update(block)
    return h.hexdigest()


def inventory(z):
    members = z.infolist()
    require(0 < len(members) <= 10000, "member count")
    names = set()
    files = {}
    total = 0
    for m in members:
        name = m.filename.removesuffix("/")
        parts = name.split("/")
        require(m.orig_filename == m.filename and len(parts) <= 40
                and not any(p in ("", ".", "..") for p in parts)
                and not re.search(r"[\\:\x00-\x1f]", name)
                and name.casefold() not in names, "unsafe or duplicate path")
        names.add(name.casefold())
        kind = stat.S_IFMT(m.external_attr >> 16)
        require(kind in (0, stat.S_IFDIR if m.is_dir() else stat.S_IFREG)
                and not m.flag_bits & 1 and m.compress_type in
                (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED), "unsupported member")
        if m.is_dir():
            require(m.file_size == 0, "directory with data")
            continue
        total += m.file_size
        require(total <= 4 * GIB and m.file_size <= 300 * max(1, m.compress_size),
                "expansion limit")
        files[name] = m
    require(files, "no files")
    return files, total


def sync_dir(path):
    fd = os.open(path, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def process(root, archive, expected, apply=False):
    private(root)
    inbox = root / "incoming"
    private(inbox)
    require(archive.parent == inbox and archive.match("KFM-*.zip")
            and re.fullmatch("[0-9a-f]{64}", expected), "selection")
    dest = root / expected
    with os.fdopen(os.open(archive, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as src:
        initial = os.fstat(src.fileno())
        require(stat.S_ISREG(initial.st_mode) and initial.st_nlink == 1
                and initial.st_uid == os.getuid() and initial.st_size <= GIB
                and initial.st_dev == root.stat().st_dev, "archive identity")
        require(digest(src) == expected, "archive digest mismatch")
        with zipfile.ZipFile(src) as z:
            files, size = inventory(z)
            result = dict(release="HOLD", archive=archive.name, sha256=expected,
                          destination=str(dest), expanded=size, members=len(files),
                          removedBytes=0, mode="plan")
            if not apply:
                return result
            if not dest.exists():
                require(shutil.disk_usage(root).free >= size + 2 * GIB, "disk reserve")
                with tempfile.TemporaryDirectory(dir=root, prefix=".stage-") as tmp:
                    stage = Path(tmp)
                    for entry in z.infolist():
                        if entry.is_dir():
                            (stage / entry.filename).mkdir(parents=True, exist_ok=True)
                    for name, member in files.items():
                        target = stage / name
                        target.parent.mkdir(parents=True, exist_ok=True)
                        with z.open(member) as inp, target.open("xb") as out:
                            shutil.copyfileobj(inp, out, 1024**2)
                            out.flush()
                            os.fsync(out.fileno())
                    for folder, _, _ in os.walk(stage, topdown=False):
                        sync_dir(folder)
                    require(not os.path.lexists(dest), "destination appeared")
                    stage.rename(dest)
                    sync_dir(root)
            private(dest)
            for entry in z.infolist():
                if entry.is_dir():
                    folder = dest / entry.filename
                    require(folder.is_dir() and folder.resolve() == folder, "missing directory")
            # Re-read every original member (including CRC) and installed file.
            for name, member in files.items():
                target = dest / name
                require(target.resolve(strict=True) == target
                        and target.is_file() and target.stat().st_size == member.file_size,
                        "output mismatch")
                with z.open(member) as inp, target.open("rb") as out:
                    require(digest(inp) == digest(out), "output changed")
            src.seek(0)
            require(digest(src) == expected, "download bytes changed")
            current = archive.lstat()
            require(os.path.samestat(current, initial)
                    and current.st_ctime_ns == initial.st_ctime_ns,
                    "download changed during verification")
            archive.unlink()
            sync_dir(inbox)
            return dict(result, mode="verified-cleanup", removedBytes=initial.st_size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--sha256", default=GRAIN, help="trusted disposable kit digest")
    parser.add_argument("--file", help="exact inbox basename, otherwise newest KFM-*.zip")
    args = parser.parse_args()
    os.umask(0o077)
    root = mounted_root()
    inbox = root / "incoming"
    if args.apply:
        root.mkdir(exist_ok=True)
    private(root)
    if args.apply:
        inbox.mkdir(exist_ok=True)
    private(inbox)
    fd = os.open(inbox, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.file:
            require(Path(args.file).name == args.file, "basename only")
            choice = inbox / args.file
        else:
            choice = max(inbox.glob("KFM-*.zip"),
                         key=lambda p: (p.lstat().st_mtime_ns, p.name), default=None)
        print(json.dumps(process(root, choice, args.sha256, args.apply)
                         if choice else dict(release="HOLD", status="empty")))
    finally:
        os.close(fd)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, zipfile.BadZipFile) as exc:
        raise SystemExit("HOLD: " + str(exc)) from exc
