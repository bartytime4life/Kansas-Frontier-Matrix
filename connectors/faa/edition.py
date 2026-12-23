"""Reviewed FAA APT edition bindings; not source admission or capture authority.

Only the historically reviewed October edition is registered here. A successor
requires exact FAA product and header review, a separate owner acquisition
decision, and the existing private capture and release gates.
"""
from types import MappingProxyType
from typing import NamedTuple


class AptEdition(NamedTuple):
    archive_url: str
    subscription_url: str
    header_sha256: str


EDITIONS = MappingProxyType({
    "2026-10-01": AptEdition(
        "https://nfdc.faa.gov/webContent/28DaySub/extra/01_Oct_2026_APT_CSV.zip",
        "https://www.faa.gov/air_traffic/flight_info/aeronav/aero_data/NASR_Subscription/2026-10-01/",
        "5a6f818d3a354dfb983a166b964bf2dc7dc4f42b5ac5395a3345c137e7f0c02f",
    ),
})


def reviewed_edition(edition: str) -> AptEdition:
    """Look up exact reviewed bytes/shape binding; never discover or authorize."""
    if not isinstance(edition, str) or edition not in EDITIONS:
        raise ValueError("EDITION_NOT_ALLOWED")
    return EDITIONS[edition]
