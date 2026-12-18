"""Kansas county climate history: NOAA nClimDiv county temperature, precipitation and drought, 1895-2025.

Built with the county-history pipeline pattern. It reads four county files of NOAA's monthly U.S.
Climate Divisional Database (nClimDiv), keeps the 105 Kansas counties, and writes:

* ``county_climate_annual.csv``: one row per county and year, 1895-2025, with the annual mean
  temperature, the summer (June-August) mean temperature, the annual mean of the monthly maximum
  temperature, total precipitation, and the annual mean and lowest monthly Palmer Drought Severity
  Index (PDSI);
* ``county_climate_normals.csv``: one row per county and month with the 1991-2020 means, the same
  30-year period NOAA uses for its climate normals.

nClimDiv county values are not station readings. NOAA grids GHCN-Daily station data at about 5 km,
adjusts temperatures for known biases, and averages the grid over each county (Vose et al. 2014,
doi:10.1175/JAMC-D-13-0248.1). Treat them as NOAA's modelled county estimates.

NOAA keeps only the latest monthly edition at the pinned URLs and revises the two most recent
calendar years each month, so a later capture needs a reviewed re-pin and a new version.

Commands, as in ``kansas_county_history.py``:

  capture  Check source files you downloaded against their pinned SHA-256 digests. Atmosphere pipeline
           stages do not fetch from the network (tests/domains/atmosphere/test_dryrun_no_live_fetch.py),
           so download the pinned URLs first, for example with ``curl -O``; capture prints them.
  build    Turn the captured files into the processed dataset (standard library only).
  verify   Re-check the committed dataset with the standard library only.

Usage::

    python pipelines/domains/atmosphere/kansas_county_climate.py capture RAW_DIR
    python pipelines/domains/atmosphere/kansas_county_climate.py build RAW_DIR
    python pipelines/domains/atmosphere/kansas_county_climate.py verify
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DATASET_ID = "kansas-county-climate"
VERSION = "v1"
OUT_DIR = REPO_ROOT / "data/processed/atmosphere" / DATASET_ID / VERSION
COUNTY_RELEASE = REPO_ROOT / "data/processed/settlements-infrastructure/kansas-county-history/v1"
GENERATOR = "pipelines/domains/atmosphere/kansas_county_climate.py"
KANSAS_STATE_CODE = "14"  # nClimDiv's own alphabetical state code, not the FIPS code 20
FIRST_YEAR, LAST_YEAR = 1895, 2025  # the last complete calendar year in the edition
NORMALS = (1991, 2020)
BASELINE = (1901, 2000)  # NOAA's usual reference period for anomalies; recorded in the report


@dataclass(frozen=True)
class Source:
    key: str
    element: str
    url: str
    sha256: str
    title: str
    missing: float


BASE_URL = "https://www.ncei.noaa.gov/monitoring-content/data/us/climdiv/monthly/current/"
EDITION = "v1.0.0-20261207"
PUBLISHER = "NOAA National Centers for Environmental Information (NCEI)"
LICENSE = "U.S. Government work; public domain"
CITATION = ("Vose, R. S., et al. (2014). NOAA Monthly U.S. Climate Divisional Database (NClimDiv). "
            "NOAA National Centers for Environmental Information. doi:10.7289/V5M32STR")
SOURCES = (
    Source("tmpccy", "02", BASE_URL + f"climdiv-tmpccy-{EDITION}",
           "69183a4493a51af39f9b977c21ac4fa550ecba38c9f8ac3d0ec37c2eab8958ca",
           "nClimDiv county monthly average temperature (deg F)", -99.9),
    Source("tmaxcy", "27", BASE_URL + f"climdiv-tmaxcy-{EDITION}",
           "1d729201336f9f57a061460497392fb5c33fe77a18f0e81e24fce3f6290cb31a",
           "nClimDiv county monthly maximum temperature (deg F)", -99.9),
    Source("pcpncy", "01", BASE_URL + f"climdiv-pcpncy-{EDITION}",
           "88a1bd857c3e458eaa686703e035cc72abbee32b50da16993c88c214911ea5b6",
           "nClimDiv county monthly precipitation (inches)", -9.99),
    Source("pdsicy", "05", BASE_URL + f"climdiv-pdsicy-{EDITION}",
           "ac305beee8435b90995914ba8601e9ae09395486e1dfcb199db25f5bad2137d7",
           "nClimDiv county monthly Palmer Drought Severity Index", -99.99),
)
SOURCE_BY_KEY = {source.key: source for source in SOURCES}

OUTPUT_FILES = ("county_climate_annual.csv", "county_climate_normals.csv", "validation_report.json")
ANNUAL_FIELDS = ("fips", "county", "year", "temp_mean_f", "temp_summer_mean_f", "temp_max_mean_f",
                 "precip_in", "pdsi_mean", "pdsi_min")
NORMAL_FIELDS = ("fips", "county", "month", "temp_mean_f", "temp_max_mean_f", "precip_in", "pdsi_mean")
RANGES = {  # plausible bounds for Kansas monthly county values
    "tmpccy": (-10.0, 100.0),
    "tmaxcy": (0.0, 115.0),
    "pcpncy": (0.0, 30.0),
    "pdsicy": (-12.0, 15.0),
}


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 16), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _source_path(raw_dir: Path, source: Source) -> Path:
    return raw_dir / Path(source.url).name


def capture(raw_dir: Path) -> None:
    missing = [source for source in SOURCES if not _source_path(raw_dir, source).exists()]
    if missing:
        lines = "\n".join(f"  curl -fL -o {_source_path(raw_dir, source)} {source.url}" for source in missing)
        raise SystemExit(f"download the pinned files first (this stage makes no network calls):\n{lines}")
    for source in SOURCES:
        target = _source_path(raw_dir, source)
        actual = sha256_file(target)
        if actual != source.sha256:
            raise SystemExit(f"{target.name}: sha256 {actual} does not match pinned {source.sha256}. "
                             "NOAA replaces these files every month; review the new edition before re-pinning.")
        print(f"ok {target.name} sha256:{actual}")


def _check_raw(raw_dir: Path) -> None:
    for source in SOURCES:
        path = _source_path(raw_dir, source)
        if not path.exists() or sha256_file(path) != source.sha256:
            raise SystemExit(f"{path} is missing or differs from the pinned digest; run capture first")


def _counties() -> dict[str, str]:
    with (COUNTY_RELEASE / "county_versions.csv").open(encoding="utf-8", newline="") as handle:
        return {row["fips"]: row["name"].title().replace("Mcpherson", "McPherson")
                for row in csv.DictReader(handle) if row["end_date"] == "2000-12-31"}


def parse_line(line: str, source: Source) -> tuple[str, int, list[float | None]] | None:
    """One fixed-width nClimDiv county record: (county FIPS, year, 12 monthly values or None)."""
    if line[:2] != KANSAS_STATE_CODE:
        return None
    if len(line.rstrip("\n")) < 95:
        raise SystemExit(f"{source.key}: short record {line!r}")
    if line[5:7] != source.element:
        raise SystemExit(f"{source.key}: element {line[5:7]} in a file of element {source.element}")
    fips = "20" + line[2:5]
    year = int(line[7:11])
    values: list[float | None] = []
    for month in range(12):
        value = float(line[11 + 7 * month: 18 + 7 * month])
        values.append(None if value <= source.missing + 0.001 else value)
    return fips, year, values


def _read(raw_dir: Path, source: Source) -> dict[tuple[str, int], list[float | None]]:
    out: dict[tuple[str, int], list[float | None]] = {}
    with _source_path(raw_dir, source).open(encoding="ascii") as handle:
        for line in handle:
            parsed = parse_line(line, source)
            if parsed is None:
                continue
            fips, year, values = parsed
            if (fips, year) in out:
                raise SystemExit(f"{source.key}: duplicate record {fips} {year}")
            out[(fips, year)] = values
    return out


def _mean(values) -> float:
    return sum(values) / len(values)


def build(raw_dir: Path) -> None:
    _check_raw(raw_dir)
    counties = _counties()
    series = {source.key: _read(raw_dir, source) for source in SOURCES}

    latest_year = max(year for (_, year) in series["tmpccy"])
    partial = {key: sorted({year for (_, year), vals in data.items() if None in vals}) for key, data in series.items()}
    for key, data in series.items():
        found = {fips for (fips, _) in data}
        if found != set(counties):
            raise SystemExit(f"{key}: counties {sorted(found ^ set(counties))} differ from the 105 current counties")
        low, high = RANGES[key]
        for (fips, year), values in data.items():
            if FIRST_YEAR <= year <= LAST_YEAR and None in values:
                raise SystemExit(f"{key}: {fips} {year} has a missing month inside the release period")
            for value in values:
                if value is not None and not low <= value <= high:
                    raise SystemExit(f"{key}: {fips} {year} value {value} outside {low}..{high}")

    annual = []
    for fips in sorted(counties):
        for year in range(FIRST_YEAR, LAST_YEAR + 1):
            temp = series["tmpccy"][(fips, year)]
            tmax = series["tmaxcy"][(fips, year)]
            rain = series["pcpncy"][(fips, year)]
            pdsi = series["pdsicy"][(fips, year)]
            annual.append({
                "fips": fips, "county": counties[fips], "year": year,
                "temp_mean_f": f"{_mean(temp):.2f}",
                "temp_summer_mean_f": f"{_mean(temp[5:8]):.2f}",
                "temp_max_mean_f": f"{_mean(tmax):.2f}",
                "precip_in": f"{sum(rain):.2f}",
                "pdsi_mean": f"{_mean(pdsi):.2f}",
                "pdsi_min": f"{min(pdsi):.2f}",
            })

    normals = []
    years = range(NORMALS[0], NORMALS[1] + 1)
    for fips in sorted(counties):
        for month in range(12):
            def avg(key):
                return _mean([series[key][(fips, y)][month] for y in years])
            normals.append({"fips": fips, "county": counties[fips], "month": month + 1,
                            "temp_mean_f": f"{avg('tmpccy'):.2f}", "temp_max_mean_f": f"{avg('tmaxcy'):.2f}",
                            "precip_in": f"{avg('pcpncy'):.2f}", "pdsi_mean": f"{avg('pdsicy'):.2f}"})

    def county_mean(field, first, last):
        rows = [float(r[field]) for r in annual if first <= r["year"] <= last]
        return round(_mean(rows), 2)

    hottest = max(annual, key=lambda r: float(r["temp_summer_mean_f"]))
    driest = min(annual, key=lambda r: float(r["precip_in"]))
    wettest = max(annual, key=lambda r: float(r["precip_in"]))
    lowest_pdsi = min(annual, key=lambda r: float(r["pdsi_min"]))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for name, fields, rows in (("county_climate_annual.csv", ANNUAL_FIELDS, annual),
                               ("county_climate_normals.csv", NORMAL_FIELDS, normals)):
        with (OUT_DIR / name).open("w", encoding="utf-8", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fields, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)

    def pick(row, field):
        return {"fips": row["fips"], "county": row["county"], "year": row["year"], field: float(row[field])}

    report = {
        "dataset_id": DATASET_ID,
        "version": VERSION,
        "edition": EDITION,
        "counties": len(counties),
        "years": [FIRST_YEAR, LAST_YEAR],
        "annual_rows": len(annual),
        "normals_rows": len(normals),
        "normals_period": list(NORMALS),
        "baseline_period": list(BASELINE),
        "source_latest_year": latest_year,
        "source_partial_years": partial,
        "mean_of_counties": {
            "temp_mean_f_1901_2000": county_mean("temp_mean_f", *BASELINE),
            "temp_mean_f_1991_2020": county_mean("temp_mean_f", *NORMALS),
            "precip_in_1901_2000": county_mean("precip_in", *BASELINE),
            "precip_in_1991_2020": county_mean("precip_in", *NORMALS),
        },
        "extremes": {
            "hottest_summer": pick(hottest, "temp_summer_mean_f"),
            "driest_year": pick(driest, "precip_in"),
            "wettest_year": pick(wettest, "precip_in"),
            "lowest_monthly_pdsi": pick(lowest_pdsi, "pdsi_min"),
        },
        "notes": [
            "Values are NOAA nClimDiv county estimates: GHCN-Daily station data gridded at about 5 km, "
            "temperature bias-adjusted, and area-averaged over each county. They are modelled, not station readings.",
            "Temperatures are degrees Fahrenheit; precipitation is inches; PDSI is unitless (below -3 is severe drought).",
            "Annual values are computed here from NOAA's twelve monthly values: means for temperature and PDSI, "
            "the sum for precipitation, and June-August for the summer mean.",
            f"The {latest_year} values in the source are incomplete and are left out; NOAA revises the two most "
            "recent years every month.",
            "Mean-of-counties figures are unweighted averages across the 105 counties, not a statewide series.",
        ],
    }
    (OUT_DIR / "validation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    sums = "".join(f"{sha256_file(OUT_DIR / name)}  {name}\n" for name in sorted(OUTPUT_FILES))
    (OUT_DIR / "sha256sums.txt").write_text(sums, encoding="utf-8")
    print(f"built {len(annual)} county-years and {len(normals)} county-months")


def verify(out_dir: Path = OUT_DIR) -> list[str]:
    """Return a list of problems with the committed dataset; empty means it passes."""
    problems: list[str] = []
    sums_path = out_dir / "sha256sums.txt"
    if not sums_path.exists():
        return [f"{sums_path} is missing"]
    listed = {}
    for line in sums_path.read_text(encoding="utf-8").splitlines():
        digest, name = line.split(maxsplit=1)
        listed[name] = digest
    if sorted(listed) != sorted(OUTPUT_FILES):
        problems.append(f"sha256sums.txt lists {sorted(listed)}, expected {sorted(OUTPUT_FILES)}")
    for name, digest in listed.items():
        path = out_dir / name
        if not path.exists() or sha256_file(path) != digest:
            problems.append(f"{name}: checksum mismatch")
    if problems:
        return problems

    counties = _counties()
    report = json.loads((out_dir / "validation_report.json").read_text(encoding="utf-8"))
    with (out_dir / "county_climate_annual.csv").open(encoding="utf-8", newline="") as handle:
        annual = list(csv.DictReader(handle))
    with (out_dir / "county_climate_normals.csv").open(encoding="utf-8", newline="") as handle:
        normals = list(csv.DictReader(handle))

    expected = [(f, str(y)) for f in sorted(counties) for y in range(FIRST_YEAR, LAST_YEAR + 1)]
    if [(r["fips"], r["year"]) for r in annual] != expected:
        problems.append("county_climate_annual.csv must have one row per county and year 1895-2025, in order")
    expected = [(f, str(m)) for f in sorted(counties) for m in range(1, 13)]
    if [(r["fips"], r["month"]) for r in normals] != expected:
        problems.append("county_climate_normals.csv must have twelve months per county, in order")
    if report["annual_rows"] != len(annual) or report["normals_rows"] != len(normals):
        problems.append("row counts disagree with the validation report")
    if report["source_latest_year"] <= LAST_YEAR:
        problems.append("the release must stop before the source's incomplete latest year")

    for r in annual:
        if r["county"] != counties.get(r["fips"]):
            problems.append(f"{r['fips']}: county name {r['county']!r} does not match county history")
            break
        temp, summer, tmax = float(r["temp_mean_f"]), float(r["temp_summer_mean_f"]), float(r["temp_max_mean_f"])
        if not (40 <= temp <= 65 and temp < summer and temp < tmax):
            problems.append(f"{r['fips']} {r['year']}: temperatures out of order or range")
        if not 3 <= float(r["precip_in"]) <= 70:
            problems.append(f"{r['fips']} {r['year']}: precipitation out of range")
        if not float(r["pdsi_min"]) <= float(r["pdsi_mean"]):
            problems.append(f"{r['fips']} {r['year']}: lowest PDSI above the mean")

    by_county: dict[str, list[float]] = {}
    for r in annual:
        if NORMALS[0] <= int(r["year"]) <= NORMALS[1]:
            by_county.setdefault(r["fips"], []).append(float(r["precip_in"]))
    for fips, totals in by_county.items():
        normal_total = sum(float(n["precip_in"]) for n in normals if n["fips"] == fips)
        if abs(normal_total - _mean(totals)) > 0.1:  # twelve rounded monthly means against the annual mean
            problems.append(f"{fips}: monthly normals do not add up to the 1991-2020 annual precipitation")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("capture", "build"):
        cmd = sub.add_parser(name)
        cmd.add_argument("raw_dir", type=Path)
    sub.add_parser("verify")
    args = parser.parse_args(argv)
    if args.command == "capture":
        capture(args.raw_dir)
    elif args.command == "build":
        build(args.raw_dir)
    else:
        problems = verify()
        for problem in problems:
            print(problem, file=sys.stderr)
        if problems:
            return 1
        print(f"verified {OUT_DIR.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
