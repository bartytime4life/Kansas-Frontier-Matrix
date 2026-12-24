"""Plain-language notes for the data catalog, one entry for each released dataset.

Only the words live here. Years, rows, sizes, checksums and licence terms are
read from the released files and their release records when the catalog is built,
and a released dataset or file without a note stops the build.
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from pathlib import Path

import gallery_charts as charts
from gallery_charts import ROOT


@dataclass(frozen=True)
class Note:
    dataset: str
    section: str
    name: str
    about: str
    know: str
    files: dict[str, str]
    years: tuple[str, str] | None = None  # the file and column that hold the years


NOTES: tuple[Note, ...] = (
    Note("kansas-county-climate", "Weather and hazards", "Climate by county",
         "Temperature, precipitation and drought for every county and year.",
         "These are NOAA’s county estimates, not readings from one weather station.",
         {"county_climate_annual.csv": "one county in one year",
          "county_climate_normals.csv": "one county in one month, averaged over 1991 to 2020"},
         ("county_climate_annual.csv", "year")),
    Note("kansas-county-storms", "Weather and hazards", "Storms and disaster declarations",
         "Storm records, deaths, injuries and damage by county, plus federal disaster declarations.",
         "NOAA recorded only tornadoes until 1954, and only tornadoes, thunderstorm wind and hail until 1995. "
         "Damage is in dollars of each year. The storm files are summaries, not a list of every storm.",
         {"county_storm_summary.csv": "one county, with its storms by kind, deaths, injuries and damage",
          "county_storm_by_decade.csv": "one kind of storm in one county and decade",
          "county_notable_events.csv": "one storm; up to five of the most harmful in each county",
          "fema_declarations.csv": "one federal declaration in one county or area"}),
    Note("kansas-county-earthquakes", "Weather and hazards", "Earthquakes",
         "Every located Kansas earthquake: time, place, depth and magnitude.",
         "Early years had fewer instruments, so small earthquakes were missed.",
         {"county_earthquakes.csv": "one earthquake",
          "county_earthquake_summary.csv": "one county, with its largest earthquake",
          "county_earthquakes_by_year.csv": "one county in one year; years with none are left out"},
         ("county_earthquakes_by_year.csv", "year")),
    Note("kansas-watersheds", "Water", "Watersheds and stream gauges",
         "Every small watershed that touches Kansas, the one it drains into, and the stream gauges inside it.",
         "Watershed shapes are simplified for display. Do not use them for survey or legal lines.",
         {"watersheds.csv": "one watershed",
          "gauges.csv": "one stream gauge, with the dates it has reported",
          "watersheds.geojson": "one watershed shape, for mapping software"}),
    Note("kansas-river-flow", "Water", "River flow",
         "Average yearly flow at every Kansas stream gauge with at least one complete year.",
         "A water year runs from October to September. Only complete years are included.",
         {"gauge_annual_flow.csv": "one gauge in one water year, in cubic feet per second",
          "gauges.csv": "one gauge: name, county, drainage area and usual yearly flow"},
         ("gauge_annual_flow.csv", "water_year")),
    Note("kansas-groundwater-levels", "Water", "Groundwater levels",
         "Winter depth to water at every Kansas well in the federal record.",
         "Wells were measured across the whole state only from 1961 to 2015. Other winters cover fewer places.",
         {"winter_levels.csv": "one well in one winter: depth to water in feet",
          "wells.csv": "one well: location, depth and the winters it was measured"},
         ("winter_levels.csv", "winter")),
    Note("kansas-county-population-estimates", "People and places", "Population by year",
         "People in each county every year, with births, deaths and moves for recent years.",
         "1980 is the census count. Every later year is a July 1 estimate.",
         {"county_population_years.csv": "one county in one year",
          "county_components_years.csv": "births, deaths and migration for one county in one year",
          "kansas_population_years.csv": "Kansas as a whole in one year"},
         ("county_population_years.csv", "year")),
    Note("kansas-county-history", "People and places", "County boundaries and census counts",
         "Every version of every county’s boundary, and each census count since 1860.",
         "The two boundary files are for non-commercial use only, with credit to the Newberry Library. "
         "Boundaries run to 2000 and census counts to 2020.",
         {"county_population.csv": "one county in one census",
          "county_versions.csv": "one version of a county, with dates, area and the law behind it",
          "county_boundaries.geojson": "the shape of one county in one period, for mapping software"}),
    Note("kansas-county-age", "People and places", "Age and sex",
         "Men and women in each five-year age group, for every county and year.",
         "Median age starts in 2010 and is blank before that.",
         {"county_age_summary_years.csv": "one county in one year: under 20, 20 to 64, 65 and older, and median age",
          "county_age_sex_years.csv": "one five-year age group in one county and year",
          "kansas_age_sex_years.csv": "one age group for Kansas as a whole in one year"},
         ("county_age_summary_years.csv", "year")),
    Note("kansas-places", "People and places", "Towns and places",
         "Cities, census-designated places and historical towns, with their census counts.",
         "Five places could not be matched to a county, so their county is blank.",
         {"places.csv": "one place: name, kind, county and location",
          "place_population.csv": "one place in one census",
          "places.lpf.geojson": "one place in the Linked Places format, for mapping software"},
         ("place_population.csv", "year")),
    Note("kansas-county-income", "Work and money", "Household income and poverty",
         "Median household income and the number of people in poverty, for every county.",
         "These are modeled estimates with a 90% range, in dollars of each year. There are none for 1994 or 1996.",
         {"county_income_years.csv": "one county in one year",
          "kansas_income_years.csv": "Kansas as a whole in one year"},
         ("county_income_years.csv", "year")),
    Note("kansas-county-health-insurance", "Work and money", "Health insurance",
         "People under 65 with no health insurance, by county, age and income.",
         "These are modeled estimates, each with a 90% margin of error. Rows with code 20000 are Kansas as a whole.",
         {"county_insurance_years.csv": "one age and income group in one county and year"},
         ("county_insurance_years.csv", "year")),
    Note("kansas-county-jobs", "Work and money", "Jobs by industry",
         "Private employers, jobs and payroll by industry in every county.",
         "Private employers only. Where the Census Bureau withheld a job count, the cell is blank and a range is given if there was one.",
         {"county_sector_years.csv": "one industry in one county and year, plus a total row",
          "sectors.csv": "one industry code and its meaning"},
         ("county_sector_years.csv", "year")),
    Note("kansas-county-housing-permits", "Work and money", "Homes permitted",
         "Homes approved for building each year, by county and size of building.",
         "Elk and Sheridan counties have no permit data. A missing row means no data, not zero homes.",
         {"county_permit_years.csv": "one county in one year: buildings, homes and value"},
         ("county_permit_years.csv", "year")),
    Note("kansas-county-farms", "Farms and land", "Farms",
         "Farms, acres and sales by county, and the share of land in farms.",
         "Only the percent of land in farms goes back to 2002. All other figures are for 2022.",
         {"county_farms.csv": "one county"}),
    Note("kansas-county-crops", "Farms and land", "Crops",
         "Acres, bushels and yields of wheat, corn, sorghum and soybeans, by county and year.",
         "Corn starts in 1958, and sorghum and soybeans in 1940. A blank means USDA did not publish the figure.",
         {"county_crop_years.csv": "one crop in one county and year"},
         ("county_crop_years.csv", "year")),
    Note("kansas-county-cattle", "Farms and land", "Cattle",
         "All cattle, beef cows, milk cows and cattle on feed in each county on January 1.",
         "A blank means USDA did not publish the figure. Cattle on feed end in 2013.",
         {"county_cattle_years.csv": "one county in one year"},
         ("county_cattle_years.csv", "year")),
)


@dataclass(frozen=True)
class File:
    name: str
    about: str
    path: str
    bytes: int
    rows: int | None  # None for map files


@dataclass(frozen=True)
class Dataset:
    note: Note
    domain: str
    folder: str
    record: str
    card: str
    years: str
    terms: str
    files: tuple[File, ...]
    publishers: tuple[str, ...]

    @property
    def rows(self) -> int:
        return sum(item.rows or 0 for item in self.files)

    @property
    def commercial(self) -> bool:
        return "-NC-" not in self.terms


def size(count: int) -> str:
    return f"{count / 1e6:.1f} MB" if count >= 1e6 else f"{max(1, round(count / 1e3))} KB"


def _years(note: Note, folder: Path, record: dict, capture: dict) -> str:
    """The period a dataset covers, taken from its own rows or records."""
    if note.years:
        name, column = note.years
        values = [int(row[column]) for row in charts.rows(f"{folder.relative_to(charts.DATA)}/{name}") if row[column]]
        return f"{min(values)} to {max(values)}"
    here = lambda name: charts.rows(f"{folder.relative_to(charts.DATA)}/{name}")
    if note.dataset == "kansas-county-storms":
        first, last = json.loads((folder / "validation_report.json").read_text(encoding="utf-8"))["storm_events_years"]
        return f"{first} to {last}"
    if note.dataset == "kansas-watersheds":
        captured = date.fromisoformat(capture["captured_on"])
        return f"as of {captured:%B} {captured.day}, {captured.year}"
    if note.dataset == "kansas-county-history":
        started = min(int(row["start_date"][:4]) for row in here("county_versions.csv"))
        return f"{started} to {max(int(row['year']) for row in here('county_population.csv'))}"
    if note.dataset == "kansas-county-farms":
        years = [int(column.rsplit("_", 1)[1]) for column in here("county_farms.csv")[0] if column[-4:].isdigit()]
        return f"{min(years)} to {max(years)}"
    raise ValueError(f"No rule for the years of {note.dataset}")


@lru_cache(maxsize=1)
def datasets() -> tuple[Dataset, ...]:
    """Every released dataset, in the order of the notes."""
    records = {}
    for path in sorted((ROOT / "release" / "manifests").glob("*/*.published.json")):
        record = json.loads(path.read_text(encoding="utf-8"))
        records[record["release_id"].split(":")[2]] = (path, record)
    missing = set(records) ^ {note.dataset for note in NOTES}
    if missing:
        raise ValueError(f"Released datasets and catalog notes differ: {', '.join(sorted(missing))}")
    out = []
    for note in NOTES:
        path, record = records[note.dataset]
        domain = path.parent.name
        folder = ROOT / record["release_scope"]["published_root"]
        capture = json.loads((ROOT / record["evidence_bundle_refs"][0]).read_text(encoding="utf-8"))
        released = {Path(item["artifact_ref"]).name: item["artifact_ref"] for item in record["artifacts"] if item["role"] == "DATASET"}
        if set(released) != set(note.files):
            raise ValueError(f"{note.dataset} released {sorted(released)} but the notes cover {sorted(note.files)}")
        files = []
        for name, about in note.files.items():
            target = ROOT / released[name]
            count = len(charts.rows(str(target.relative_to(charts.DATA)))) if target.suffix == ".csv" else None
            files.append(File(name, about, released[name], target.stat().st_size, count))
        card = f"docs/domains/{domain}/{note.dataset}.md"
        if not (ROOT / card).is_file():
            raise ValueError(f"No dataset card at {card}")
        publishers = tuple(dict.fromkeys(item.get("publisher") or capture["publisher"] for item in capture["sources"]))
        out.append(Dataset(note, domain, str(folder.relative_to(ROOT)), str(path.relative_to(ROOT)), card,
                           _years(note, folder, record, capture), record["release_scope"]["license"], tuple(files), publishers))
    return tuple(out)
