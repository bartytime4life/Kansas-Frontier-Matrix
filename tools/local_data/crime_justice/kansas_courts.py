"""Parse Kansas Judicial Branch annual aggregate criminal disposition tables."""

import re


SOURCE_INDEX = "https://kscourts.gov/Cases-Decisions/Case-Statistics"
SOURCE_URLS = {
    year: (
        "https://www.kscourts.gov/KSCourts/media/KsCourts/Case%20Statistics/"
        f"Annual%20Reports/{year}/CriminalDispositions{year % 100}.pdf"
    )
    for year in (2025, 2026)
}
CASE_TYPES = {"Felonies": "felony", "Misdemeanors": "misdemeanor"}
MEASURES = (
    "deferred_adjudication_or_diversion", "dismissals", "guilty_pleas", "other_dispositions",
    "jury_trials", "bench_trials", "disposition_count", "guilty_pleas_after_trial_start",
    "mistrials", "trial_acquittals", "trial_convictions",
)
HEADER_COLUMNS = {
    2025: (
        "Deferred",
        "Adjud./ Trials by Trials to Glty Plea Trial Trial",
        "Diversion Dismissals Guilty Pleas Other Jury Court Total after Start Mistrials Acqtls. Convicts.",
    ),
    2026: (
        "Glty",
        "Deferred",
        "Trials by Trials to Plea Trial Trial",
        "Adjud./ Dismissals Guilty Pleas Other Total Mistrials",
        "Jury Court after Acqtls. Convicts.",
        "Diversion",
        "Start",
    ),
}
DISTRICT = re.compile(r"District ([0-9]{2})")
TABLE_ROW = re.compile(r"([A-Za-z][A-Za-z.' -]*?)\s{2,}(.+)")
INTEGER = re.compile(r"(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)")
MARKERS = {"-", "--", "—", "–", "*", "N/A", "NA", "...", "…", "(D)", "(S)", "(X)"}


def _read_row(line, location):
    match = TABLE_ROW.fullmatch(line)
    if match is None:
        raise ValueError(f"{location}: unrecognized disposition row")
    name, fields = match[1], match[2].split()
    if len(fields) != len(MEASURES):
        raise ValueError(f"{location}: expected {len(MEASURES)} cells for {name}, found {len(fields)}")
    counts, markers = {}, {}
    for measure, value in zip(MEASURES, fields, strict=True):
        if INTEGER.fullmatch(value):
            counts[measure] = int(value.replace(",", ""))
        elif value in MARKERS:
            counts[measure] = None
            markers[measure] = value
        else:
            raise ValueError(f"{location}: unrecognized value for {measure}")
    dispositions = [counts[measure] for measure in MEASURES[:7]]
    if None not in dispositions and sum(dispositions[:6]) != dispositions[6]:
        raise ValueError(f"{location}: disposition columns do not add to the published total")
    return name, counts, markers


def _sum_counts(rows):
    totals = {}
    for measure in MEASURES:
        counts = [row[measure] for row in rows]
        totals[measure] = sum(counts) if None not in counts else None
    return totals


def parse(layout: str, year: int) -> list[dict]:
    """Return felony and misdemeanor totals by district and statewide.

    Supply the original PDF text from `pdftotext -layout` with its page breaks.
    District rows use the published subtotal or its sole county's published row.
    Statewide rows add the 31 districts. Explicit source markers are preserved.
    An unaligned or missing cell fails validation instead of being read as zero.
    """
    if year not in HEADER_COLUMNS:
        raise ValueError(f"Kansas courts disposition layout is unverified for FY{year}")
    header = (
        "ANALYSIS OF CRIMINAL CASELOAD ACTIVITY",
        f"PERIOD ENDING JUNE 30, {year}, BY COUNTY, BY DISTRICT",
        "DISPOSITIONS TRIAL VERDICTS",
        *HEADER_COLUMNS[year],
    )
    groups = {}
    district = case_type = None
    for page_number, page in enumerate(layout.split("\f"), 1):
        lines = [line.strip() for line in page.splitlines() if line.strip()]
        if not lines:
            continue
        actual_header = tuple(" ".join(line.split()) for line in lines[:len(header)])
        if actual_header != header:
            raise ValueError(f"Page {page_number}: Kansas courts disposition headings changed")
        for line_number, line in enumerate(lines[len(header):], len(header) + 1):
            location = f"Page {page_number}, text row {line_number}"
            match = DISTRICT.fullmatch(line)
            if match:
                district = int(match[1])
                case_type = None
            elif line in CASE_TYPES:
                case_type = CASE_TYPES[line]
                group = (district, case_type)
                if district is None or group in groups:
                    raise ValueError(f"{location}: missing district or duplicate case group")
                groups[group] = []
            else:
                if case_type is None:
                    raise ValueError(f"{location}: disposition row outside a case group")
                groups[district, case_type].append(_read_row(line, location))

    districts = range(1, 32)
    if set(groups) != {(district, category) for district in districts for category in CASE_TYPES.values()}:
        raise ValueError("Expected felony and misdemeanor sections for all 31 judicial districts")

    results, statewide_counts = [], []
    for category in CASE_TYPES.values():
        counties_seen = set()
        district_counts = []
        for district in districts:
            rows = groups[district, category]
            county_rows = [(name, counts) for name, counts, _ in rows if name != "Total"]
            counties = {name for name, _ in county_rows}
            label = f"District {district:02d} {category}"
            if not counties or len(counties) != len(county_rows) or counties & counties_seen:
                raise ValueError(f"{label}: missing or duplicate county rows")
            counties_seen.update(counties)
            peer_category = "misdemeanor" if category == "felony" else "felony"
            if counties != {name for name, _, _ in groups[district, peer_category] if name != "Total"}:
                raise ValueError(f"{label}: the two case types list different counties")
            if len(county_rows) == 1:
                if len(rows) != 1:
                    raise ValueError(f"{label}: unexpected single-county subtotal")
                basis = "single_county_district"
            else:
                if len(rows) != len(county_rows) + 1 or rows[-1][0] != "Total":
                    raise ValueError(f"{label}: missing or duplicate published district subtotal")
                expected = _sum_counts([counts for _, counts in county_rows])
                if any(expected[m] is not None and rows[-1][1][m] is not None and expected[m] != rows[-1][1][m]
                       for m in MEASURES):
                    raise ValueError(f"{label}: county rows do not add to the published subtotal")
                basis = "published_district_total"
            _, counts, markers = rows[-1]
            district_counts.append(counts)
            results.append({"scope": "judicial_district", "fiscal_year": year, "district": district,
                            "case_type": category, **counts, "measurement_basis": basis,
                            "published_markers": markers})
        if len(counties_seen) != 105:
            raise ValueError(f"Expected all 105 Kansas counties for {category}")
        statewide_counts.append({"scope": "statewide", "fiscal_year": year, "district": None,
                                 "case_type": category, **_sum_counts(district_counts),
                                 "measurement_basis": "sum_of_districts", "published_markers": {}})
    return results + statewide_counts
