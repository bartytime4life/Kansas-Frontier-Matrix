"""Parse the published totals in KBI's 2025 Crime Index text layout."""

from collections import Counter
from datetime import date
import re


_FIELDS = (
    "estimated_population", "index_offenses", "index_rate_per_1000",
    "violent_offenses", "violent_rate_per_1000", "murder", "rape", "robbery",
    "aggravated_assault_battery", "property_offenses", "property_rate_per_1000",
    "burglary", "theft", "motor_vehicle_theft", "arson",
)
_RATES = {field for field in _FIELDS if field.endswith("_per_1000")}
_SPECIAL = {
    "State Agencies": "State Agencies Total",
    "University Police": "University Totals",
    "Tribal Police Agencies": "Tribal Police Totals",
}
_COUNTY = re.compile(r"(.+ County)\s+(\d{5})")
_INT = re.compile(r"\d+|\d{1,3}(?:,\d{3})+")
_RATE = re.compile(r"\d+\.\d+")
_FOOTNOTES = re.compile(r"(?:\s(?:2|3|4|5|6|8|10))+$")
_PARTS = {
    "index_offenses": ("violent_offenses", "property_offenses"),
    "violent_offenses": ("murder", "rape", "robbery", "aggravated_assault_battery"),
    "property_offenses": ("burglary", "theft", "motor_vehicle_theft"),
}


def _number(value, pattern, convert):
    if value == "NA":
        return None
    if not pattern.fullmatch(value):
        raise ValueError(f"Invalid KBI number: {value!r}")
    return convert(value.replace(",", ""))


def _totals(cells, fields=_FIELDS):
    if len(cells) != len(fields):
        raise ValueError(f"Expected {len(fields)} KBI cells, received {len(cells)}")
    values = {field: None for field in _FIELDS}
    for field, cell in zip(fields, cells):
        values[field] = _number(cell, _RATE, float) if field in _RATES else _number(cell, _INT, int)
    for total, components in _PARTS.items():
        parts = [values[field] for field in components]
        if values[total] is not None and None not in parts and sum(parts) != values[total]:
            raise ValueError(f"KBI published components do not reconcile for {total}")
    return values


def _record_agency(line, coverage, year):
    cells = re.split(r"\s{2,}", line)
    marker = _FOOTNOTES.search(cells[0])
    footnotes = set(marker.group().split()) if marker else set()
    status = cells[-1]
    if re.fullmatch(rf"Agency did not report(?: data)? in {year}", status):
        coverage["nonreporting_agencies"] += 1
    elif status.startswith("Covered by "):
        coverage["covered_by_another_agency"] += 1
    else:
        # Two named Sedgwick agencies have an empty population cell before the months column.
        if len(cells) == 17:
            month_cell = cells[2]
        elif len(cells) == 16 and cells[0].startswith(("Sedgwick Co Fire Dept Arson Inv ", "Goddard USD 265")):
            month_cell = cells[1]
        else:
            raise ValueError(f"Unrecognized KBI reporting-agency row: {line!r}")
        if not re.fullmatch(r"[1-9]|1[0-2]", month_cell):
            raise ValueError(f"Invalid KBI months-reported cell: {month_cell!r}")
        coverage[f"months_{month_cell}"] += 1
    coverage["incomplete_agencies_marked"] += int("3" in footnotes)
    coverage["partial_summary_agencies_marked"] += int("5" in footnotes)


def _coverage(counter):
    months = {str(month): counter[f"months_{month}"] for month in range(1, 13)
              if counter[f"months_{month}"]}
    nonreporting = counter["nonreporting_agencies"]
    covered = counter["covered_by_another_agency"]
    return {
        "listed_agencies": sum(months.values()) + nonreporting + covered,
        "agencies_with_reported_months": sum(months.values()),
        "agencies_by_months_reported": months,
        "nonreporting_agencies": nonreporting,
        "covered_by_another_agency": covered,
        "incomplete_agencies_marked": counter["incomplete_agencies_marked"],
        "partial_summary_agencies_marked": counter["partial_summary_agencies_marked"],
    }


def _state_note(layout, expression, field):
    matches = re.findall(expression, layout)
    if len(matches) != 1:
        raise ValueError(f"Expected one KBI note for {field}")
    return matches[0]


