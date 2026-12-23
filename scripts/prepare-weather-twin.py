"""Builds app/labs/weather-twin/weather.json and its CSV download: monthly temperature and precipitation for
Kansas and its nine climate regions, from January 1895 to the newest month NOAA has published.

Source: NOAA NCEI nClimDiv, the statewide and divisional files. NOAA replaces them early each month:
  B=https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current; D=$(curl -sS $B/procdate.txt)
  for f in climdiv-{tmpc,pcpn}{st,dv}-v1.0.0-$D county-to-climdivs.txt; do curl -sSfO $B/$f; done
Usage: python3 scripts/prepare-weather-twin.py <folder with the five files> <edition, YYYYMMDD> <capture date>
"""
import csv
import hashlib
import json
import pathlib
import sys

BASE = "https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current/"
FIRST = 1895
STATE = "0140"  # NOAA's own number for Kansas is 14, not the Census 20.
REGIONS = dict(zip((f"140{i}" for i in range(1, 10)),
                   ("Northwest", "North Central", "Northeast", "West Central", "Central", "East Central", "Southwest", "South Central", "Southeast")))
ROOT = pathlib.Path(__file__).resolve().parent.parent


def read_months(text, codes, missing):
    """{area: [January 1895, February 1895, ...]}, ending at the newest published month."""
    rows = {code: {} for code in codes}
    for line in text.splitlines():
        if line[:4] in rows:
            rows[line[:4]][int(line[6:10])] = [float(line[10 + i * 7:17 + i * 7]) for i in range(12)]
    series = {}
    for code, years in rows.items():
        if sorted(years) != list(range(FIRST, max(years) + 1)):
            raise SystemExit(f"{code} is missing a year")
        values = [value for year in sorted(years) for value in years[year]]
        while values[-1] <= missing:
            values.pop()
        if any(value <= missing for value in values):
            raise SystemExit(f"{code} has a gap before its newest month")
        series[code] = values
    return series


def build(folder, edition, captured):
    names = {(element, level): f"climdiv-{element}{level}-v1.0.0-{edition}" for element in ("tmpc", "pcpn") for level in ("st", "dv")}
    files, text = [], {}
    for name in [*names.values(), "county-to-climdivs.txt"]:
        raw = (folder / name).read_bytes()
        files.append({"url": BASE + name, "sha256": hashlib.sha256(raw).hexdigest()})
        text[name] = raw.decode("ascii")
    series = {}
    for element, missing in (("tmpc", -99), ("pcpn", -9)):
        series[element] = read_months(text[names[element, "st"]], [STATE], missing) | read_months(text[names[element, "dv"]], REGIONS, missing)
    lengths = {len(values) for by_area in series.values() for values in by_area.values()}
    if len(lengths) != 1:
        raise SystemExit("The files do not all end at the same month")
    months = lengths.pop()
    counties = {row[0]: row[2] for row in (line.split() for line in text["county-to-climdivs.txt"].splitlines())
                if len(row) == 3 and row[0].startswith("20") and row[2] in REGIONS}
    if len(counties) != 105:
        raise SystemExit(f"{len(counties)} counties have a region")
    return {
        "source": {"edition": edition, "capturedAt": captured, "files": files},
        "first": FIRST, "months": months,
        "areas": [{"id": code, "name": name, "temp": series["tmpc"][code], "precip": series["pcpn"][code]}
                  for code, name in {STATE: "Kansas", **REGIONS}.items()],
        "counties": dict(sorted(counties.items())),
    }


def write_csv(data, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as handle:
        out = csv.writer(handle, lineterminator="\n")
        out.writerow(["area", "noaa_area_code", "year", "month", "mean_temperature_f", "precipitation_in"])
        for area in data["areas"]:
            for i in range(data["months"]):
                out.writerow([area["name"], area["id"], FIRST + i // 12, i % 12 + 1, area["temp"][i], f'{area["precip"][i]:.2f}'])


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise SystemExit(__doc__)
    data = build(pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3])
    (ROOT / "app/labs/weather-twin/weather.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", "utf-8")
    write_csv(data, ROOT / "public/data/kansas-weather-twin/v1/kansas_monthly_weather.csv")
    print(f'{len(data["areas"])} areas through {FIRST + (data["months"] - 1) // 12}-{(data["months"] - 1) % 12 + 1:02d}')
