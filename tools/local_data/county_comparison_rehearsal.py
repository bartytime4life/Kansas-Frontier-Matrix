"""Synthetic county-year comparison rehearsal, NOT a policy or evidence gate.

Only --demo is exposed. No source/file input, network, storage or publication.
Declared metadata is compared literally; it is never authenticated or resolved.
The existing source-conflict validator remains a separate declaration checker.
"""
from __future__ import annotations

import argparse
import json
from dataclasses import asdict, dataclass, replace
from decimal import Decimal


@dataclass(frozen=True, kw_only=True)
class SyntheticObservation:
    county_id: str
    year: int
    boundary_version: str
    metric_definition: str
    reference_period: str
    statistic: str
    unit: str
    value: Decimal | None
    missingness: str
    uncertainty_kind: str
    uncertainty: Decimal | None
    source_origin: str
    source_edition: str
    citation_locator: str
    rights: str = "UNKNOWN"
    sensitivity: str = "UNKNOWN"
    evidence_state: str = "UNKNOWN"
    freshness: str = "UNKNOWN"


@dataclass(frozen=True)
class RehearsalResult:
    relationship: str
    reason_codes: tuple[str, ...]
    execution_mode: str = "FIXTURE_ONLY"
    hold: bool = True
    evidence_resolved: bool = False
    policy_evaluated: bool = False
    publication_authorized: bool = False
    claim_resolution_allowed: bool = False


AXES = (
    "boundary_version", "county_id", "metric_definition", "reference_period",
    "statistic", "uncertainty_kind", "unit", "year",
)
TEXT_FIELDS = (
    "county_id", "boundary_version", "metric_definition", "reference_period",
    "statistic", "unit", "uncertainty_kind", "source_origin", "source_edition",
    "citation_locator",
)
STATES = {
    "rights": {"UNKNOWN", "DENIED", "LOCAL_REVIEW_DECLARED"},
    "sensitivity": {"UNKNOWN", "RESTRICTED", "SYNTHETIC"},
    "evidence_state": {"UNKNOWN", "RETAINED", "REVOKED"},
    "freshness": {"UNKNOWN", "CURRENT_DECLARED", "STALE"},
    "missingness": {"PRESENT", "MISSING", "SUPPRESSED"},
}


def _valid(row: SyntheticObservation) -> bool:
    if type(row) is not SyntheticObservation:
        return False
    if type(row.year) is not int or not 1800 <= row.year <= 2200:
        return False
    if any(type(getattr(row, key)) is not str or not getattr(row, key).strip()
           or len(getattr(row, key)) > 256 for key in TEXT_FIELDS):
        return False
    if any(type(getattr(row, key)) is not str or getattr(row, key) not in allowed
           for key, allowed in STATES.items()):
        return False
    if row.uncertainty_kind not in {"EXACT", "MOE_95"}:
        return False
    if row.value is not None and (type(row.value) is not Decimal or not row.value.is_finite()):
        return False
    if (row.missingness == "PRESENT") != (row.value is not None):
        return False
    if row.uncertainty_kind == "EXACT":
        return row.uncertainty is None
    return (type(row.uncertainty) is Decimal and row.uncertainty.is_finite()
            and row.uncertainty >= 0)


def compare_synthetic(left: SyntheticObservation, right: SyntheticObservation) -> RehearsalResult:
    """Classify one pair without choosing truth, averaging or granting access.

    Internal rehearsal function, not an arbitrary-input or production API.
    CONSISTENT means matching declared context/value/uncertainty, nothing more.
    Result contains only fixed codes, never input text or numeric values.
    """
    if not _valid(left) or not _valid(right):
        return RehearsalResult("INSUFFICIENT", ("INVALID_SYNTHETIC_RECORD",))
    rows = (left, right)
    if any(row.evidence_state == "REVOKED" for row in rows):
        return RehearsalResult("REVOKED_EVIDENCE", ("EVIDENCE_REVOKED",))
    holds = set()
    for row in rows:
        if row.rights != "LOCAL_REVIEW_DECLARED":
            holds.add("RIGHTS_NOT_DECLARED_FOR_LOCAL_REVIEW")
        if row.sensitivity != "SYNTHETIC":
            holds.add("NON_SYNTHETIC_OR_UNKNOWN_SENSITIVITY")
        if row.evidence_state != "RETAINED":
            holds.add("EVIDENCE_STATE_UNRESOLVED")
        if row.freshness != "CURRENT_DECLARED":
            holds.add("FRESHNESS_UNRESOLVED")
        if row.missingness != "PRESENT":
            holds.add("MISSING_OR_SUPPRESSED_VALUE")
    if holds:
        return RehearsalResult("INSUFFICIENT", tuple(sorted(holds)))
    differences = tuple(key.upper() + "_MISMATCH" for key in AXES
                        if getattr(left, key) != getattr(right, key))
    if differences:
        return RehearsalResult("INAPPLICABLE", differences)
    if left.source_origin == right.source_origin:
        return RehearsalResult("INSUFFICIENT", ("SHARED_ORIGIN_NOT_INDEPENDENT",))
    if left.value != right.value or left.uncertainty != right.uncertainty:
        return RehearsalResult("CONFLICTING", ("REPORTED_VALUES_OR_UNCERTAINTY_DIFFER",))
    return RehearsalResult("CONSISTENT", ("DECLARATIONS_MATCH_ONLY",))


def demo_rows() -> tuple[SyntheticObservation, SyntheticObservation]:
    left = SyntheticObservation(
        county_id="synthetic-county-a", year=2025,
        boundary_version="synthetic-boundaries-v1",
        metric_definition="synthetic-annual-population-estimate-v1",
        reference_period="2025-01-01/2025-12-31", statistic="estimate",
        unit="persons", value=Decimal("100"), missingness="PRESENT",
        uncertainty_kind="MOE_95", uncertainty=Decimal("5"),
        source_origin="synthetic-origin-a", source_edition="synthetic-2026-v1",
        citation_locator="synthetic table 1, row 1",
        rights="LOCAL_REVIEW_DECLARED", sensitivity="SYNTHETIC",
        evidence_state="RETAINED", freshness="CURRENT_DECLARED",
    )
    return left, replace(left, source_origin="synthetic-origin-b")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true", required=True)
    parser.parse_args(argv)
    left, right = demo_rows()
    variants = {
        "matching-declarations": right,
        "boundary-mismatch": replace(right, boundary_version="synthetic-boundaries-v2"),
        "period-mismatch": replace(right, reference_period="2021-01-01/2025-12-31"),
        "conflicting-values": replace(right, value=Decimal("120")),
        "missing-not-zero": replace(right, value=None, missingness="MISSING"),
        "republication": replace(right, source_origin=left.source_origin),
        "revoked-evidence": replace(right, evidence_state="REVOKED"),
    }
    print(json.dumps({name: asdict(compare_synthetic(left, row))
                      for name, row in sorted(variants.items())}, sort_keys=True))
    return 0  # The demo executed; this is not a gate or approval exit code.


if __name__ == "__main__":
    raise SystemExit(main())
