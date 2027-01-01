"""Builds app/labs/harvest-since-1866/crops.json and its CSV download: Kansas wheat, corn, sorghum and
soybeans, statewide, 1866-2025.

Source: USDA NASS Quick Stats, the bulk crops file listed at https://www.nass.usda.gov/datasets. It is about
1.1 GB, so only Kansas rows are kept while it downloads:
  curl -sS <bulk file url> | tee >(sha256sum > crops.sha256) | gzip -dc \\
    | awk -F'\\t' 'NR==1 || /\\tKANSAS\\t/ && /\\tSTATE\\t/' > kansas.tsv
Check: every wheat figure is compared with the tables in NASS's Kansas Wheat History (PDF, run through
pdftotext -layout). That booklet also supplies planted wheat for 1909-1918, which the bulk file leaves out.
The script stops at any difference, so a revised figure is noticed and not mixed in.
Usage: python3 scripts/prepare-harvest-since-1866.py kansas.tsv crops.sha256 wheat-history.txt <bulk file url> <capture date>
"""
import csv
import json
import pathlib
import re
import sys

FIRST, LAST = 1866, 2025  # docs/adding-a-year.md. The newest corn, sorghum and soybean rows are forecasts until January, so 2026 is left out.
# "WHEAT" is all wheat. NASS lists winter wheat on its own only from 1909.
CROPS = {
    "wheat": ("WHEAT", "WHEAT"),
    "corn": ("CORN", "CORN, GRAIN"),
    "sorghum": ("SORGHUM", "SORGHUM, GRAIN"),
    "soybeans": ("SOYBEANS", "SOYBEANS"),
}
KEEP = {"SOURCE_DESC": "SURVEY", "AGG_LEVEL_DESC": "STATE", "STATE_ALPHA": "KS", "DOMAIN_DESC": "TOTAL",
        "FREQ_DESC": "ANNUAL", "REFERENCE_PERIOD_DESC": "YEAR"}
ROOT = pathlib.Path(__file__).resolve().parent.parent


def number(text):
    value = float(text.replace(",", ""))
    return int(value) if value.is_integer() else value


def read_bulk(path):
    found = {}
    with open(path, encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle, delimiter="\t", quoting=csv.QUOTE_NONE):
            if any(row[key] != value for key, value in KEEP.items()):
                continue
            key = (row["SHORT_DESC"], int(row["YEAR"]))
            if key in found:
                raise SystemExit(f"Repeated row: {key}")
            found[key] = row["VALUE"].strip()
    return found


def read_wheat_history(path):
    """{year: (planted or None, harvested, yield, production)} from the tables at the back of the booklet."""
    rows = {}
    for year, rest in re.findall(r"^\s*(1[89]\d\d|20\d\d)…+\s+(.*)$", pathlib.Path(path).read_text("utf-8"), re.M):
        values = [number(cell) for cell in rest.split() if re.fullmatch(r"[\d,]+(?:\.\d+)?", cell)]
        # The price column starts with "$", so what comes before it is three or four plain numbers.
        before_price = [number(cell) for cell in rest.split("$")[0].split()] if "$" in rest else values
        planted, (harvested, per_acre, production) = (before_price[0] * 1000 if len(before_price) == 4 else None), before_price[-3:]
        rows[int(year)] = (planted, harvested * 1000, per_acre, production * 1000)
    return rows


def build(bulk, history, source):
    years = range(FIRST, LAST + 1)
    crops = {}
    for crop, (planted, grain) in CROPS.items():
        names = {"planted": f"{planted} - ACRES PLANTED", "harvested": f"{grain} - ACRES HARVESTED",
                 "yield": f"{grain} - YIELD, MEASURED IN BU / ACRE", "production": f"{grain} - PRODUCTION, MEASURED IN BU"}
        crops[crop] = {measure: [number(bulk[name, year]) if (name, year) in bulk else None for year in years]
                       for measure, name in names.items()}
    wheat = crops["wheat"]
    for i, year in enumerate(years):
        if year > max(history) and year == LAST:
            continue  # The booklet comes out later than the January report, so its newest year may be missing for a while.
        planted, *rest = history[year]
        if rest != [wheat["harvested"][i], wheat["yield"][i], wheat["production"][i]] or wheat["planted"][i] not in (None, planted):
            raise SystemExit(f"Wheat {year} differs between the bulk file and Kansas Wheat History")
        wheat["planted"][i] = planted
    for crop, series in crops.items():
        for i, year in enumerate(years):
            grain = [series[measure][i] for measure in ("harvested", "yield", "production")]
            if None in grain:
                if any(value is not None for value in grain):
                    raise SystemExit(f"{crop} {year} is only partly reported")
            # Published yields are rounded, so a small crop can be off by a few percent.
            elif abs(grain[0] * grain[1] - grain[2]) > max(0.02 * grain[2], 1000):
                raise SystemExit(f"{crop} {year}: area times yield does not give the published production")
    return {"source": source, "years": [FIRST, LAST], "crops": crops}


def write_csv(data, path):
    with open(path, "w", encoding="utf-8", newline="") as handle:
        out = csv.writer(handle, lineterminator="\n")
        out.writerow(["year", "crop", "acres_planted_all_purposes", "acres_harvested_for_grain", "yield_bushels_per_acre", "production_bushels"])
        for i in range(LAST - FIRST + 1):
            for crop, series in data["crops"].items():
                values = [series[measure][i] for measure in ("planted", "harvested", "yield", "production")]
                if any(value is not None for value in values):
                    out.writerow([FIRST + i, crop, *("" if value is None else value for value in values)])


if __name__ == "__main__":
    if len(sys.argv) != 6:
        raise SystemExit(__doc__)
    tsv, digest, booklet, url, captured = sys.argv[1:]
    source = {"url": url, "sha256": pathlib.Path(digest).read_text().split()[0], "capturedAt": captured}
    data = build(read_bulk(tsv), read_wheat_history(booklet), source)
    (ROOT / "app/labs/harvest-since-1866/crops.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", "utf-8")
    write_csv(data, ROOT / "public/data/kansas-statewide-crops/v1/kansas_crops_since_1866.csv")
    print({crop: sum(value is not None for value in series["production"]) for crop, series in data["crops"].items()})
