"""Synthetic-only coverage for the fixed November APT inspection helper."""
import hashlib
import json
from pathlib import Path
from unittest.mock import patch

from tools.local_data import inspect_faa_apt_20261126 as inspector
from tools.local_data import sql_feed_structures as structures


ROOT = Path(__file__).resolve().parents[2]


def test_inspector_schema_matches_both_existing_authorities():
    fixture = json.loads((ROOT / "fixtures/connectors/faa/apt-headers.json").read_text())
    assert inspector.HEADERS["APT_BASE"] == fixture
    assert inspector.HEADERS == {name: [col.upper() for col in structures.NASR_COLUMNS[name]]
                                 for name in structures.NASR_FILES}
    assert hashlib.sha256(inspector.canonical(fixture)).hexdigest() == inspector.APT_BASE_DIGEST


def test_standalone_synthetic_suite():
    assert inspector.self_test() == 0


def test_failed_capture_is_not_successful_source_evidence():
    with patch.object(inspector, "download", side_effect=inspector.HeldError("SYNTHETIC_NETWORK_DENIED")):
        result = inspector.run_capture()
    assert result["attempt_status"] == "BLOCKED"
    assert result["reason_code"] == "SYNTHETIC_NETWORK_DENIED"
    assert result["source_capture"] is None
    assert result["archive_inspection"] is None
    assert all(entry["comparison"] == "NOT_RUN" for entry in result["schema_comparison"].values())
    assert result["release_state"] == "HELD"
    assert result["source_admission_authorized"] is False
    assert result["publication_authorized"] is False
    digest = result.pop("inspection_receipt_sha256")
    assert digest == inspector.sha(inspector.canonical(result))
