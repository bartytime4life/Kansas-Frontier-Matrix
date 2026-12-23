"""Builds app/labs/black-gold/oil-gas.json: Kansas oil and gas production by county, 1999-2025.

Source: Kansas Geological Survey county totals as printed in the Kansas Statistical Abstract (KU).
Each edition prints three years, and the newest is often incomplete, so every year is read from the
last readable edition that prints it. Editions are saved first, with pdftotext run beside them:
  curl -O https://ksdata.ku.edu/ksdata/ksah/KSA<n>.pdf && pdftotext -layout KSA<n>.pdf
Usage: python3 scripts/prepare-oil-gas-history.py <folder> <capture date, YYYY-MM-DD>
"""
import hashlib
import json
import pathlib
import re
import sys

EDITIONS = [n for n in range(36, 61) if n != 45]  # KSA45.pdf on the KU server is damaged and cannot be opened.
NUMBER = re.compile(r"(?<![\d,])(?:\d{1,3}(?:,\d{3})+|\d+)(?![\d,])|(?<=\s)-(?=\s|$)")
# Edition 44 prints these rows over each other. The figures are readable in the page's text layer, and
# with them the county sums match the printed state totals.
OVERPRINTED = {
    (44, "oil", "greeley"): "164,352 199,045 193,135 43 43 43",
    (44, "oil", "trego"): "801,438 792,032 747,202 525 554 545",
    (44, "gas", "kingman"): "8,593,922 8,604,970 7,843,090 754 771 778",
}
# 1999 and 2000 counties fall short of the printed total by at most 0.02% in the source itself.
TOLERANCE = 0.0002


def key(name):
    return name.lower().replace(" ", "")


def tables(text, edition, fips):
    """Yields (product, year, {county key or 'total': amount or None})."""
    product, years, found = None, None, {}
    for index, line in enumerate(text.replace("\f", "\n").split("\n")):
        title = re.search(r"(Oil|Gas) Production and (?:Number of )?Producing", line, re.I)
        if title and "..." not in line and index > 1500:
            product, years = title[1].lower(), None
            continue
        if product and years is None:
            printed = re.findall(r"(?<!\d)((?:19|20)\d\d)[a-z]?(?!\d)", line)
            if len(printed) == 6 and printed[:3] == printed[3:]:
                years = [int(year) for year in printed[:3]]
            continue
        if not product:
            continue
        if re.match(r"\s*(Source|Note)", line):
            product = None
            continue
        row = re.match(r"\s*([A-Z][A-Za-z ]*?[a-z])\*?\s{2,}(.*)$", line)
        if not row or (key(row[1]) not in fips and key(row[1]) != "total"):
            continue
        cells = OVERPRINTED.get((edition, product, key(row[1])), re.sub(r"(\d)\.0\b", r"\1", row[2]))
        values = NUMBER.findall(f" {cells} ")
        if len(values) != 6:
            continue  # An unreadable row leaves its table short of the printed total, which main() refuses.
        for year, value in zip(years, values):
            found.setdefault((product, year), {})[key(row[1])] = None if value == "-" else int(value.replace(",", ""))
    return found


def statewide(text):
    rows = re.findall(r"^\s*(19[7-9]\d|20[0-2]\d)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s*$", text, re.M)
    number = lambda cell: int(cell.replace(",", ""))
    kept = [r for r in rows if number(r[2]) > 10_000_000 and number(r[5]) > 10_000_000]
    years = [int(r[0]) for r in kept]
    if years != list(range(1975, 2026)):
        raise SystemExit(f"Unexpected statewide years: {years}")
    return {"years": [years[0], years[-1]], "oil": [number(r[2]) for r in kept], "gas": [number(r[5]) for r in kept]}


def main():
    folder, captured = pathlib.Path(sys.argv[1]), sys.argv[2]
    counties = json.loads(pathlib.Path("app/kansas-county-map.generated.json").read_text())["counties"]
    fips = {key(c["name"].removesuffix(" County")): c["fips"] for c in counties}
    latest, editions = {}, []
    for edition in EDITIONS:
        text = (folder / f"KSA{edition}.txt").read_text(errors="replace")
        for (product, year), table in tables(text, edition, fips).items():
            latest[(product, year)] = (edition, table)
    first, last = 1999, 2025
    output = {"oil": {}, "gas": {}}
    checks = []
    for product in ("oil", "gas"):
        for year in range(first, last + 1):
            edition, table = latest[(product, year)]
            total = table.pop("total")
            gap = sum(v or 0 for v in table.values()) - total
            if abs(gap) > total * TOLERANCE:
                raise SystemExit(f"{product} {year} (edition {edition}): counties miss the printed total by {gap}")
            checks.append({"product": product, "year": year, "edition": edition, "printedTotal": total, "gap": gap})
            for name, value in table.items():
                output[product].setdefault(fips[name], [None] * (last - first + 1))[year - first] = value
    for edition in sorted({c["edition"] for c in checks}):
        digest = hashlib.sha256((folder / f"KSA{edition}.pdf").read_bytes()).hexdigest()
        editions.append({"edition": edition, "url": f"https://ksdata.ku.edu/ksdata/ksah/KSA{edition}.pdf", "sha256": digest})
    data = {"format": "kfm-kansas-oil-gas-v1", "capturedAt": captured, "years": [first, last], "editions": editions,
            "checks": checks, "state": statewide((folder / "KSA60.txt").read_text(errors="replace")),
            "oil": dict(sorted(output["oil"].items())), "gas": dict(sorted(output["gas"].items()))}
    pathlib.Path("app/labs/black-gold/oil-gas.json").write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(len(output["oil"]), "oil counties,", len(output["gas"]), "gas counties")


if __name__ == "__main__":
    main()
