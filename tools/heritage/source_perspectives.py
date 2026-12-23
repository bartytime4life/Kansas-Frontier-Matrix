#!/usr/bin/env python3
"""Tag history sources with perspective facets such as ``settler_booster``.

Rules live in ``data/registry/heritage/source_perspectives.yaml``. A facet is
descriptive: it adds a reader note in the Evidence Drawer and never hides,
reorders or rewrites a record.
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
REGISTRY = REPO_ROOT / "data/registry/heritage/source_perspectives.yaml"


@lru_cache(maxsize=4)
def load_registry(path: Path = REGISTRY) -> dict:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    facets = data.get("facets") or {}
    for source in data.get("sources") or []:
        if source.get("perspective") not in facets:
            raise ValueError(f"{source.get('id')}: unknown perspective {source.get('perspective')!r}")
    return data


def _url_key(url: str) -> str:
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    return host + parts.path


def perspectives_for(url: str | None = None, title: str | None = None, path: Path = REGISTRY) -> list[dict]:
    """Facets whose rules match the URL or title, each with its source id and reader note."""
    data = load_registry(path)
    key = _url_key(url) if url else ""
    lowered = (title or "").lower()
    found = []
    for source in data.get("sources") or []:
        by_url = key and any(key.startswith(prefix.lower()) for prefix in source.get("url_prefixes") or [])
        by_title = lowered and any(text.lower() in lowered for text in source.get("title_contains") or [])
        if by_url or by_title:
            facet = data["facets"][source["perspective"]]
            found.append({"perspective": source["perspective"], "source_id": source["id"],
                          "label": facet["label"], "reader_note": " ".join(facet["reader_note"].split())})
    return found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="List perspective facets for rows of a CSV with url and title columns.")
    parser.add_argument("csv_path", type=Path)
    parser.add_argument("--url-column", default="targetUrl")
    parser.add_argument("--title-column", default="title")
    parser.add_argument("--id-column", default="id")
    args = parser.parse_args(argv)
    with args.csv_path.open(newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            facets = perspectives_for(row.get(args.url_column), row.get(args.title_column))
            if facets:
                print(json.dumps({"id": row.get(args.id_column), "perspectives": [f["perspective"] for f in facets]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
