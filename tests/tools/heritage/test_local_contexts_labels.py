import importlib.util
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
spec = importlib.util.spec_from_file_location("local_contexts_labels", ROOT / "tools/heritage/local_contexts_labels.py")
mod = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = mod
spec.loader.exec_module(mod)

NOW = datetime(2026, 12, 23, 12, 0, tzinfo=timezone.utc)

HUB_BODY = {
    "unique_id": "proj-1",
    "title": "Example collection",
    "notice": [{"notice_type": "attribution_incomplete", "name": "Attribution Incomplete", "default_text": "Hub text", "img_url": "https://hub/n.png"}],
    "tklabels": [{"unique_id": "l1", "label_type": "provenance", "name": "TK Provenance", "default_text": "Label text", "img_url": "https://hub/l.png", "community": "Example Nation"}],
    "bc_labels": [{"unique_id": "l2", "label_type": "consent_verified", "name": "BC Consent Verified", "default_text": "BC text"}],
}


def registry(tmp_path, notices=None):
    path = tmp_path / "notices.yaml"
    entries = [{"record_id": "rec-1", "notices": notices}] if notices else []
    import yaml
    path.write_text(yaml.safe_dump({"schema_version": 1, "records": entries}))
    return path


def down(_project_id):
    raise mod.HubUnavailable("503 maintenance")


def test_fresh_fetch_stamps_label_fetched_at(tmp_path):
    cache = mod.LabelCache(tmp_path / "cache")
    out = cache.resolve("proj-1", "rec-1", lambda pid: HUB_BODY, now=NOW, registry=registry(tmp_path))
    assert out["status"] == mod.FRESH
    assert out["label_fetched_at"] == "2026-12-23T12:00:00Z"
    assert [l["family"] for l in out["labels"]] == ["TK", "BC"]
    assert out["notices"][0]["name"] == "Attribution Incomplete"


def test_cache_is_reused_until_stale(tmp_path):
    cache = mod.LabelCache(tmp_path / "cache", stale_after_days=30)
    cache.resolve("proj-1", "rec-1", lambda pid: HUB_BODY, now=NOW, registry=registry(tmp_path))
    calls = []
    out = cache.resolve("proj-1", "rec-1", lambda pid: calls.append(pid) or HUB_BODY,
                        now=NOW + timedelta(days=10), registry=registry(tmp_path))
    assert calls == [] and out["status"] == mod.FRESH
    out = cache.resolve("proj-1", "rec-1", lambda pid: calls.append(pid) or HUB_BODY,
                        now=NOW + timedelta(days=31), registry=registry(tmp_path))
    assert calls == ["proj-1"] and out["label_fetched_at"] == "2027-01-23T12:00:00Z"


def test_hub_down_with_stale_cache_keeps_labels_and_notices(tmp_path):
    cache = mod.LabelCache(tmp_path / "cache", stale_after_days=30)
    cache.resolve("proj-1", "rec-1", lambda pid: HUB_BODY, now=NOW, registry=registry(tmp_path))
    out = cache.resolve("proj-1", "rec-1", down, now=NOW + timedelta(days=40), registry=registry(tmp_path))
    assert out["status"] == mod.HUB_DOWN_CACHED
    assert out["labels"] and out["notices"]
    assert out["labels_message"] == "Labels as of 2026-12-23T12:00:00Z."


def test_hub_down_without_cache_shows_registered_notices_and_no_labels(tmp_path):
    cache = mod.LabelCache(tmp_path / "cache")
    notices = [{"notice_type": "open_to_collaborate", "name": "Open to Collaborate", "default_text": "Hub text"}]
    out = cache.resolve("proj-1", "rec-1", down, now=NOW, registry=registry(tmp_path, notices))
    assert out["status"] == mod.HUB_DOWN_NO_CACHE
    assert out["labels"] is None
    assert "not shown rather than guessed" in out["labels_message"]
    assert out["notices"] == notices


def test_project_id_cannot_escape_cache_dir(tmp_path):
    cache = mod.LabelCache(tmp_path / "cache")
    cache.resolve("../../etc/passwd", "rec-1", lambda pid: HUB_BODY, now=NOW, registry=registry(tmp_path))
    written = list((tmp_path / "cache").iterdir())
    assert len(written) == 1 and written[0].parent == tmp_path / "cache"


def test_repository_notice_registry_loads():
    assert mod.registered_notices("no-such-record") == []


def test_tighter_configured_limit_overrides_stored_limit(tmp_path):
    now = datetime(2026, 12, 1, tzinfo=timezone.utc)
    calls = []
    def fetch(pid):
        calls.append(pid)
        return {"unique_id": pid, "notice": [{"name": "Attribution Incomplete"}]}
    mod.LabelCache(tmp_path, stale_after_days=30).resolve("p1", "r1", fetch, now=now)
    later = now + timedelta(days=2)
    result = mod.LabelCache(tmp_path, stale_after_days=1).resolve("p1", "r1", fetch, now=later)
    assert len(calls) == 2
    assert result["status"] == "FRESH"
