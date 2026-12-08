"""Unexposed candidate for bounded local integrity reads.

No server route, subprocess, background scheduling or private-data discovery.
Cooperative deadlines do not interrupt a blocked kernel read; live use remains
held pending process supervision, writer coordination and session admission.
"""
from contextlib import contextmanager
import hashlib
import os
from pathlib import Path
import stat
import time

from tools.local_data.file_io import CHUNK_BYTES


def identity(info):
    return (info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns,
            info.st_ctime_ns, info.st_nlink)


class Budget:
    def __init__(self, payload_bytes=512 << 20, metadata_bytes=64 << 20,
                 seconds=120, *, cancelled=lambda: False, clock=time.monotonic):
        if (type(payload_bytes) is not int or not 1 <= payload_bytes <= 4 << 30
                or type(metadata_bytes) is not int or not 1 <= metadata_bytes <= 64 << 20
                or type(seconds) is not int or not 1 <= seconds <= 300):
            raise ValueError("INTEGRITY_LIMIT_CONFIGURATION")
        self.remaining = {"payload": payload_bytes, "metadata": metadata_bytes}
        self.used = {"payload": 0, "metadata": 0}
        self.clock, self.cancelled = clock, cancelled
        self.deadline = clock() + seconds

    def check(self):
        if self.cancelled():
            raise ValueError("INTEGRITY_CANCELLED")
        if self.clock() >= self.deadline:
            raise ValueError("INTEGRITY_TIMEOUT")

    def charge(self, lane, count):
        self.remaining[lane] -= count
        self.used[lane] += count
        if self.remaining[lane] < 0:
            raise ValueError("INTEGRITY_BYTE_LIMIT")
        self.check()


class Reader:
    """Pin a private local root; traverse relative to directory descriptors."""

    def __init__(self, root, budget):
        self.root = Path(root)
        self.budget = budget
        self.fd = None
        if not self.root.is_absolute() or self.root == Path("/") or ".." in self.root.parts:
            raise ValueError("INTEGRITY_UNSAFE_PATH")

    def __enter__(self):
        self.budget.check()
        if os.name != "posix" or not hasattr(os, "O_NOFOLLOW"):
            raise ValueError("INTEGRITY_PLATFORM_UNSUPPORTED")
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        fd = os.open("/", flags)
        try:
            for part in self.root.parts[1:]:
                new = os.open(part, flags, dir_fd=fd)
                os.close(fd)
                fd = new
            info = os.fstat(fd)
            if info.st_uid != os.geteuid() or info.st_mode & 0o077:
                raise ValueError("INTEGRITY_UNSAFE_ROOT")
            self.fd = fd
            self.dev = info.st_dev
            return self
        except BaseException:
            os.close(fd)
            raise

    def __exit__(self, *_):
        os.close(self.fd)
        self.fd = None

    def check_root(self):
        self.budget.check()
        info = self.root.lstat()
        pinned = os.fstat(self.fd)
        if (not stat.S_ISDIR(info.st_mode) or (info.st_dev, info.st_ino) !=
                (pinned.st_dev, pinned.st_ino)):
            raise ValueError("INTEGRITY_ROOT_CHANGED")

    @contextmanager
    def open(self, path):
        self.check_root()
        try:
            parts = Path(path).relative_to(self.root).parts
        except ValueError:
            raise ValueError("INTEGRITY_UNSAFE_PATH") from None
        if not parts or any(p in ("..", ".") for p in parts):
            raise ValueError("INTEGRITY_UNSAFE_PATH")
        fd = os.dup(self.fd)
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        try:
            for part in parts[:-1]:
                self.budget.check()
                new = os.open(part, flags, dir_fd=fd)
                os.close(fd)
                fd = new
                info = os.fstat(fd)
                if info.st_dev != self.dev or info.st_uid != os.geteuid() or info.st_mode & 0o022:
                    raise ValueError("INTEGRITY_UNSAFE_DIRECTORY")
            before = os.stat(parts[-1], dir_fd=fd, follow_symlinks=False)
            if not stat.S_ISREG(before.st_mode):
                raise ValueError("INTEGRITY_UNSAFE_FILE")
            leaf = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
            try:
                info = os.fstat(leaf)
                if (identity(info) != identity(before) or info.st_dev != self.dev
                        or info.st_uid != os.geteuid() or info.st_nlink != 1 or info.st_mode & 0o022):
                    raise ValueError("INTEGRITY_UNSAFE_FILE")
                yield leaf, info
                if (identity(info) != identity(os.fstat(leaf)) or
                        identity(info) != identity(os.stat(parts[-1], dir_fd=fd, follow_symlinks=False))):
                    raise ValueError("INTEGRITY_INPUT_CHANGED")
                self.check_root()
                # The path must still name the pinned object, not a detached subtree.
                if identity(info) != identity(Path(path).lstat()):
                    raise ValueError("INTEGRITY_INPUT_CHANGED")
            finally:
                os.close(leaf)
        finally:
            os.close(fd)

    def consume(self, path, limit, lane, expected_size=None):
        digest, data, count = hashlib.sha256(), bytearray(), 0
        with self.open(path) as (fd, info):
            if info.st_size > min(limit, self.budget.remaining[lane]):
                raise ValueError("INTEGRITY_BYTE_LIMIT")
            if expected_size is not None and info.st_size != expected_size:
                raise ValueError("INTEGRITY_SIZE_MISMATCH")
            while count < info.st_size:
                self.budget.check()
                chunk = os.read(fd, min(CHUNK_BYTES, info.st_size - count, self.budget.remaining[lane]))
                if not chunk:
                    raise ValueError("INTEGRITY_INPUT_CHANGED")
                self.budget.charge(lane, len(chunk))
                count += len(chunk)
                digest.update(chunk)
                if lane == "metadata":
                    data.extend(chunk)
            self.budget.check()
        return bytes(data) if lane == "metadata" else (digest.hexdigest(), count)

    def read(self, path, limit):
        return self.consume(path, limit, "metadata")

    def hash(self, path, limit, *, expected_size=None):
        return self.consume(path, limit, "payload", expected_size)
