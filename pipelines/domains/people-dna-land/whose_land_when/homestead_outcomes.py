"""Failed homesteads by survey township, as counts only.

Reads one row per homestead entry and writes one row per township: how many
entries were cancelled or relinquished, how many were patented, and the share
that failed. Individual entries never leave this step:

* Input columns are limited to ``plssid``, ``outcome`` and ``entry_year``. A file
  with any other column (a name, an entry number) is refused, not trimmed.
* A township with fewer than ``MIN_ENTRIES`` finished entries, or with fewer than
  ``MIN_CELL`` on either side, shows no counts.
* The share needs both sides. When only patents are loaded, every township says
  ``cancelled_not_loaded`` and no share is written, because patents alone would
  make every township look like a success.

Usage::

    python homestead_outcomes.py ENTRIES.csv OUT.json --sides patented,cancelled

Standard library only.
"""
from __future__ import annotations

import argparse
import csv
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from internal_release import BANNER, canonical, write_bytes

FORMAT = "kfm-homestead-outcomes/v1"
COLUMNS = {"plssid", "outcome", "entry_year"}
FAILED = {"cancelled", "relinquished"}
OUTCOMES = FAILED | {"patented", "commuted"}
SIDES = {"patented", "cancelled"}
MIN_ENTRIES = 10
MIN_CELL = 3
TOWNSHIP = re.compile(r"^[A-Z]{2}\d{6}[NS]\d{4}[EW]\d$")


def tally(rows: list[dict]) -> dict[str, dict[str, int]]:
    counts: dict[str, dict[str, int]] = defaultdict(lambda: {"patented": 0, "cancelled": 0})
    for line, row in enumerate(rows, 2):
        extra = set(row) - COLUMNS
        if extra:
            raise ValueError(f"unexpected columns {sorted(map(str, extra))}: give only {sorted(COLUMNS)}")
        if not TOWNSHIP.match(row["plssid"] or ""):
            raise ValueError(f"line {line}: {row['plssid']!r} is not a township identifier")
        if row["outcome"] not in OUTCOMES:
            raise ValueError(f"line {line}: unknown outcome {row['outcome']!r}")
        counts[row["plssid"]]["cancelled" if row["outcome"] in FAILED else "patented"] += 1
    return counts


def build(rows: list[dict], sides: set[str]) -> dict:
    if not sides or sides - SIDES:
        raise ValueError(f"sides must come from {sorted(SIDES)}")
    counts = tally(rows)
    for side in SIDES - sides:
        if any(item[side] for item in counts.values()):
            raise ValueError(f"the input has {side} entries but --sides leaves {side} out")
    townships = []
    for plssid, item in sorted(counts.items()):
        total = item["patented"] + item["cancelled"]
        if sides != SIDES:
            missing = min(SIDES - sides)
            side = min(sides)
            shown = {side: item[side]} if item[side] >= MIN_ENTRIES else {}
            townships.append({"plssid": plssid, "status": f"{missing}_not_loaded", **shown})
        elif total < MIN_ENTRIES or min(item.values()) < MIN_CELL:
            townships.append({"plssid": plssid, "status": "too_few_to_show"})
        else:
            townships.append({"plssid": plssid, "status": "shown", **item, "failed_share": round(item["cancelled"] / total, 3)})
    return {"format": FORMAT, **BANNER, "aggregate_only": True, "min_entries": MIN_ENTRIES, "min_cell": MIN_CELL,
            "sides_loaded": sorted(sides), "townships": townships}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("entries", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--sides", required=True, help="comma-separated: which outcomes the source covers")
    args = parser.parse_args(argv)
    with args.entries.open(encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    result = build(rows, set(args.sides.split(",")))
    write_bytes(args.out, canonical(result))
    print(f"{len(result['townships'])} townships, {sum(t['status'] == 'shown' for t in result['townships'])} with a share")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
