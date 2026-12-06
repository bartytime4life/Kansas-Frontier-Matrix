"""Explicit audit-job smoke only, not collected by the general Python suite.

Run after the existing hash-locked audit-tool installer, in an isolated CI
runner with the repository's Python egress guard. No HTTP requests, package
installations, production cache or KFM data are touched by this script.
"""
from importlib.metadata import version
from pathlib import Path
import re
import tempfile

from cachecontrol.caches import FileCache, SeparateBodyFileCache


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def main():
    lock = Path(__file__).resolve().parents[2] / "tools/ci/python-audit.lock"
    for name in ("filelock", "cachecontrol", "pip-audit"):
        pins = re.findall(rf"^{re.escape(name)}==([^\s]+)", lock.read_text(encoding="utf-8"), re.MULTILINE)
        require(len(pins) == 1 and version(name) == pins[0], f"LOCKED_VERSION_MISMATCH: {name}")
        print(f"{name}=={version(name)}")
    with tempfile.TemporaryDirectory(prefix="kfm-audit-cache-smoke-") as directory:
        key = "https://synthetic.invalid/audit-cache"
        cache = FileCache(Path(directory) / "metadata")
        require(cache.get(key) is None, "CACHE_UNEXPECTED_HIT")
        cache.set(key, b"synthetic-first")
        require(cache.get(key) == b"synthetic-first", "CACHE_WRITE_READ_MISMATCH")
        cache.set(key, b"synthetic-replacement")
        require(cache.get(key) == b"synthetic-replacement", "CACHE_REPLACEMENT_MISMATCH")
        cache.delete(key)
        require(cache.get(key) is None, "CACHE_DELETE_MISMATCH")

        separate = SeparateBodyFileCache(Path(directory) / "separate")
        require(separate.get_body(key) is None, "BODY_UNEXPECTED_HIT")
        separate.set(key, b"synthetic-metadata")
        separate.set_body(key, b"synthetic-body")
        require(separate.get(key) == b"synthetic-metadata", "METADATA_MISMATCH")
        body = separate.get_body(key)
        require(body is not None, "BODY_MISSING")
        with body:
            require(body.read() == b"synthetic-body", "BODY_CONTENT_MISMATCH")
        separate.delete(key)
        require(separate.get(key) is None and separate.get_body(key) is None, "SEPARATE_DELETE_MISMATCH")
    print("AUDIT_FILECACHE_SMOKE_PASS")


if __name__ == "__main__":
    main()