def parse(layout: str, year: int) -> list[dict]:
    """Return official county and Kansas totals from ``pdftotext -layout`` output.

    KBI county codes are provider identifiers. Rates marked NA and physically
    blank cells remain null. Published zeros remain numeric, even where the
    agency coverage counters show no agencies reported data.
    """
    if type(year) is not int or year != 2025:
        raise ValueError("Only the verified 2025 KBI layout is supported")
    split_date = _state_note(layout, r"Data is as of (\d+/\d+/\d{4})", "data_as_of")
    month, day, cutoff_year = map(int, split_date.split("/"))
    data_as_of = date(cutoff_year, month, day).isoformat()
    total_population = _number(_state_note(
        layout, rf"entire state estimated population for {year} is ([\d,]+)\.",
        "statewide_estimated_population"), _INT, int)
    population_not_covered = _number(_state_note(
        layout, r"Percent of Population Not Covered:\s+([\d.]+)%",
        "percent_population_not_covered"), _RATE, float)
    counties = []
    special = {}
    state = None
    statewide_coverage = Counter()

    for page_no, page in enumerate(layout.split("\f"), 1):
        if not re.search(r"^\s*Reporting Agency\s+Population2\s+Reported\s+Total", page, re.M):
            continue
        if not re.search(rf"^\s*{year} Crime Index 1\s*$", page, re.M):
            raise ValueError(f"Unexpected KBI table year on page {page_no}")
        group = None
        found_header = False
        for line in map(str.strip, page.splitlines()):
            if not found_header:
                found_header = line.startswith("Reporting Agency")
                continue
            if not line:
                continue
            if line.startswith("NOTES:") or line == f"Page {page_no}":
                break
            county = _COUNTY.fullmatch(line)
            cells = re.split(r"\s{2,}", line)
            label = cells[0]
            if county or line in _SPECIAL:
                if group is not None:
                    raise ValueError(f"KBI reporting block lacks its total on page {page_no}")
                group = county.groups() if county else (line, None)
                coverage = Counter()
            elif label == "County Total":
                if group is None or group[1] is None:
                    raise ValueError(f"KBI total lacks its county heading on page {page_no}")
                name, code = group
                fields = _FIELDS
                if code == "09800" and len(cells) == 12:
                    # Trego omits the four trailing property subtype cells in the 2025 edition.
                    fields = _FIELDS[:-4]
                counties.append({
                    "year": year, "geography_level": "county", "geography_name": name,
                    "kbi_county_code": code, "data_as_of": data_as_of, "source_page": page_no,
                    "statewide_estimated_population": None, "percent_population_not_covered": None,
                    "reporting_coverage": _coverage(coverage), **_totals(cells[1:], fields),
                })
                statewide_coverage.update(coverage)
                group = None
            elif group is not None and _SPECIAL.get(group[0]) == label:
                if label in special:
                    raise ValueError(f"Duplicate KBI aggregate {label}")
                fields = _FIELDS
                if label == "State Agencies Total":
                    fields = tuple(field for field in fields if field != "estimated_population" and field not in _RATES)
                special[label] = _totals(cells[1:], fields)
                statewide_coverage.update(coverage)
                group = None
            elif label == "State Total 9":
                if state is not None or group is not None:
                    raise ValueError(f"Unexpected KBI state total on page {page_no}")
                state = {
                    "year": year, "geography_level": "state", "geography_name": "Kansas",
                    "kbi_county_code": None, "data_as_of": data_as_of, "source_page": page_no,
                    "statewide_estimated_population": total_population,
                    "percent_population_not_covered": population_not_covered,
                    "reporting_coverage": _coverage(statewide_coverage), **_totals(cells[1:]),
                }
            elif group is not None:
                _record_agency(line, coverage, year)
            else:
                raise ValueError(f"Unrecognized text in KBI data table on page {page_no}: {line!r}")
        if group is not None:
            raise ValueError(f"KBI data table ended before the total on page {page_no}")

    if [r["kbi_county_code"] for r in counties] != [f"{code:03d}00" for code in range(1, 106)]:
        raise ValueError("Expected each of the 105 KBI county codes once in publisher order")
    if len({r["geography_name"] for r in counties}) != 105 or state is None or set(special) != set(_SPECIAL.values()):
        raise ValueError("Missing or duplicate KBI county, state or special jurisdiction totals")
    for field in _FIELDS:
        if field in _RATES:
            continue
        reported = [row[field] for row in (*counties, *special.values()) if row[field] is not None]
        if sum(reported) != state[field]:
            raise ValueError(f"KBI county and separate jurisdiction totals do not reconcile for {field}")
    return [state, *counties]
