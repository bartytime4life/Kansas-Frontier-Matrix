#!/usr/bin/env python3
"""Local Contexts label cache for KFM heritage records.

Local Contexts (localcontexts.org) lets communities attach Traditional Knowledge
(TK) and Biocultural (BC) Labels to records, and lets institutions attach Notices
(for example "Attribution Incomplete" or "Open to Collaborate") while Labels are
pending. Display rules from Local Contexts: show a Notice's title, icon and text
in full, and never change a Label's icon.

This module keeps a local cache per Hub project so KFM can:
* refresh a project's Labels and Notices from the Hub and stamp
  ``label_fetched_at``;
* report the cache as STALE once it is older than ``stale_after_days``;
* still show Notices when the Hub is down, from the cache or, failing that, from
  the Notices KFM itself registered for the record
  (``data/registry/heritage/local_contexts_notices.yaml``);
* never invent or reuse Labels it could not confirm: without a cached Hub answer,
  Labels are reported as unavailable, not empty.

The HTTP layer is injectable for tests. The default fetcher reads the API key
from ``LOCAL_CONTEXTS_API_KEY``. The header name (``LOCAL_CONTEXTS_API_KEY_HEADER``,
default ``X-Api-Key``) and API root (``LOCAL_CONTEXTS_API_ROOT``) are settings,
because the Hub's v2 documentation must be checked before live use.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
NOTICE_REGISTRY = REPO_ROOT / "data/registry/heritage/local_contexts_notices.yaml"
DEFAULT_API_ROOT = "https://localcontextshub.org/api/v2/"
DEFAULT_STALE_AFTER_DAYS = 30

FRESH = "FRESH"
STALE = "STALE"
HUB_DOWN_CACHED = "HUB_DOWN_CACHED"
HUB_DOWN_NO_CACHE = "HUB_DOWN_NO_CACHE"

Fetcher = Callable[[str], dict[str, Any]]


class HubUnavailable(Exception):
    """The Hub could not be reached or answered with an error."""


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _parse_iso(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _first(body: dict[str, Any], *keys: str) -> list[dict[str, Any]]:
    for key in keys:
        value = body.get(key)
        if isinstance(value, list):
            return value
    return []


def _notice(item: dict[str, Any]) -> dict[str, Any]:
    return {
        "notice_type": item.get("notice_type") or item.get("type"),
        "name": item.get("name"),
        "default_text": item.get("default_text"),
        "img_url": item.get("img_url"),
        "svg_url": item.get("svg_url"),
    }


def _label(item: dict[str, Any], family: str) -> dict[str, Any]:
    return {
        "family": family,
        "unique_id": item.get("unique_id"),
        "label_type": item.get("label_type"),
        "name": item.get("name"),
        "language": item.get("language"),
        "default_text": item.get("default_text") or item.get("label_text"),
        "img_url": item.get("img_url"),
        "svg_url": item.get("svg_url"),
        "community": item.get("community"),
    }


def normalize_project(body: dict[str, Any]) -> dict[str, Any]:
    """Keep the fields KFM shows. Accepts the v1 and v2 spellings of the lists."""
    labels = [_label(i, "TK") for i in _first(body, "tk_labels", "tklabels")]
    labels += [_label(i, "BC") for i in _first(body, "bc_labels", "bclabels")]
    return {
        "project_id": body.get("unique_id") or body.get("project_id"),
        "title": body.get("title"),
        "project_page": body.get("project_page"),
        "notices": [_notice(i) for i in _first(body, "notice", "notices")],
        "labels": labels,
    }


def http_fetcher(timeout: int = 20) -> Fetcher:
    root = os.environ.get("LOCAL_CONTEXTS_API_ROOT", DEFAULT_API_ROOT)
    header = os.environ.get("LOCAL_CONTEXTS_API_KEY_HEADER", "X-Api-Key")
    key = os.environ.get("LOCAL_CONTEXTS_API_KEY", "")

    def fetch(project_id: str) -> dict[str, Any]:
        headers = {"Accept": "application/json", "User-Agent": "kfm-local-contexts-cache/1"}
        if key:
            headers[header] = key
        url = f"{root.rstrip('/')}/projects/{quote(project_id, safe='')}/"
        try:
            with urlopen(Request(url, headers=headers), timeout=timeout) as response:  # noqa: S310 - fixed https root
                return json.loads(response.read().decode("utf-8"))
        except (HTTPError, URLError, TimeoutError, OSError, ValueError) as exc:
            raise HubUnavailable(f"{type(exc).__name__}: {exc}") from exc

    return fetch


def registered_notices(record_id: str, registry: Path = NOTICE_REGISTRY) -> list[dict[str, Any]]:
    if not registry.exists():
        return []
    data = yaml.safe_load(registry.read_text(encoding="utf-8")) or {}
    for entry in data.get("records") or []:
        if entry.get("record_id") == record_id:
            return [dict(n) for n in entry.get("notices") or []]
    return []


@dataclass
class LabelCache:
    cache_dir: Path
    stale_after_days: int = DEFAULT_STALE_AFTER_DAYS

    def _path(self, project_id: str) -> Path:
        safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in project_id)
        return self.cache_dir / f"{safe}.json"

    def read(self, project_id: str) -> dict[str, Any] | None:
        path = self._path(project_id)
        if not path.exists():
            return None
        return json.loads(path.read_text(encoding="utf-8"))

    def write(self, project_id: str, project: dict[str, Any], fetched_at: datetime) -> dict[str, Any]:
        entry = {
            "project_id": project_id,
            "label_fetched_at": _iso(fetched_at),
            "stale_after_days": self.stale_after_days,
            "project": project,
        }
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        path = self._path(project_id)
        tmp = path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(entry, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        tmp.replace(path)
        return entry

    def is_stale(self, entry: dict[str, Any], now: datetime) -> bool:
        age = now - _parse_iso(entry["label_fetched_at"])
        # The configured limit always applies; a stored limit can only shorten it.
        stored = int(entry.get("stale_after_days", self.stale_after_days))
        return age > timedelta(days=min(stored, self.stale_after_days))

    def resolve(self, project_id: str, record_id: str, fetch: Fetcher, now: datetime | None = None,
                refresh: bool = False, registry: Path = NOTICE_REGISTRY) -> dict[str, Any]:
        """Labels and Notices to show for one record, with where they came from."""
        now = now or _utcnow()
        entry = self.read(project_id)
        hub_error = None
        if entry is None or refresh or self.is_stale(entry, now):
            try:
                entry = self.write(project_id, normalize_project(fetch(project_id)), now)
            except HubUnavailable as exc:
                hub_error = str(exc)
        local = registered_notices(record_id, registry)
        if entry is None:
            return {
                "project_id": project_id,
                "record_id": record_id,
                "status": HUB_DOWN_NO_CACHE,
                "label_fetched_at": None,
                "labels": None,
                "labels_message": "Local Contexts Labels could not be confirmed right now. They are not shown rather than guessed.",
                "notices": local,
                "hub_error": hub_error,
            }
        if hub_error:
            status = HUB_DOWN_CACHED
        elif self.is_stale(entry, now):
            status = STALE
        else:
            status = FRESH
        notices = entry["project"]["notices"] or local
        return {
            "project_id": project_id,
            "record_id": record_id,
            "status": status,
            "label_fetched_at": entry["label_fetched_at"],
            "labels": entry["project"]["labels"],
            "labels_message": None if status == FRESH else f"Labels as of {entry['label_fetched_at']}.",
            "notices": notices,
            "hub_error": hub_error,
        }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Show or refresh Local Contexts Labels for one record.")
    parser.add_argument("project_id")
    parser.add_argument("record_id")
    parser.add_argument("--cache-dir", type=Path, required=True)
    parser.add_argument("--stale-after-days", type=int, default=DEFAULT_STALE_AFTER_DAYS)
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args(argv)
    cache = LabelCache(args.cache_dir, args.stale_after_days)
    result = cache.resolve(args.project_id, args.record_id, http_fetcher(), refresh=args.refresh)
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
