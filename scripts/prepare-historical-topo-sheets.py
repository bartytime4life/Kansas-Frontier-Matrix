#!/usr/bin/env python3
"""Write app/historical-topo-sheets.generated.json, the Kansas rows of the USGS list of historical topographic maps.

    curl -O https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/Metadata/historicaltopo.zip
    python3 scripts/prepare-historical-topo-sheets.py historicaltopo.zip
"""
import csv
import hashlib
import io
import json
import re
import sys
import zipfile
from pathlib import Path

URL = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/Metadata/historicaltopo.zip"
OUT = Path(__file__).resolve().parent.parent / "app" / "historical-topo-sheets.generated.json"

packed = Path(sys.argv[1]).read_bytes()
with zipfile.ZipFile(io.BytesIO(packed)) as archive:
    updated = re.search(r"Last Updated \| (\d{4}-\d{2}-\d{2})", archive.read("historicaltopo.txt").decode())[1]
    with archive.open("historicaltopo.csv") as file:
        rows = [row for row in csv.DictReader(io.TextIOWrapper(file, "utf-8-sig")) if row["primary_state"] == "Kansas"]

sheets = sorted(
    ([int(row["scan_id"]), row["map_name"], int(row["date_on_map"]), int(row["imprint_year"]) if row["imprint_year"] else None,
      int(row["map_scale"]), row["series"], row["datum"], *(float(row[side]) for side in ("westbc", "southbc", "eastbc", "northbc"))] for row in rows),
    key=lambda sheet: (-sheet[2], sheet[1], sheet[0]))
source = {"url": URL, "sha256": hashlib.sha256(packed).hexdigest(), "updated": updated}
lines = ",\n".join(json.dumps(sheet, ensure_ascii=False, separators=(",", ":")) for sheet in sheets)
OUT.write_text(f'{{"source":{json.dumps(source)},\n"fields":["scanId","name","year","imprintYear","scale","series","datum","west","south","east","north"],\n"sheets":[\n{lines}\n]}}\n')
print(f"{len(sheets)} Kansas maps, USGS list of {updated}")
