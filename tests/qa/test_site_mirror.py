"""The mirror comparison must bind source bytes to its reported commit."""
from __future__ import annotations

import importlib.util
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("kfm_site_mirror", ROOT / "tools/qa/site_mirror.py")
assert SPEC and SPEC.loader
TOOL = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(TOOL)
DEFAULT_RECEIPT_RELATIVE = TOOL.RECEIPT.relative_to(ROOT)


def test_historical_runtime_receipt_preserves_its_recorded_comparison() -> None:
    # Its earlier comparison basis is preserved history, not actual merge ancestry.
    receipt = json.loads((ROOT / "data/receipts/generated/site-v268-current-main-runtime-reconciliation-20261017.json").read_text())
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    previous = json.loads(predecessor.read_text())
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    for key in ("site_candidate_commit", "site_project_id", "site_version_id", "site_audience",
                "authoritative_site_source_paths", "canonical_document_mappings", "canonical_tool_mappings", "overlay", "review"):
        assert receipt[key] == previous[key], key
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["human_acceptance"] is False
    assert receipt["review"]["hosted_equivalence"] is False
    assert receipt["review"]["blocking_checks"] == ["repository_review", "human_acceptance"]
    assert receipt["status"] == "REVIEW_ONLY"
    changed = receipt["repository_reconciliation"]["changes"]
    assert {entry["path"] for entry in changed if entry["proposed_in_this_change"]} == {
        "tests/local-worker-runtime.test.mjs",
    }
    restored = receipt["repository_reconciliation"]["restored_recorded_paths"]
    assert [entry["path"] for entry in restored] == ["scripts/serve-local-worker.mjs"]
    assert receipt["comparison"][restored[0]["path"]] == previous["comparison"][restored[0]["path"]]
    assert restored[0]["restored_sha256"] == previous["comparison"][restored[0]["path"]]["mirror_sha256"]
    for entry in changed:
        before = previous["comparison"].get(entry["path"])
        current = receipt["comparison"][entry["path"]]
        assert entry["previous_receipt_sha256"] == (before["mirror_sha256"] if before else None)
        assert current["site_sha256"] == (before["site_sha256"] if before else None)
        assert current["mirror_sha256"] == entry["mirror_sha256"]
        assert current["state"] != "identical"
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()



def _mirror_projection(receipt: dict) -> dict:
    return {name: tuple(entry.get(key) for key in ("mirror_sha256", "site_sha256", "state"))
            for name, entry in receipt["comparison"].items()}


def test_historical_consolidation_preserves_its_recorded_lineage_comparison() -> None:
    receipt = json.loads((ROOT / "data/receipts/generated/site-v268-consolidated-runtime-lineage-20261017.json").read_text())
    directory = ROOT / "data/receipts/generated"
    previous_path = directory / receipt["predecessor_receipt"]
    previous = json.loads(previous_path.read_text())
    assert previous_path.name == "site-v268-current-main-runtime-reconciliation-20261017.json"
    assert hashlib.sha256(previous_path.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    assert _mirror_projection(receipt) == _mirror_projection(previous)
    assert receipt["inventory_sha256"] == previous["inventory_sha256"]
    assert receipt["counts"] == previous["counts"]
    assert len(receipt["comparison"]) == 874
    for key in ("site_candidate_commit", "site_project_id", "site_version_id", "site_audience",
                "authoritative_site_source_paths", "canonical_document_mappings", "canonical_tool_mappings",
                "overlay", "review", "repository_safety_changes"):
        assert receipt[key] == previous[key], key
    assert receipt["counts"]["repository_withheld"] == 258
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["human_acceptance"] is False
    assert receipt["review"]["hosted_equivalence"] is False
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["repository_reconciliation"]["changes"] == []
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []

    correction = receipt["historical_lineage_correction"]
    assert correction["affected_receipt"] == previous_path.name
    assert correction["affected_receipt_sha256"] == receipt["predecessor_receipt_sha256"]
    assert correction["actual_parent_commit"] == "da5bc7b0ae14a9383efec17f9c9dfb0e9c4039eb"
    parent_path = directory / correction["parent_selected_receipt"]
    parent = json.loads(parent_path.read_text())
    assert parent_path.name == "site-v268-explorer-local-port-overlay-20261017.json"
    assert hashlib.sha256(parent_path.read_bytes()).hexdigest() == correction["parent_selected_receipt_sha256"]
    parent_projection = _mirror_projection(parent)
    previous_projection = _mirror_projection(previous)
    actual_delta = {name for name in parent_projection.keys() | previous_projection.keys()
                    if parent_projection.get(name) != previous_projection.get(name)}
    declared = correction["corrected_changes"]
    assert actual_delta == {entry["path"] for entry in declared} == {"tests/local-worker-runtime.test.mjs"}
    assert len(declared) == 1
    entry = declared[0]
    assert entry["previous_receipt_sha256"] == parent["comparison"][entry["path"]]["mirror_sha256"]
    assert entry["repository_base_sha256"] == entry["previous_receipt_sha256"]
    assert entry["mirror_sha256"] == receipt["comparison"][entry["path"]]["mirror_sha256"]
    assert correction["corrected_restored_recorded_paths"] == []
    inherited = set(correction["already_reconciled_paths"])
    assert len(inherited) == 24
    assert inherited == {entry["path"] for entry in previous["repository_reconciliation"]["changes"]} - actual_delta
    for name in inherited:
        assert parent_projection[name] == previous_projection[name]
    for name in correction["restored_provenance_notes"]:
        assert receipt["comparison"][name]["difference"] == parent["comparison"][name]["difference"]
    # Neither selecting an old receipt nor copying its rollback advice is a correction.
    assert previous_path.name in receipt["rollback"]["mirror"]


def test_historical_attribution_successor_names_the_commit_that_changes_the_test() -> None:
    receipt = json.loads((ROOT / "data/receipts/generated/site-v268-runtime-lineage-attribution-20261017.json").read_text())
    previous_path = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert previous_path.name == "site-v268-consolidated-runtime-lineage-20261017.json"
    assert hashlib.sha256(previous_path.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    previous = json.loads(previous_path.read_text())
    for key in ("comparison", "inventory_sha256", "counts", "overlay", "review",
                "site_candidate_commit", "site_project_id", "site_version_id", "site_audience",
                "authoritative_site_source_paths", "canonical_document_mappings", "canonical_tool_mappings"):
        assert receipt[key] == previous[key], key
    assert receipt["status"] == previous["status"] == "REVIEW_ONLY"
    assert receipt["repository_reconciliation"]["changes"] == []
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    correction = receipt["historical_lineage_correction"]
    attribution = correction["attribution_correction"]
    expected = "0aaedbe41941e3867d591159b6a3fa90a90553ac"
    assert attribution["verified_change_commit"] == expected
    assert attribution["change_commit_parent"] == "e30566dfa299fd3e540da239a5c9ec018b2fd4cc"
    assert attribution["merged_head_parents"] == [expected, correction["actual_parent_commit"]]
    assert attribution["affected_receipt"] == previous_path.name
    assert attribution["affected_receipt_sha256"] == receipt["predecessor_receipt_sha256"]
    changed = correction["corrected_changes"]
    assert len(changed) == 1
    assert changed[0]["path"] == attribution["path"] == "tests/local-worker-runtime.test.mjs"
    assert changed[0]["last_repository_change_commit"] == expected
    assert previous["historical_lineage_correction"]["corrected_changes"][0]["last_repository_change_commit"] == attribution["previously_recorded_commit"]
    assert attribution["before_sha256"] == changed[0]["previous_receipt_sha256"]
    assert attribution["after_sha256"] == receipt["comparison"][attribution["path"]]["mirror_sha256"]
    assert attribution["before_sha256"] != attribution["after_sha256"]
    assert attribution["evidence_ref"].endswith("/commit/" + expected)
    assert previous_path.name in receipt["rollback"]["mirror"]


def _git(root: Path, *args: str) -> str:
    return subprocess.check_output(["git", "-C", str(root), *args], text=True).strip()


def _repos(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path, str]:
    source = tmp_path / "source"
    repo = tmp_path / "repo"
    destination = repo / "apps/site/source"
    (source / "app").mkdir(parents=True)
    (destination / "app").mkdir(parents=True)
    (source / "app/page.tsx").write_text("source A\n", encoding="utf-8")
    (destination / "app/page.tsx").write_text("source A\n", encoding="utf-8")
    for root in (source, repo):
        _git(root, "init", "-q")
        _git(root, "add", ".")
        _git(root, "-c", "user.name=KFM test", "-c", "user.email=kfm-test@example.invalid",
             "commit", "-qm", "fixture")
    monkeypatch.setattr(TOOL, "ROOT", repo)
    monkeypatch.setattr(TOOL, "DESTINATION", destination)
    return source, destination, _git(source, "rev-parse", "HEAD")


def _receipt(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, site_commit: str) -> None:
    digest = TOOL.sha(b"source A\n").removeprefix("sha256:")
    receipt = tmp_path / "reviewed-receipt.json"
    receipt.write_text(json.dumps({
        "profile": "kfm.site-mirror-receipt/v1",
        "destination": "apps/site/source",
        "site_candidate_commit": site_commit,
        "counts": {"missing": 0, "unexpected_difference": 0, "identical": 1},
        "comparison": {"app/page.tsx": {
            "state": "identical", "mirror_sha256": digest, "site_sha256": digest,
        }},
    }), encoding="utf-8")
    monkeypatch.setattr(TOOL, "RECEIPT", receipt)


@pytest.fixture
def dependency_overlay(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    _, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    predecessor = json.loads(TOOL.RECEIPT.read_text())
    digests = {}
    for name, state in (
        ("package.json", "repository_safety_overlay"),
        ("package-lock.json", "repository_safety_overlay"),
        ("tests/minimatch-security.test.mjs", "repository_only_overlay"),
    ):
        current = b'{"changed":true}\n'
        (destination / name).parent.mkdir(parents=True, exist_ok=True)
        (destination / name).write_bytes(current)
        predecessor["comparison"][name] = {
            "state": state,
            "mirror_sha256": TOOL.sha(b"old").removeprefix("sha256:"),
        }
        predecessor["counts"][state] = predecessor["counts"].get(state, 0) + 1
        digests[name] = TOOL.sha(current)
    TOOL.RECEIPT.write_text(json.dumps(predecessor))
    _git(TOOL.ROOT, "add", "apps/site/source")
    path = TOOL.ROOT / "dependency-overlay.json"
    overlay = {
        "profile": "kfm.site-mirror-dependency-overlay/v1",
        "predecessor_sha256": TOOL.sha(TOOL.RECEIPT.read_bytes()),
        "digests": digests,
    }
    path.write_text(json.dumps(overlay))
    monkeypatch.setattr(TOOL, "DEPENDENCY_OVERLAY_RECEIPTS", {TOOL.RECEIPT.name: path.name})
    return path, overlay, destination


def test_dependency_overlay_binds_only_the_selected_package_bytes(dependency_overlay):
    path, _, destination = dependency_overlay
    result = TOOL.check()
    assert result["dependency_overlay_receipt"] == path.name
    assert result["files"] == 4
    assert result["review_acceptance"]["outcome"] == "NOT_EVALUATED"
    for name in ("package-lock.json", "tests/minimatch-security.test.mjs", "app/page.tsx"):
        candidate = destination / name
        original = candidate.read_bytes()
        candidate.write_bytes(b"drift")
        with pytest.raises(ValueError, match=f"MIRROR_CONTENT_DRIFT:{name}"):
            TOOL.check()
        candidate.write_bytes(original)


def test_dependency_overlay_keeps_unlisted_legacy_digest(dependency_overlay):
    path, overlay, _ = dependency_overlay
    name = "tests/minimatch-security.test.mjs"
    del overlay["digests"][name]
    path.write_text(json.dumps(overlay))
    _, expected = TOOL.reviewed_receipt()
    assert expected[name] == TOOL.sha(b"old")


@pytest.mark.parametrize("defect", ["predecessor", "path", "digest", "field", "duplicate", "missing", "role"])
def test_dependency_overlay_rejects_unbound_or_out_of_scope_bytes(dependency_overlay, defect):
    path, overlay, _ = dependency_overlay
    if defect == "missing":
        path.unlink()
        with pytest.raises(ValueError, match="MIRROR_FILE_UNAVAILABLE"):
            TOOL.check()
        return
    if defect == "predecessor":
        overlay["predecessor_sha256"] = TOOL.sha(b"different predecessor")
    elif defect == "path":
        overlay["digests"]["app/page.tsx"] = overlay["digests"].pop("package.json")
    elif defect == "digest":
        overlay["digests"]["package.json"] = "sha256:invalid"
    elif defect == "field":
        overlay["review"] = "approved"
    elif defect == "role":
        predecessor = json.loads(TOOL.RECEIPT.read_text())
        predecessor["comparison"]["tests/minimatch-security.test.mjs"]["state"] = "repository_safety_overlay"
        predecessor["counts"]["repository_only_overlay"] -= 1
        predecessor["counts"]["repository_safety_overlay"] += 1
        TOOL.RECEIPT.write_text(json.dumps(predecessor))
        overlay["predecessor_sha256"] = TOOL.sha(TOOL.RECEIPT.read_bytes())
    raw = json.dumps(overlay)
    if defect == "duplicate":
        raw = '{"profile":"duplicate",' + raw[1:]
    path.write_text(raw)
    with pytest.raises(ValueError, match="MIRROR_DEPENDENCY_OVERLAY_"):
        TOOL.check()


def test_clean_source_comparison_binds_commit_and_bytes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    source, _, commit = _repos(tmp_path, monkeypatch)

    result = TOOL.compare(source)

    assert result["source_commit"] == commit
    assert result["source_dirty"] is False
    assert result["changes"] == []
    assert result["unexpected_deletions"] == []


def test_dirty_source_cannot_be_labeled_with_head_commit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    source, _, commit = _repos(tmp_path, monkeypatch)
    (source / "app/page.tsx").write_text("uncommitted B\n", encoding="utf-8")

    with pytest.raises(ValueError, match="SOURCE_WORKTREE_DIRTY"):
        TOOL.compare(source)
    assert _git(source, "rev-parse", "HEAD") == commit


@pytest.mark.parametrize("drift", ["source", "removed_path"])
def test_reconciliation_cannot_attest_to_old_source_or_removed_paths(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, drift: str
) -> None:
    _, _, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    document = json.loads(TOOL.RECEIPT.read_text())
    document["reconciliation"] = {
        "current_site": commit, "changes": [{"path": "app/page.tsx", "kind": "site_advance"}],
    }
    TOOL.RECEIPT.write_text(json.dumps(document))
    assert TOOL.check()["outcome"] == "PASS"
    if drift == "source":
        document["reconciliation"]["current_site"] = "0" * 40
    else:
        document["reconciliation"]["changes"][0]["path"] = "docs/OLD_PATH.md"
    TOOL.RECEIPT.write_text(json.dumps(document))
    with pytest.raises(ValueError, match="MIRROR_RECONCILIATION_.*_DRIFT"):
        TOOL.check()


def test_dirty_source_cli_returns_finite_hold(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    source, _, _ = _repos(tmp_path, monkeypatch)
    (source / "app/page.tsx").write_text("uncommitted B\n", encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["site_mirror.py", "--source", str(source)])

    assert TOOL.main() == 1
    assert json.loads(capsys.readouterr().out) == {
        "outcome": "FAIL", "reason_code": "MIRROR_REVIEW_REQUIRED"
    }


def test_source_change_during_comparison_fails_closed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    source, _, _ = _repos(tmp_path, monkeypatch)
    original_safe = TOOL.safe
    changed = False

    def change_during_read(root: Path, name: str) -> Path:
        nonlocal changed
        path = original_safe(root, name)
        if root == source and not changed:
            path.write_text("changed during comparison\n", encoding="utf-8")
            changed = True
        return path

    monkeypatch.setattr(TOOL, "safe", change_during_read)
    with pytest.raises(ValueError, match="SOURCE_WORKTREE_CHANGED"):
        TOOL.compare(source)


def test_diagnose_reports_exact_working_tree_drift_without_lifting_check(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    source, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    assert TOOL.check()["outcome"] == "PASS"
    clean_report = TOOL.diagnose()
    assert clean_report["outcome"] == "RECORDED_BYTES_MATCH"
    assert clean_report["changed"] == []
    assert clean_report["repository_dirty"] is False

    changed = destination / "app/page.tsx"
    changed.write_text("monorepo overlay B\n", encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["site_mirror.py", "--diagnose"])
    assert TOOL.main() == 1
    report = json.loads(capsys.readouterr().out)
    assert report["outcome"] == "REVIEW_REQUIRED"
    assert report["authority"] == "REVIEW_ONLY"
    assert report["byte_source"] == "working_tree"
    assert report["repository_dirty"] is True
    assert report["site_candidate_commit_in_receipt"] == commit
    assert report["changed"] == [{
        "path": "app/page.tsx", "receipt_state": "identical",
        "recorded_sha256": TOOL.sha(b"source A\n"),
        "working_tree_sha256": TOOL.sha(b"monorepo overlay B\n"),
    }]
    assert changed.read_text(encoding="utf-8") == "monorepo overlay B\n"
    with pytest.raises(ValueError, match="MIRROR_CONTENT_DRIFT:app/page.tsx"):
        TOOL.check()


def test_diagnose_lists_unrecorded_tracked_mirror_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    source, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    extra = destination / "app/new-client.ts"
    extra.write_text("export const added = true;\n", encoding="utf-8")
    _git(destination.parents[2], "add", ".")
    report = TOOL.diagnose()
    assert report["outcome"] == "REVIEW_REQUIRED"
    assert report["unrecorded_mirror_paths"] == ["app/new-client.ts"]
    assert report["missing_mirror_paths"] == []
    with pytest.raises(ValueError, match="MIRROR_FILE_SET_DRIFT"):
        TOOL.check()


def test_diagnostic_cannot_accept_an_invalid_reviewed_receipt(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, _, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    document = json.loads(TOOL.RECEIPT.read_text(encoding="utf-8"))
    document["comparison"]["app/page.tsx"]["mirror_sha256"] = "0" * 64
    TOOL.RECEIPT.write_text(json.dumps(document), encoding="utf-8")
    for validate in (TOOL.check, TOOL.diagnose):
        with pytest.raises(ValueError, match="MIRROR_IDENTICAL_MISMATCH"):
            validate()


def test_repository_only_overlay_state_is_counted_and_unknown_states_fail(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    extra = destination / "app/new-client.ts"
    extra.write_text("export const added = true;\n", encoding="utf-8")
    _git(destination.parents[2], "add", ".")
    document = json.loads(TOOL.RECEIPT.read_text(encoding="utf-8"))
    document["comparison"]["app/new-client.ts"] = {
        "state": "repository_only_overlay",
        "mirror_sha256": TOOL.sha(b"export const added = true;\n").removeprefix("sha256:"),
    }
    document["counts"]["repository_only_overlay"] = 1
    TOOL.RECEIPT.write_text(json.dumps(document), encoding="utf-8")
    assert TOOL.check()["files"] == 2

    document["counts"]["repository_only_overlay"] = 0
    TOOL.RECEIPT.write_text(json.dumps(document), encoding="utf-8")
    with pytest.raises(ValueError, match="MIRROR_RECEIPT_COUNTS_DRIFT"):
        TOOL.check()

    document["comparison"]["app/new-client.ts"]["state"] = "unreviewed_overlay"
    TOOL.RECEIPT.write_text(json.dumps(document), encoding="utf-8")
    with pytest.raises(ValueError, match="MIRROR_RECEIPT_STATE_INVALID"):
        TOOL.check()


def _withhold(document: dict, path: str = "public/data/held.json.gz") -> dict:
    document.setdefault("overlay", {})["withheld_paths"] = [{
        "path": path,
        "previous_state": "identical",
        "site_sha256": TOOL.sha(b"exact records\n").removeprefix("sha256:"),
        "state": "repository_withheld",
    }]
    document["counts"]["repository_withheld"] = 1
    return document


def test_withheld_paths_must_stay_absent_from_the_mirror(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    document = _withhold(json.loads(TOOL.RECEIPT.read_text(encoding="utf-8")))
    TOOL.RECEIPT.write_text(json.dumps(document), encoding="utf-8")
    result = TOOL.check()
    assert result["withheld_files"] == 1
    assert "Withheld files confirmed absent" in TOOL.markdown_report(result)

    held = destination / "public/data/held.json.gz"
    held.parent.mkdir(parents=True)
    held.write_bytes(b"exact records\n")
    # Present on disk but untracked still fails: a local build would serve it.
    with pytest.raises(ValueError, match="MIRROR_WITHHELD_PATH_PRESENT:public/data/held.json.gz"):
        TOOL.check()
    assert TOOL.diagnose()["withheld_paths_present"] == ["public/data/held.json.gz"]
    assert TOOL.diagnose()["outcome"] == "REVIEW_REQUIRED"

    _git(destination.parents[2], "add", ".")
    with pytest.raises(ValueError, match="MIRROR_WITHHELD_PATH_PRESENT"):
        TOOL.check()

    held.unlink()
    held.symlink_to(destination / "app/page.tsx")
    with pytest.raises(ValueError, match="MIRROR_WITHHELD_PATH_PRESENT"):
        TOOL.check()


@pytest.mark.parametrize("damage", ["count", "state", "in_comparison", "duplicate", "unsafe", "digest", "not_list"])
def test_withheld_entries_are_validated(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, damage: str
) -> None:
    _, _, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    document = _withhold(json.loads(TOOL.RECEIPT.read_text(encoding="utf-8")))
    entry = document["overlay"]["withheld_paths"][0]
    expected = "MIRROR_WITHHELD_INVALID"
    if damage == "count":
        document["counts"]["repository_withheld"] = 0
        expected = "MIRROR_RECEIPT_COUNTS_DRIFT"
    elif damage == "state":
        entry["state"] = "identical"
    elif damage == "in_comparison":
        entry["path"] = "app/page.tsx"
    elif damage == "duplicate":
        document["overlay"]["withheld_paths"].append(dict(entry))
        document["counts"]["repository_withheld"] = 2
    elif damage == "unsafe":
        entry["path"] = "../outside.json"
        expected = "UNSAFE_MIRROR_PATH"
    elif damage == "digest":
        entry["site_sha256"] = "not-a-digest"
    else:
        document["overlay"]["withheld_paths"] = {"path": entry["path"]}
    TOOL.RECEIPT.write_text(json.dumps(document), encoding="utf-8")
    with pytest.raises(ValueError, match=expected):
        TOOL.check()


@pytest.mark.parametrize("status", ["review_pending", "accepted", None])
def test_parity_reports_review_declarations_without_evaluating_acceptance(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], status: str | None
) -> None:
    _, _, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    document = json.loads(TOOL.RECEIPT.read_text())
    if status is not None:
        document.update(status=status, review={
            "source_and_overlay_review": "PENDING" if status == "review_pending" else "ACCEPTED",
            "blocking_checks": ["repository_review", "overlay_reconciliation_with_next_site_version"],
        })
    TOOL.RECEIPT.write_text(json.dumps(document))
    monkeypatch.setattr(sys, "argv", ["site_mirror.py", "--check"])

    assert TOOL.main() == 0
    result = json.loads(capsys.readouterr().out)
    assert {key: result[key] for key in ("outcome", "files", "source_commit", "authority", "hosted_equivalence")} == {
        "outcome": "PASS", "files": 1, "source_commit": commit,
        "authority": "CONTENT_PARITY_ONLY", "hosted_equivalence": False,
    }
    assert result["review_acceptance"] == {
        "outcome": "NOT_EVALUATED", "authority": "RECEIPT_DECLARATION_ONLY", "receipt_status": status,
        "source_and_overlay_review": document.get("review", {}).get("source_and_overlay_review"),
        "blocking_checks": document.get("review", {}).get("blocking_checks"),
    }


@pytest.mark.parametrize("state", [
    "inherited_repository_overlay", "merged_water_overlay", "repository_only_water_overlay", "repository_only_overlay",
])
def test_overlay_parity_never_implies_overlay_review_or_hosted_equivalence(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, state: str
) -> None:
    _, _, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    document = json.loads(TOOL.RECEIPT.read_text())
    document["comparison"]["app/page.tsx"]["state"] = state
    document["counts"].update(identical=0, **{state: 1})
    document.update(status="review_pending", site_candidate_deployed=True,
                    review={"source_and_overlay_review": "PENDING", "blocking_checks": ["repository_review"]})
    TOOL.RECEIPT.write_text(json.dumps(document))

    result = TOOL.check()
    assert result["outcome"] == "PASS"
    assert result["file_states"] == {state: 1}
    assert result["repository_overlay_files"] == 1
    assert result["review_acceptance"]["outcome"] == "NOT_EVALUATED"
    assert result["review_acceptance"]["source_and_overlay_review"] == "PENDING"
    assert result["hosted_equivalence"] is False


@pytest.mark.parametrize("drift", [False, True])
def test_workflow_summary_preserves_parity_exit_and_separate_review_state(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, drift: bool
) -> None:
    _, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    document = json.loads(TOOL.RECEIPT.read_text())
    document.update(status="review_pending", review={"source_and_overlay_review": "PENDING",
                    "blocking_checks": ["repository_review", "overlay_reconciliation_with_next_site_version"]})
    repo = TOOL.ROOT
    script = repo / "tools/qa/site_mirror.py"
    script.parent.mkdir(parents=True)
    receipt_relative = DEFAULT_RECEIPT_RELATIVE.with_name("synthetic-receipt.json")
    source = (ROOT / "tools/qa/site_mirror.py").read_text()
    script.write_text(source.replace(DEFAULT_RECEIPT_RELATIVE.as_posix(), receipt_relative.as_posix(), 1))
    receipt = repo / receipt_relative
    receipt.parent.mkdir(parents=True)
    receipt.write_text(json.dumps(document))
    if drift:
        (destination / "app/page.tsx").write_text("new unrecorded bytes\n")

    workflow = yaml.safe_load((ROOT / ".github/workflows/water-pilot.yml").read_text())
    steps = workflow["jobs"]["water-conformance"]["steps"]
    step = next(item for item in steps if "site_mirror.py --check" in item.get("run", ""))
    assert step["shell"] == "bash"
    test_step = next(item for item in steps if "pytest" in item.get("run", ""))
    assert "tests/qa/test_site_mirror.py" in test_step["run"]
    summary = tmp_path / "summary.md"
    environment = {**os.environ, "GITHUB_STEP_SUMMARY": str(summary),
                   "PATH": str(Path(sys.executable).parent) + os.pathsep + os.environ.get("PATH", "")}
    run = subprocess.run(["bash", "--noprofile", "--norc", "-e", "-o", "pipefail", "-c", step["run"]],
                         cwd=repo, env=environment, capture_output=True, text=True, timeout=30)
    assert run.returncode == (1 if drift else 0), run.stderr
    assert run.stdout == summary.read_text()
    assert 'Review acceptance evaluated by this check | <code>"NOT_EVALUATED"</code>' in run.stdout
    assert "Hosted equivalence established by this check | <code>false</code>" in run.stdout
    if drift:
        assert 'Recorded content parity | <code>"FAIL"</code>' in run.stdout
        assert "MIRROR_REVIEW_REQUIRED" in run.stdout
    else:
        assert 'Recorded content parity | <code>"PASS"</code>' in run.stdout
        assert 'Declared receipt status | <code>"review_pending"</code>' in run.stdout
        assert 'Declared source and overlay review | <code>"PENDING"</code>' in run.stdout
        assert "overlay_reconciliation_with_next_site_version" in run.stdout


def test_summary_escapes_receipt_text_without_hiding_declared_review_state() -> None:
    report = TOOL.markdown_report({"outcome": "PASS", "review_acceptance": {
        "outcome": "NOT_EVALUATED", "receipt_status": '<script>bad</script>|\n# ACCEPTED',
    }})
    assert "<script>" not in report
    assert "&lt;script&gt;bad&lt;/script&gt;&#124;\\n# ACCEPTED" in report


@pytest.mark.parametrize("drift", [None, "source_name", "site_sha256", "repository_sha256", "outside_docs"])
def test_canonical_document_mapping_binds_source_and_destination(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, drift: str | None
) -> None:
    _, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    target = destination / "docs/prepared-review.md"
    target.parent.mkdir()
    target.write_text("review context\n")
    _git(TOOL.ROOT, "add", "apps/site/source/docs/prepared-review.md")
    digest = TOOL.sha(target.read_bytes()).removeprefix("sha256:")
    receipt = json.loads(TOOL.RECEIPT.read_text())
    receipt["counts"]["identical"] = 2
    receipt["comparison"]["docs/prepared-review.md"] = {
        "state": "identical", "site_source_path": "docs/PREPARED_REVIEW.md",
        "site_sha256": digest, "mirror_sha256": digest,
    }
    mapping = {"destination": "apps/site/source/docs/prepared-review.md",
               "site_sha256": digest, "repository_sha256": digest}
    receipt["canonical_document_mappings"] = {"docs/PREPARED_REVIEW.md": mapping}
    if drift == "source_name":
        receipt["comparison"]["docs/prepared-review.md"]["site_source_path"] = "docs/other.md"
    elif drift in ("site_sha256", "repository_sha256"):
        mapping[drift] = "0" * 64
    elif drift == "outside_docs":
        mapping["destination"] = "apps/site/source/app/page.tsx"
    TOOL.RECEIPT.write_text(json.dumps(receipt))
    if drift:
        with pytest.raises(ValueError, match="MIRROR_DOCUMENT_MAPPING_DRIFT"):
            TOOL.check()
    else:
        assert TOOL.check()["outcome"] == "PASS"


@pytest.mark.parametrize("drift", [None, "present", "invalid_path", "wrong_digest", "wrong_count"])
def test_withheld_private_geometry_cannot_be_reintroduced_as_parity(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, drift: str | None
) -> None:
    _, destination, commit = _repos(tmp_path, monkeypatch)
    _receipt(tmp_path, monkeypatch, commit)
    receipt = json.loads(TOOL.RECEIPT.read_text())
    name = "public/data/subsurface/held.json.gz"
    entry = {"path": name, "site_sha256": "0" * 64, "state": "repository_withheld",
             "reason_code": "EXACT_GEOMETRY_PUBLICATION_HELD"}
    receipt["counts"]["repository_withheld"] = 1
    if drift == "present":
        target = destination / name
        target.parent.mkdir(parents=True)
        target.write_bytes(b"private geometry")
    elif drift == "invalid_path":
        entry["path"] = "../not-geometry.ts"
    elif drift == "wrong_digest":
        entry["site_sha256"] = "invalid"
    elif drift == "wrong_count":
        receipt["counts"]["repository_withheld"] = 0
    receipt["overlay"] = {"withheld_paths": [entry]}
    TOOL.RECEIPT.write_text(json.dumps(receipt))
    if drift:
        with pytest.raises(ValueError, match="MIRROR_WITHHELD|MIRROR_RECEIPT_COUNTS_DRIFT|UNSAFE_MIRROR_PATH"):
            TOOL.check()
    else:
        result = TOOL.check()
        assert result["outcome"] == "PASS"
        assert result["withheld_files"] == 1


def test_historical_layout_receipt_preserves_unrelated_bytes_and_private_boundaries(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-explorer-reference-layout-20261017.json")
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    previous = json.loads(predecessor.read_text())
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    assert set(receipt["comparison"]) == set(previous["comparison"])
    changed = {path for path in receipt["comparison"]
               if receipt["comparison"][path] != previous["comparison"][path]}
    assert changed == {"app/page.tsx", "app/inspection-panel.css"}
    declared = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declared) == changed
    for path in changed:
        entry = receipt["comparison"][path]
        assert entry["site_sha256"] == previous["comparison"][path]["site_sha256"]
        assert entry["state"] == "inherited_repository_overlay"
        assert declared[path]["previous_receipt_sha256"] == previous["comparison"][path]["mirror_sha256"]
        assert declared[path]["repository_base_sha256"] == declared[path]["previous_receipt_sha256"]
        assert declared[path]["mirror_sha256"] == entry["mirror_sha256"]
        # Bound to the receipt's own declaration: a successor (aviation layers)
        # changes current page.tsx bytes, and the selected receipt records that.
        assert "sha256:" + declared[path]["mirror_sha256"] == expected[path]
    for key in ("site_candidate_commit", "site_project_id", "site_version_id", "site_audience",
                "authoritative_site_source_paths", "canonical_document_mappings", "canonical_tool_mappings",
                "overlay", "review", "repository_safety_changes", "historical_lineage_correction"):
        assert receipt[key] == previous[key], key
    assert receipt["review"]["human_acceptance"] is False
    assert receipt["review"]["hosted_equivalence"] is False
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["counts"]["repository_withheld"] == 258
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {path: entry["mirror_sha256"] for path, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_focus_mode_receipt_records_only_the_existing_repository_test(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-focus-mode-test-reconciliation-20261018.json")
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-explorer-reference-layout-20261017.json"
    previous = json.loads(predecessor.read_text())
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    path = "tests/focus-mode-provenance.test.mjs"
    assert set(receipt["comparison"]) - set(previous["comparison"]) == {path}
    assert set(previous["comparison"]) - set(receipt["comparison"]) == set()
    for name, entry in previous["comparison"].items():
        assert receipt["comparison"][name] == entry, name
    entry = receipt["comparison"][path]
    digest = "58d3578d33c9a5479ba807f46397d08c3d1997c8a63dff1a687ff1aa4267277f"
    assert entry["mirror_sha256"] == hashlib.sha256((TOOL.DESTINATION / path).read_bytes()).hexdigest() == digest
    assert expected[path] == "sha256:" + digest
    assert entry["site_sha256"] is None
    assert entry["state"] == "repository_only_overlay"
    changes = receipt["repository_reconciliation"]["changes"]
    assert len(changes) == 1
    assert changes[0]["path"] == path
    assert changes[0]["previous_receipt_sha256"] is None
    assert changes[0]["repository_base_sha256"] == changes[0]["mirror_sha256"] == digest
    assert changes[0]["state"] == entry["state"]
    assert changes[0]["proposed_in_this_change"] is False
    assert changes[0]["last_repository_change_commit"] == "f64a45a46e82b3c92dfd4e0a6047cb02a29e164a"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"]
    assert len(expected) == len(previous["comparison"]) + 1 == 875
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + (1 if key == "repository_only_overlay" else 0), key
    for key in ("profile", "status", "authority", "selector_authority", "destination", "repository_base",
                "site_candidate_commit", "site_project_id", "site_version_id", "site_audience",
                "site_archive_sha256", "site_deployment_status", "site_deployment_id",
                "authoritative_site_source_paths", "canonical_document_mappings", "canonical_tool_mappings",
                "overlay", "review", "repository_safety_changes", "historical_lineage_correction", "reconciliation"):
        assert receipt[key] == previous[key], key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["human_acceptance"] is receipt["review"]["hosted_equivalence"] is False
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["counts"]["repository_withheld"] == 258
    inventory = {name: item["mirror_sha256"] for name, item in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_subsurface_receipt_binds_only_the_private_output_patch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-private-subsurface-output-reconciliation-20261019.json")
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-focus-mode-test-reconciliation-20261018.json"
    previous = json.loads(predecessor.read_text())
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    modified = {"docs/subsurface-data.md", "scripts/prepare-subsurface.py", "tests/subsurface-assets.test.mjs"}
    added = {"tests/test_prepare_subsurface.py"}
    changed = modified | added
    assert set(receipt["comparison"]) - set(previous["comparison"]) == added
    assert set(previous["comparison"]) - set(receipt["comparison"]) == set()
    assert {name for name in modified if receipt["comparison"][name] != previous["comparison"][name]} == modified
    for name, entry in previous["comparison"].items():
        if name not in changed:
            assert receipt["comparison"][name] == entry, name
    declarations = {item["path"]: item for item in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed
    for name in changed:
        entry = receipt["comparison"][name]
        before = previous["comparison"].get(name)
        digest = hashlib.sha256((TOOL.DESTINATION / name).read_bytes()).hexdigest()
        assert entry["mirror_sha256"] == digest
        assert expected[name] == "sha256:" + digest
        assert entry["site_sha256"] == (before["site_sha256"] if before else None)
        assert entry["state"] == ("repository_safety_overlay" if before else "repository_only_overlay")
        declaration = declarations[name]
        assert declaration["previous_receipt_sha256"] == (before["mirror_sha256"] if before else None)
        assert declaration["repository_base_sha256"] == declaration["mirror_sha256"] == digest
        assert declaration["state"] == entry["state"]
        assert declaration["last_repository_change_commit"] == "128da1e110973a851e43321f1d4186b4f00e1870"
        assert declaration["proposed_in_this_change"] is False
    for key in ("profile", "status", "authority", "selector_authority", "destination", "repository_base",
                "site_candidate_commit", "site_project_id", "site_version_id", "site_audience",
                "site_archive_sha256", "site_deployment_status", "site_deployment_id",
                "authoritative_site_source_paths", "canonical_document_mappings", "canonical_tool_mappings",
                "overlay", "review", "repository_safety_changes", "historical_lineage_correction", "reconciliation"):
        assert receipt[key] == previous[key], key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["human_acceptance"] is receipt["review"]["hosted_equivalence"] is False
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["counts"]["repository_withheld"] == previous["counts"]["repository_withheld"] == 258
    for key, count in previous["counts"].items():
        delta = {"identical": -3, "repository_safety_overlay": 3, "repository_only_overlay": 1}.get(key, 0)
        assert receipt["counts"][key] == count + delta, key
    assert len(expected) == len(previous["comparison"]) + 1 == 876
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"]
    inventory = {name: item["mirror_sha256"] for name, item in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_main_overlay_receipt_binds_only_the_merged_overlay_changes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-main-overlay-reconciliation-20261021.json")
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-private-subsurface-output-reconciliation-20261019.json"
    previous = json.loads(predecessor.read_text())
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    commits = {
        5326: "f6e393640ec66870f4a1b50cd718ff39e6cfd565",
        5327: "592b7b1c873ea345e6e8231a3b65b96ca3a1f707",
        5364: "c3522ce8aa1d6262ff934d4dc587a5582f2c0a78",
        5365: "245796d6dc8f44e0140ba6645f02886009b5f39f",
        5378: "94ccd8180f20f191a4955ac35ec845f4dcaf2dcc",
    }
    modified = {
        "app/api/data-submissions/route.ts": 5326, "app/api/land-records/route.ts": 5326,
        "app/data-intake-server.ts": 5326, "drizzle/meta/_journal.json": 5326, "tests/land-records.test.mjs": 5326,
        "app/api/historical-topo/overlay/route.ts": 5327, "app/api/historical-topo/queue/route.ts": 5327,
        "app/earth-engine-local-read.ts": 5327, "scripts/qwen-local-contract.mjs": 5327,
        "scripts/serve-local-worker.mjs": 5327, "tests/historical-topo-routes.test.mjs": 5327,
        "tests/hms-smoke-playback.test.mjs": 5327, "tests/local-qwen-bridge.test.mjs": 5327,
        "tests/local-worker-runtime.test.mjs": 5327,
        "scripts/earth-engine/requirements.txt": 5364,
        "package-lock.json": 5365, "package.json": 5365,
    }
    added = {
        "drizzle/0011_submission_uploads.sql": 5326, "tests/helpers/land-fixture.mjs": 5326,
        "tests/submission-quota.test.mjs": 5326, "docs/submission-upload-quota.md": 5378,
    }
    changed = modified | added
    assert set(receipt["comparison"]) - set(previous["comparison"]) == set(added)
    assert set(previous["comparison"]) - set(receipt["comparison"]) == set()
    for name, entry in previous["comparison"].items():
        if name not in changed:
            assert receipt["comparison"][name] == entry, name
    # Golden digests independently verified against the historical Git source basis.
    recorded_digests = {
        'app/api/data-submissions/route.ts': '6b77501518d38cdb5013fede89385f969353859d2f10df04ecffe1547721a371',
        'app/api/historical-topo/overlay/route.ts': '84da2d5fa4d5981e958b7f86c1515711c7df0c0b6cca2910378e8c39b31ec3e3',
        'app/api/historical-topo/queue/route.ts': '41e1b9f62a5cb5ac0d346330176e4a235a705730aae6895e75c0c661fef5b247',
        'app/api/land-records/route.ts': '1ee1f26703db1a9582b466c928d1b5e57fb1ff574e7b8e428aa677b5fb3cba38',
        'app/data-intake-server.ts': '65d5f58c947ecd4ef5237fdcbe51aa863687c335bb96f04f0a61364bc92163a9',
        'app/earth-engine-local-read.ts': '7e39801c0ffaf5b15e739c2497e63e2af94bcc6686d1b6e7e6cdc6eca56168a1',
        'docs/submission-upload-quota.md': 'a9ffc3bcaf6279bb9b10452d334b81c5d5e42119e28c15f755842b0a85d590fd',
        'drizzle/0011_submission_uploads.sql': 'f040dd7bd87559b50fccb1a7a2c90deaaa2676e26a905319abb8d6a77c24bd36',
        'drizzle/meta/_journal.json': '7a4257d669148a8f5af469fa1d676a1a723da42975b4e1c18c53d7826fb591d6',
        'package-lock.json': '6c3aff35387b14e40e4f8fd2436a8d78e71bcab3869ef7a30e37dc982e236bf4',
        'package.json': '8782b3a363afb7855605523aaf8d963608dd1ba26e388d8b35fd390380ef8a5b',
        'scripts/earth-engine/requirements.txt': 'a81839f87d88bded8814af2f5a36ef64033501c32a5fd6e203d68ff6f5b272a1',
        'scripts/qwen-local-contract.mjs': '1f4a4bf09f136453c27b6c28276477517a1afc1336fea679e6df31ca080ffe90',
        'scripts/serve-local-worker.mjs': '967721a420eef809a5f33d4dcd2259b08e0ac49ff4c55831ee52e2b0dd65ceb2',
        'tests/helpers/land-fixture.mjs': 'e79fe9ef914971dbc509c00dc0339d289a7744023d1cf5573ff8f4122e375ee6',
        'tests/historical-topo-routes.test.mjs': 'b75eddd652d89adcb0e1d87052efc8bbf7ec9c513a569e1c2f15d071af1c1382',
        'tests/hms-smoke-playback.test.mjs': 'fbe86c252b68404e8b41e26d503c4821b94d2acf266cafa66e8416bd90e1718b',
        'tests/land-records.test.mjs': '12750d5a942e1bacda44a78e35170fcd83fd190e03ccf57edfdd0a547a6d3fb5',
        'tests/local-qwen-bridge.test.mjs': '5b1b5c3bd17b638d8e4d49bb1f1a8355ffbab739d830df62f27cb27f757fc7d2',
        'tests/local-worker-runtime.test.mjs': '0a6cd813e7f669c7c4943dc4ef20db39f55e6286d976883873ab88420271a217',
        'tests/submission-quota.test.mjs': '846465d3e86b03f2ab139c41c3d4e20d89fdb79c6683543656e6b1c2c63cb029',
    }
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "22ad18bc3d002965c672a22a0bb45be18ca881b8d11e565ae6c5300bfa942ca4"
    declarations = {item["path"]: item for item in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == set(changed)
    for name, pull_request in changed.items():
        entry = receipt["comparison"][name]
        before = previous["comparison"].get(name)
        digest = recorded_digests[name]
        assert entry["mirror_sha256"] == digest != (before["mirror_sha256"] if before else None)
        assert expected[name] == "sha256:" + digest
        assert entry["site_sha256"] == (before["site_sha256"] if before else None)
        if before is None:
            assert entry["state"] == "repository_only_overlay"
        elif before["state"] == "identical":
            assert entry["state"] == "inherited_repository_overlay"
        else:
            assert entry["state"] == before["state"]
        assert f"#{pull_request}" in entry["difference"]
        declaration = declarations[name]
        assert declaration["previous_receipt_sha256"] == (before["mirror_sha256"] if before else None)
        assert declaration["repository_base_sha256"] == declaration["mirror_sha256"] == digest
        assert declaration["state"] == entry["state"]
        assert declaration["pull_request"] == pull_request
        assert declaration["last_repository_change_commit"] == commits[pull_request]
        assert declaration["proposed_in_this_change"] is False
    for key in ("profile", "status", "authority", "selector_authority", "destination", "repository_base",
                "site_candidate_commit", "site_project_id", "site_version_id", "site_audience",
                "site_archive_sha256", "site_deployment_status", "site_deployment_id",
                "authoritative_site_source_paths", "canonical_document_mappings", "canonical_tool_mappings",
                "overlay", "review", "repository_safety_changes", "historical_lineage_correction", "reconciliation"):
        assert receipt[key] == previous[key], key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["human_acceptance"] is receipt["review"]["hosted_equivalence"] is False
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["counts"]["repository_withheld"] == previous["counts"]["repository_withheld"] == 258
    for key, count in previous["counts"].items():
        delta = {"identical": -14, "inherited_repository_overlay": 14, "repository_only_overlay": 4}.get(key, 0)
        assert receipt["counts"][key] == count + delta, key
    assert len(expected) == len(previous["comparison"]) + 4 == 880
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    assert receipt["repository_reconciliation"]["overlap"]["pull_requests"] == [5325, 5326, 5327, 5364, 5365, 5378]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"]
    inventory = {name: item["mirror_sha256"] for name, item in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_quota_receipt_binds_exact_merged_bytes_and_preserves_history(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-historical-quota-reconciliation-20261022.json")
    receipt, expected = TOOL.reviewed_receipt()
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "77d8ba17e70384f4f37f76a2648f46899a1e18bfcd0d02dcee1cc04aeff75b63"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-main-overlay-reconciliation-20261021.json"
    previous = json.loads(predecessor.read_text())
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    # The prior receipt is intact, and its source basis is the actual pre-quota merge.
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == "22ad18bc3d002965c672a22a0bb45be18ca881b8d11e565ae6c5300bfa942ca4"
    changed = {
        "app/api/historical-topo/overlay/route.ts", "app/historical-topo-overlay-server.ts",
        "app/historical-topo-request-quota.ts", "docs/historical-topo-request-quota.md",
        "tests/historical-topo-quota.test.mjs", "tests/historical-topo-routes.test.mjs",
    }
    added = {"app/historical-topo-request-quota.ts", "docs/historical-topo-request-quota.md",
             "tests/historical-topo-quota.test.mjs"}
    head = "3a0c40d8033bb43f432320ef9dcfbded8b9d0000"
    # Pinned source manifest verified from the six PR #5400 Git blobs. CI may
    # use a shallow checkout; historical provenance must not depend on network.
    source_digests = {
        'app/api/historical-topo/overlay/route.ts': '4a7d594c16feb56ca83c57bde11a42eb7318467453cd3e54fe4e126c5cfaf420',
        'app/historical-topo-overlay-server.ts': '57f6f59875719c67a656d7022189cd433d0118e30918e80f00e376a337cd3b0f',
        'app/historical-topo-request-quota.ts': '4aa535df5311249ef4660249959e278f80eb5b817c8487808d717ab931df0a1d',
        'docs/historical-topo-request-quota.md': 'e0be1c54a8c2fe434376e26b387a311451536662fcf87d8c7464f3e053ca98f1',
        'tests/historical-topo-quota.test.mjs': '971e8585fe938da9f063b6dc9e9c8496860b2b8c3e77c9dfaff0f049fac41e97',
        'tests/historical-topo-routes.test.mjs': '9c09ab92e161be63f3dc7d03921f2609b812d5f6f8b1fc59d2416e5932c5a63d',
    }
    assert set(source_digests) == changed
    assert set(receipt["comparison"]) - set(previous["comparison"]) == added
    assert set(previous["comparison"]) - set(receipt["comparison"]) == set()
    declarations = {item["path"]: item for item in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed
    for name, entry in previous["comparison"].items():
        if name not in changed:
            assert receipt["comparison"][name] == entry, name
    for name in changed:
        # Keep the historical assertion bound to the independently verified
        # source manifest when a successor changes current mirror bytes.
        digest = source_digests[name]
        before = previous["comparison"].get(name)
        entry, declaration = receipt["comparison"][name], declarations[name]
        assert entry["mirror_sha256"] == digest != (before["mirror_sha256"] if before else None)
        assert expected[name] == "sha256:" + digest
        assert entry["site_sha256"] == (before["site_sha256"] if before else None)
        assert entry["state"] == ("repository_only_overlay" if before is None else
                                  "repository_safety_overlay" if before["state"] == "identical" else before["state"])
        assert "#5400" in entry["difference"]
        assert declaration["previous_receipt_sha256"] == (before["mirror_sha256"] if before else None)
        assert declaration["repository_base_sha256"] == declaration["mirror_sha256"] == digest
        assert declaration["state"] == entry["state"]
        assert declaration["pull_request"] == 5400
        assert declaration["last_repository_change_commit"] == head
        assert declaration["proposed_in_this_change"] is False
    for key in previous:
        if key not in {"comparison", "counts", "inventory_sha256", "predecessor_receipt",
                       "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                       "repository_reconciliation", "rollback", "validation"}:
            assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + {
            "identical": -1, "repository_safety_overlay": 1, "repository_only_overlay": 3,
        }.get(key, 0), key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["human_acceptance"] is receipt["review"]["hosted_equivalence"] is False
    assert receipt["counts"]["repository_withheld"] == 258
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "3dc133f98e9496a8f74c21aca8390d6354be6889"
    inventory = {name: item["mirror_sha256"] for name, item in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_next_receipt_binds_only_the_dependency_safety_overlay(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-next-security-overlay-20261022.json")
    receipt, expected = TOOL.reviewed_receipt()
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "0ffbfaf7293dede78f560d6e9131b9b6df08069d9fbb7f8582b1243d1f697fae"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-historical-quota-reconciliation-20261022.json"
    predecessor_digest = "77d8ba17e70384f4f37f76a2648f46899a1e18bfcd0d02dcee1cc04aeff75b63"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == predecessor_digest
    previous = json.loads(predecessor.read_text())
    changed = {"package.json", "package-lock.json"}
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    actual_delta = {name for name, entry in receipt["comparison"].items()
                    if entry != previous["comparison"][name]}
    assert actual_delta == changed
    digests = {
        "package.json": "118cf2b5fc62446eb5ad8b895ef0a9a24715e2774e23e88b7fa25947d21b6f7a",
        "package-lock.json": "caf3c477c1c017e9b5aacbad2cbaffb68512098e3df20cb2de646d3c4a305a09",
    }
    declarations = receipt["repository_reconciliation"]["changes"]
    assert len(declarations) == len(changed)
    declarations = {entry["path"]: entry for entry in declarations}
    assert set(declarations) == changed
    for name, entry in receipt["comparison"].items():
        before = previous["comparison"][name]
        assert entry.get("site_sha256") == before.get("site_sha256"), name
        if name not in changed:
            assert entry == before, name
            continue
        assert before["state"] == "inherited_repository_overlay"
        assert entry["state"] == "repository_safety_overlay"
        assert entry["mirror_sha256"] == digests[name] != before["mirror_sha256"]
        assert expected[name] == "sha256:" + digests[name]
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"],
            "mirror_sha256": digests[name], "state": "repository_safety_overlay",
            "proposed_in_this_change": True,
        }
    administrative = {
        "comparison", "counts", "inventory_sha256", "predecessor_receipt",
        "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
        "repository_reconciliation", "rollback", "security", "validation",
    }
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        delta = {"inherited_repository_overlay": -2, "repository_safety_overlay": 2}.get(key, 0)
        assert receipt["counts"][key] == count + delta, key
    assert receipt["site_candidate_commit"] == "358280aee889e2e2cf832bd598155ca21653c8de"
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["human_acceptance"] is receipt["review"]["hosted_equivalence"] is False
    assert receipt["counts"]["repository_withheld"] == 258
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "e18b56879cd71ff13502c6e12f2f1f4c7f02ee6d"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: item["mirror_sha256"] for name, item in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_dev_loopback_successor_records_only_the_reviewed_boundary_delta() -> None:
    directory = ROOT / "data/receipts/generated"
    previous_path = directory / "site-v268-history-catalogue-hold-20261027.json"
    successor_path = directory / "site-v268-dev-loopback-boundary-20261029.json"
    previous = json.loads(previous_path.read_text())
    successor = json.loads(successor_path.read_text())
    assert successor["predecessor_receipt_sha256"] == hashlib.sha256(previous_path.read_bytes()).hexdigest()
    before, after = previous["comparison"], successor["comparison"]
    assert set(after) - set(before) == {"tests/vite-security.test.mjs"}
    assert set(before) - set(after) == set()
    assert {name for name in before if before[name] != after[name]} == {"vite.config.ts"}
    assert after["vite.config.ts"]["site_sha256"] == before["vite.config.ts"]["site_sha256"]
    assert after["vite.config.ts"]["state"] == "repository_safety_overlay"
    assert after["tests/vite-security.test.mjs"]["site_sha256"] is None
    for name in ("site_candidate_commit", "authoritative_site_source_paths", "overlay", "review", "status"):
        assert successor[name] == previous[name]
    inventory = {name: entry["mirror_sha256"] for name, entry in after.items()}
    assert successor["inventory_sha256"] == hashlib.sha256(
        json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def test_historical_minimatch_successor_preserves_history_and_only_binds_the_security_delta() -> None:
    directory = ROOT / "data/receipts/generated"
    predecessor = directory / "site-v268-dev-loopback-boundary-20261029.json"
    successor = directory / "site-v268-minimatch-security-overlay-20261101.json"
    assert hashlib.sha256(successor.read_bytes()).hexdigest() == "2a711fde2878b6898c11d0dd8c76a46fb05b9f867da98bf4cb15ce467e584dc6"
    # Pin historical bytes; the selected receipt checks the current dependencies.
    recorded_digests = {
        "package.json": "75f7d70e046f0c0490f94fc5f720fe62194438ed63ed228bc92f22940052efc8",
        "package-lock.json": "b5c34da454671f6826f253a4a2d2d187a0278bc1c157ca9313728e3b4adf9636",
        "tests/minimatch-security.test.mjs": "e7c84cad12d6109e4028e6f0bb71fdf8689eb6aea68f32940bf3cc482c051116",
    }
    previous, current = json.loads(predecessor.read_text()), json.loads(successor.read_text())
    assert current["predecessor_receipt"] == predecessor.name
    assert current["predecessor_receipt_sha256"] == hashlib.sha256(predecessor.read_bytes()).hexdigest()
    added = {"tests/minimatch-security.test.mjs"}
    changed = {"package.json", "package-lock.json"}
    before, after = previous["comparison"], current["comparison"]
    assert set(after) - set(before) == added
    assert set(before) - set(after) == set()
    assert {name for name in before if before[name] != after[name]} == changed
    declarations = {entry["path"]: entry for entry in current["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed | added
    assert len(current["repository_reconciliation"]["changes"]) == 3
    for name in changed | added:
        old, entry = before.get(name), after[name]
        digest = recorded_digests[name]
        assert entry["mirror_sha256"] == digest
        assert entry["site_sha256"] == (old["site_sha256"] if old else None)
        assert entry["state"] == (old["state"] if old else "repository_only_overlay")
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": old["mirror_sha256"] if old else None,
            "repository_base_sha256": old["mirror_sha256"] if old else None,
            "mirror_sha256": digest, "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {
        "comparison", "counts", "inventory_sha256", "predecessor_receipt", "predecessor_receipt_sha256",
        "recorded_at", "repository_reconciled_base", "repository_reconciliation", "rollback", "security", "validation",
    }
    assert set(current) == set(previous)
    for key in previous.keys() - administrative:
        assert current[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert current["counts"][key] == count + {"repository_only_overlay": 1}.get(key, 0), key
    assert current["repository_reconciled_base"] == current["repository_reconciliation"]["base_commit"] == "c0a48781957e7e3e952cf72a6c19d06ff52d352a"
    assert current["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert current["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in after.items()}
    assert current["inventory_sha256"] == hashlib.sha256(
        json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def test_dependabot_can_fetch_every_locked_local_tarball() -> None:
    manifest = json.loads((TOOL.DESTINATION / "package.json").read_text())
    lock = json.loads((TOOL.DESTINATION / "package-lock.json").read_text())
    # Dependabot collects file dependencies from direct manifest requirements;
    # npm overrides alone do not make a tarball available to its audit helper.
    declared = {
        spec for section in ("dependencies", "devDependencies", "optionalDependencies")
        for spec in manifest.get(section, {}).values() if spec.startswith("file:")
    }
    required = {
        entry["resolved"] for entry in lock["packages"].values()
        if entry.get("resolved", "").startswith("file:")
    }
    assert required <= declared, f"Dependabot cannot fetch {sorted(required - declared)}"
    for spec in required:
        assert (TOOL.DESTINATION / spec.removeprefix("file:")).is_file(), spec


def test_historical_minimatch_companion_binds_only_the_dependency_repair() -> None:
    predecessor = ROOT / "data/receipts/generated/site-v268-qwen-site-surfaces-knowledge-overlay-20261203.json"
    companion = predecessor.with_name("site-v268-minimatch-cache-overlay-20261207.json")
    assert predecessor.name not in TOOL.DEPENDENCY_OVERLAY_RECEIPTS
    successor = json.loads(predecessor.with_name("site-v268-js-fixtures-overlay-20261216.json").read_text())
    overlay = json.loads(companion.read_text())
    assert overlay["predecessor_sha256"] == "sha256:" + hashlib.sha256(predecessor.read_bytes()).hexdigest()
    assert set(overlay["digests"]) == {"package.json", "package-lock.json", "tests/minimatch-security.test.mjs"}
    for name, digest in overlay["digests"].items():
        assert digest == "sha256:" + successor["comparison"][name]["mirror_sha256"]
    recorded = json.loads(predecessor.read_text())
    assert recorded["status"] == "REVIEW_ONLY"
    assert recorded["review"]["human_acceptance"] is False
    assert recorded["review"]["hosted_equivalence"] is False


def test_vite_security_update_includes_the_fixed_native_resolver() -> None:
    # GHSA-p4f5-76q4-ffq7 is fixed in Vite 8.3.7 and Rolldown 1.2.17.
    # Checking only Vite's JS package would miss the vulnerable native resolver.
    manifest = json.loads((TOOL.DESTINATION / "package.json").read_text())
    packages = json.loads((TOOL.DESTINATION / "package-lock.json").read_text())["packages"]
    vite_entries = {name: entry for name, entry in packages.items()
                    if name == "node_modules/vite" or name.endswith("/node_modules/vite")}
    assert vite_entries
    assert manifest["devDependencies"]["vite"] == packages[""]["devDependencies"]["vite"]
    assert manifest["devDependencies"]["vite"] == packages["node_modules/vite"]["version"]
    for name, entry in vite_entries.items():
        version = tuple(int(part) for part in entry["version"].split("."))
        assert version[:2] == (8, 3) and version >= (8, 3, 7), name
    rolldown = packages["node_modules/rolldown"]
    version = tuple(int(part) for part in rolldown["version"].split("."))
    assert version[:2] == (1, 2) and version >= (1, 2, 17)
    bindings = {name: version for name, version in rolldown["optionalDependencies"].items()
                if name.startswith("@rolldown/binding-")}
    assert bindings
    for name, version in bindings.items():
        assert version == rolldown["version"]
        assert packages["node_modules/" + name]["version"] == version


def test_historical_vite_security_companion_remains_immutable() -> None:
    companion = ROOT / "data/receipts/generated/site-v268-vite-security-overlay-20261217.json"
    assert str(companion.relative_to(ROOT)) not in TOOL.DEPENDENCY_OVERLAY_RECEIPTS.values()
    assert TOOL.sha(companion.read_bytes()) == "sha256:3b2846c4916a35a5e7be27c195c714704d07717a5a26738c82019b9202fd8993"
    overlay = json.loads(companion.read_text())
    predecessor = TOOL.RECEIPT.with_name("site-v268-js-fixtures-overlay-20261216.json")
    assert overlay["predecessor_sha256"] == TOOL.sha(predecessor.read_bytes())
    assert overlay["digests"] == {
        "package.json": "sha256:1b5befdb03860e0560afd3b0a05a77f741e061103c64440fa80bef5002f9be9b",
        "package-lock.json": "sha256:3f003141a3db1bcc40793e660ed4d09951bf2b0a8fd589a14a1b652d70956b07",
    }


def test_semver_security_update_covers_every_locked_copy_within_its_major_line() -> None:
    # GHSA-rfgr-cjwv-66j6 affects the 6.x and 7.x copies, including Sharp's
    # production-optional copy. Keep the existing parent ranges and major lines.
    packages = json.loads((TOOL.DESTINATION / "package-lock.json").read_text())["packages"]
    entries = {name: entry for name, entry in packages.items()
               if name == "node_modules/semver" or name.endswith("/node_modules/semver")}
    expected_major = {
        "node_modules/semver": 6,
        "node_modules/@typescript-eslint/typescript-estree/node_modules/semver": 7,
        "node_modules/is-bun-module/node_modules/semver": 7,
        "node_modules/sharp/node_modules/semver": 7,
    }
    assert entries.keys() == expected_major.keys()
    for name, entry in entries.items():
        version = tuple(int(part) for part in entry["version"].split("."))
        major = expected_major[name]
        assert version[0] == major and version >= {6: (6, 3, 2), 7: (7, 8, 6)}[major], name
    assert packages["node_modules/sharp"]["dependencies"]["semver"] == "^7.8.5"
    assert entries["node_modules/sharp/node_modules/semver"]["devOptional"] is True


def test_vite_semver_companion_preserves_the_full_receipt_and_review_holds() -> None:
    assert TOOL.RECEIPT.name == "site-v268-archive-runner-reconciliation-20261223.json"
    predecessor = TOOL.RECEIPT.with_name("site-v268-js-fixtures-overlay-20261216.json")
    companion = ROOT / TOOL.DEPENDENCY_OVERLAY_RECEIPTS[predecessor.name]
    assert companion.name == "site-v268-vite-semver-security-overlay-20261217.json"
    overlay = json.loads(companion.read_text())
    assert overlay["predecessor_sha256"] == TOOL.sha(predecessor.read_bytes())
    assert overlay["predecessor_sha256"] == "sha256:50bcf864cf3d936bc3a0b9564022fb57818dd60fb71b4726349cf8f845f6786d"
    assert set(overlay["digests"]) == {"package.json", "package-lock.json"}
    # This companion is historical once a successor updates the npm files.
    assert TOOL.sha(companion.read_bytes()) == "sha256:21232cc0d88799904283c657648201b930bcccf11e67c239cb59d3adc57d7368"
    receipt, _ = TOOL.reviewed_receipt()
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["human_acceptance"] is False
    assert receipt["review"]["hosted_equivalence"] is False


def test_next_security_companion_binds_only_the_current_npm_files() -> None:
    companion = ROOT / TOOL.DEPENDENCY_OVERLAY_RECEIPTS[TOOL.RECEIPT.name]
    assert companion.name == "site-v268-next-security-overlay-20261228.json"
    overlay = json.loads(companion.read_text())
    assert overlay["predecessor_sha256"] == TOOL.sha(TOOL.RECEIPT.read_bytes())
    assert set(overlay["digests"]) == {"package.json", "package-lock.json"}
    receipt, expected = TOOL.reviewed_receipt()
    for name, digest in overlay["digests"].items():
        assert expected[name] == digest == TOOL.sha((TOOL.DESTINATION / name).read_bytes())
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["human_acceptance"] is False
    assert receipt["review"]["hosted_equivalence"] is False


def test_selected_receipt_verifies_current_dependency_files_and_mirror() -> None:
    receipt, expected = TOOL.reviewed_receipt()
    manifest = json.loads((TOOL.DESTINATION / "package.json").read_text())
    lock = json.loads((TOOL.DESTINATION / "package-lock.json").read_text())
    for section, name, version in (("dependencies", "next", "16.5.3"),
                                   ("devDependencies", "eslint-config-next", "16.4.2")):
        assert manifest[section][name] == lock["packages"][""][section][name] == version
    next_packages = {name: entry for name, entry in lock["packages"].items()
                     if name.startswith("node_modules/@next/") or name in {
                         "node_modules/next", "node_modules/eslint-config-next"}}
    # The runtime-only upgrade leaves the separately pinned lint tooling intact.
    lint_packages = {"node_modules/@next/eslint-plugin-next", "node_modules/eslint-config-next"}
    assert {next_packages[name]["version"] for name in lint_packages} == {"16.4.2"}
    runtime_packages = {name: entry for name, entry in next_packages.items()
                        if name not in lint_packages
                        and not name.startswith("node_modules/@next/safe-image-optimization")}
    assert len(runtime_packages) == 10
    assert {entry["version"] for entry in runtime_packages.values()} == {"16.5.3"}
    image = next_packages["node_modules/@next/safe-image-optimization"]
    assert image["version"] == lock["packages"]["node_modules/next"]["dependencies"]["@next/safe-image-optimization"]
    assert image["optionalDependencies"]
    for name, version in image["optionalDependencies"].items():
        assert lock["packages"]["node_modules/" + name]["version"] == version == image["version"]
    assert manifest["overrides"]["fast-uri"] == lock["packages"]["node_modules/fast-uri"]["version"] == "3.1.9"
    assert manifest["overrides"]["miniflare"]["undici"] == lock["packages"]["node_modules/undici"]["version"] == "7.30.1"
    parser_matcher = "node_modules/@typescript-eslint/typescript-estree/node_modules/minimatch"
    assert manifest["overrides"]["@typescript-eslint/typescript-estree"]["minimatch"] == "11.0.10"
    assert lock["packages"][parser_matcher]["version"] == "11.0.10"
    assert lock["packages"][parser_matcher]["dev"] is True
    assert lock["packages"]["node_modules/minimatch"]["version"] == "3.1.5"
    assert "minimatch" not in manifest["overrides"]  # Legacy ESLint plugins need the callable API.
    assert lock["packages"]["node_modules/cross-spawn"]["version"] == "7.1.2"
    assert lock["packages"]["node_modules/terser"]["version"] == "5.51.4"
    for parent in ("@cloudflare/vite-plugin", "miniflare"):
        assert manifest["overrides"][parent]["ws"] == "8.23.0"
        assert lock["packages"][f"node_modules/{parent}/node_modules/ws"]["version"] == "8.23.0"
    for section, name in (("dependencies", "react"), ("dependencies", "react-dom"), ("devDependencies", "react-server-dom-webpack")):
        assert manifest[section][name] == lock["packages"][""][section][name] == "19.2.9"
        assert lock["packages"]["node_modules/" + name]["version"] == "19.2.9"
    result = TOOL.check()
    assert result["files"] == len(expected) == len(receipt["comparison"])
    assert result["files"] >= 941  # Successors may add explicitly inventoried paths.
    assert result["receipt_file"] == TOOL.RECEIPT.name
    assert result["outcome"] == "PASS"
    assert result["authority"] == "CONTENT_PARITY_ONLY"
    assert result["file_states"]["inherited_repository_overlay"] == 69
    assert result["file_states"]["repository_only_overlay"] == receipt["counts"]["repository_only_overlay"]
    assert result["file_states"]["repository_only_overlay"] >= 79
    assert result["file_states"]["repository_safety_overlay"] == receipt["counts"]["repository_safety_overlay"]
    assert result["file_states"]["repository_safety_overlay"] >= 74
    assert result["withheld_files"] == 262
    assert result["review_acceptance"]["outcome"] == "NOT_EVALUATED"
    assert result["review_acceptance"]["source_and_overlay_review"] == "PENDING"
    assert result["hosted_equivalence"] is False


AVIATION_ADDED = {
    "app/api/aviation/metar/route.ts", "app/api/aviation/pireps/route.ts", "app/aviation-airspace.ts",
    "app/aviation-control.tsx", "app/aviation-weather-server.ts", "app/aviation-weather.ts",
    "docs/aviation-layers.md", "public/data/aviation/kansas-aviation-context.json", "tests/aviation.test.mjs",
}
AVIATION_CHANGED = {
    "app/explorer-controls.css", "app/layer-workspaces.ts", "app/page.tsx", "app/site-architecture.ts",
    "app/site-features.ts", "docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md", "tests/layer-explorer.test.mjs",
}


def test_historical_aviation_receipt_binds_only_the_aviation_overlay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-layers-overlay-20261022.json")
    # Historical bytes are immutable. Current files are checked by the successor test.
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "ec68b24d6445238b64364a2677de575d19e1eb71f388471304e1b26daf6e5ec0"
    receipt, expected = TOOL.reviewed_receipt()
    assert TOOL.RECEIPT.name == "site-v268-aviation-layers-overlay-20261022.json"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-next-security-overlay-20261022.json"
    predecessor_digest = "0ffbfaf7293dede78f560d6e9131b9b6df08069d9fbb7f8582b1243d1f697fae"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == predecessor_digest
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"]) | AVIATION_ADDED
    assert not AVIATION_ADDED & set(previous["comparison"])
    actual_delta = {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"].get(name)}
    assert actual_delta == AVIATION_ADDED | AVIATION_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == actual_delta and len(receipt["repository_reconciliation"]["changes"]) == len(actual_delta)
    for name in actual_delta:
        entry, before = receipt["comparison"][name], previous["comparison"].get(name)
        digest = entry["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        if before is None:
            assert entry["state"] == "repository_only_overlay" and entry["site_sha256"] is None
        else:
            assert entry["site_sha256"] == before["site_sha256"], name
            assert entry["state"] == ("inherited_repository_overlay" if before["state"] == "identical" else before["state"])
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"] if before else None,
            "repository_base_sha256": before["mirror_sha256"] if before else None,
            "mirror_sha256": digest, "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {
        "comparison", "counts", "inventory_sha256", "predecessor_receipt",
        "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
        "repository_reconciliation", "rollback", "security", "validation",
    }
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        delta = {"identical": -4, "inherited_repository_overlay": 4, "repository_only_overlay": 9}.get(key, 0)
        assert receipt["counts"][key] == count + delta, key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"] == previous["review"]
    assert receipt["overlay"] == previous["overlay"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "123d8645b84e705789390f2ca4cbd66cc1eb2f0e"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: item["mirror_sha256"] for name, item in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_pirep_receipt_binds_only_the_weather_parsing_correction(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-pirep-weather-parsing-overlay-20261022.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "8a1ae49ed41d78b9dc25ac97348b217ac4d0e9a91ccf8af7c179bb78bb930dcd"
    receipt, expected = TOOL.reviewed_receipt()
    assert TOOL.RECEIPT.name == "site-v268-pirep-weather-parsing-overlay-20261022.json"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-layers-overlay-20261022.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "ec68b24d6445238b64364a2677de575d19e1eb71f388471304e1b26daf6e5ec0"
    previous = json.loads(predecessor.read_text())
    changed = {"app/aviation-weather.ts", "app/aviation-control.tsx", "tests/aviation.test.mjs", "docs/aviation-layers.md"}
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"][name]} == changed
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed and len(receipt["repository_reconciliation"]["changes"]) == len(changed)
    for name in changed:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # Bound to the receipt's own declaration: the drone-grid/TFR successor
        # changes current bytes of these files, and the selected receipt records that.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["site_sha256"] == before["site_sha256"]
        assert entry["state"] == before["state"] == "repository_only_overlay"
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "inventory_sha256", "predecessor_receipt", "predecessor_receipt_sha256",
                      "recorded_at", "repository_reconciled_base", "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "472747fe92a343472829234f40e85b47d9c8e694"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["hosted_equivalence"] is receipt["review"]["human_acceptance"] is False
    assert receipt["counts"]["repository_withheld"] == 258
    inventory = {name: item["mirror_sha256"] for name, item in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_river_pulse_receipt_binds_only_dismissal_changes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-river-pulse-dismissal-overlay-20261022.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "4cb09be62161eb53f52d575abefecd2624945ef442f2ad1b31149e7e70b26c25"
    receipt, expected = TOOL.reviewed_receipt()
    assert TOOL.RECEIPT.name == "site-v268-river-pulse-dismissal-overlay-20261022.json"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-pirep-weather-parsing-overlay-20261022.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "8a1ae49ed41d78b9dc25ac97348b217ac4d0e9a91ccf8af7c179bb78bb930dcd"
    previous = json.loads(predecessor.read_text())
    changed = {"app/globals.css", "app/hydrology-observatory.tsx", "app/page.tsx",
               "docs/water-flow-paths.md", "tests/river-pulse-visuals.test.mjs"}
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name in receipt["comparison"]
            if receipt["comparison"][name] != previous["comparison"][name]} == changed
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed and len(receipt["repository_reconciliation"]["changes"]) == len(changed)
    for name in changed:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # Bound to the receipt's own declaration: later successors (the Near-here dossier link) change current page.tsx bytes.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["site_sha256"] == before["site_sha256"]
        assert entry["state"] == "inherited_repository_overlay"
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "counts", "inventory_sha256", "predecessor_receipt",
                      "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                      "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + {"identical": -3, "inherited_repository_overlay": 3}.get(key, 0)
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["human_acceptance"] is receipt["review"]["hosted_equivalence"] is False
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "e699ac0a2995ac26fd801fb493c03d03cbdd38c7"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_privacy_receipt_binds_only_home_path_redactions(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-privacy-path-redaction-overlay-20261023.json")
    receipt, expected = TOOL.reviewed_receipt()
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "40e10139fc1eb7101fcecac2528c25c0330191ac3c69852ed28a1ff9fa6a879f"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-river-pulse-dismissal-overlay-20261022.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "4cb09be62161eb53f52d575abefecd2624945ef442f2ad1b31149e7e70b26c25"
    previous = json.loads(predecessor.read_text())
    changed = {"docs/HISTORIC_ROAD_MAP_STUDY.md", "docs/basemap-cache.md", "docs/unified-download-workspace.md"}
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name in receipt["comparison"]
            if receipt["comparison"][name] != previous["comparison"][name]} == changed
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed and len(receipt["repository_reconciliation"]["changes"]) == len(changed)
    for name in changed:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # The immutable receipt above pins the historical bytes. Navigation
        # guidance and the basemap notes (missing-tile warning, 2026-11-18) now
        # have strict selected successors; privacy still holds below.
        digest = declarations[name]["mirror_sha256"]
        if name not in {"docs/unified-download-workspace.md", "docs/basemap-cache.md"}:
            assert hashlib.sha256((TOOL.DESTINATION / name).read_bytes()).hexdigest() == digest
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["site_sha256"] == before["site_sha256"]
        assert entry["state"] == "inherited_repository_overlay"
        assert "`/home/" not in (TOOL.DESTINATION / name).read_text()
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "counts", "inventory_sha256", "predecessor_receipt",
                      "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                      "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + {"identical": -3, "inherited_repository_overlay": 3}.get(key, 0)
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"]["source_and_overlay_review"] == "PENDING"
    assert receipt["review"]["human_acceptance"] is receipt["review"]["hosted_equivalence"] is False
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "ce0aed1abee79dbe5d0eb1f12aa71c633905e02f"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


DRONE_GRID_ADDED = {
    "app/aviation-drone-data.ts", "app/aviation-drone-server.ts", "app/api/aviation/uas-grid/route.ts", "app/api/aviation/tfrs/route.ts",
}
DRONE_GRID_CHANGED = {
    "app/aviation-control.tsx", "app/aviation-weather-server.ts", "app/site-architecture.ts", "app/site-features.ts",
    "docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md", "docs/aviation-layers.md", "tests/aviation.test.mjs",
}


def test_historical_drone_grid_receipt_binds_only_the_grid_and_tfr_overlay(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-drone-grid-tfr-overlay-20261024.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "058b11ff01dff3f692d79a74e96f610518799dee8f75fddf0aadbe2e4052aba1"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-privacy-path-redaction-overlay-20261023.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "40e10139fc1eb7101fcecac2528c25c0330191ac3c69852ed28a1ff9fa6a879f"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"]) | DRONE_GRID_ADDED
    assert not DRONE_GRID_ADDED & set(previous["comparison"])
    delta = {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"].get(name)}
    assert delta == DRONE_GRID_ADDED | DRONE_GRID_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == delta and len(receipt["repository_reconciliation"]["changes"]) == len(delta)
    for name in delta:
        entry, before = receipt["comparison"][name], previous["comparison"].get(name)
        # Bound to the receipt's own declaration: the grid-request fix successor
        # changes current bytes of two of these files, and the selected receipt records that.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        if before is None:
            assert entry["state"] == "repository_only_overlay" and entry["site_sha256"] is None
        else:
            assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"] if before else None,
            "repository_base_sha256": before["mirror_sha256"] if before else None,
            "mirror_sha256": digest, "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "counts", "inventory_sha256", "predecessor_receipt",
                      "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                      "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + {"repository_only_overlay": 4}.get(key, 0), key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"] == previous["review"] and receipt["overlay"] == previous["overlay"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "370e9ad30911fef806aa4fbd2ff25bea6eaf1626"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


DEPENDENCY_OVERRIDE_CHANGED = {"package.json", "package-lock.json"}


def test_historical_dependency_override_receipt_binds_only_the_two_dependency_files(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-fast-uri-undici-security-overlay-20261024.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "e5e6fd1bfb0d7143c0875295037e2e59dcf9deeb2aa1371dab5732e6cb8137f4"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-drone-grid-tfr-overlay-20261024.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "058b11ff01dff3f692d79a74e96f610518799dee8f75fddf0aadbe2e4052aba1"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    delta = {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"][name]}
    assert delta == DEPENDENCY_OVERRIDE_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == delta and len(receipt["repository_reconciliation"]["changes"]) == len(delta)
    # The minimatch successor changes today's bytes. Keep this immutable receipt
    # bound to its original dependency hashes; the selected test checks current bytes.
    digests = {
        "package.json": "174e94477576b1a38cc6c6af92fbe3a46cc1aff961e8b94756015f414d5359b3",
        "package-lock.json": "07123ab5bb8fcb52649740f37848fe786b24b54d27d18ba10c06c87fdab14011",
    }
    for name in delta:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        digest = digests[name]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["state"] == before["state"] == "repository_safety_overlay"
        assert entry["site_sha256"] == before["site_sha256"]
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"],
            "mirror_sha256": digest, "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "inventory_sha256", "predecessor_receipt",
                      "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                      "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"] == previous["review"] and receipt["overlay"] == previous["overlay"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "b9e90c5e7dd7800e337a29bed97a0bd3e14b23d1"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


def test_historical_uas_grid_request_fix_receipt_binds_only_the_fix(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-uas-grid-request-fix-20261024.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "718e1730302527ceed7282bf62512c10d6c4cffa3c974d5e96ced21415eda2cf"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-fast-uri-undici-security-overlay-20261024.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "e5e6fd1bfb0d7143c0875295037e2e59dcf9deeb2aa1371dab5732e6cb8137f4"
    previous = json.loads(predecessor.read_text())
    changed = {"app/aviation-control.tsx", "tests/aviation.test.mjs"}
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"][name]} == changed
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed and len(receipt["repository_reconciliation"]["changes"]) == len(changed)
    for name in changed:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # Bound to the receipt's own declaration: the live-traffic successor changes current bytes of both files.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["state"] == before["state"] == "repository_only_overlay" and entry["site_sha256"] is None
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "inventory_sha256", "predecessor_receipt", "predecessor_receipt_sha256",
                      "recorded_at", "repository_reconciled_base", "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    assert receipt["counts"] == previous["counts"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "e5ea665b351e13149dd09ff5d11d5bc27d928df8"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


LIVE_TRAFFIC_ADDED = {"app/aviation-traffic.ts", "app/aviation-traffic-server.ts", "app/api/aviation/traffic/route.ts"}
LIVE_TRAFFIC_CHANGED = {
    "app/aviation-airspace.ts", "app/aviation-control.tsx", "app/site-architecture.ts", "app/site-features.ts",
    "docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md", "docs/aviation-layers.md", "public/data/aviation/kansas-aviation-context.json",
    "tests/aviation.test.mjs",
}


def test_historical_live_traffic_receipt_binds_only_traffic_and_private_use_airports(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-live-traffic-private-airports-overlay-20261024.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "e5ef16580d831d16534402a8343d080188d3558e166bf57e876327744a3dfcd6"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-uas-grid-request-fix-20261024.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "718e1730302527ceed7282bf62512c10d6c4cffa3c974d5e96ced21415eda2cf"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"]) | LIVE_TRAFFIC_ADDED
    assert not LIVE_TRAFFIC_ADDED & set(previous["comparison"])
    delta = {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"].get(name)}
    assert delta == LIVE_TRAFFIC_ADDED | LIVE_TRAFFIC_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == delta and len(receipt["repository_reconciliation"]["changes"]) == len(delta)
    for name in delta:
        entry, before = receipt["comparison"][name], previous["comparison"].get(name)
        # Bound to the receipt's own declaration: the traffic expiry fix successor changes current bytes of several of these files.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        if before is None:
            assert entry["state"] == "repository_only_overlay" and entry["site_sha256"] is None
        else:
            assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"] if before else None,
            "repository_base_sha256": before["mirror_sha256"] if before else None,
            "mirror_sha256": digest, "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "counts", "inventory_sha256", "predecessor_receipt",
                      "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                      "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + {"repository_only_overlay": 3}.get(key, 0), key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"] == previous["review"] and receipt["overlay"] == previous["overlay"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "151e4f1bca7c3827683955f0fd15f4a7a18b5cfd"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


TRAFFIC_EXPIRY_CHANGED = {"app/aviation-control.tsx", "app/aviation-traffic.ts", "docs/aviation-layers.md", "tests/aviation.test.mjs"}


def test_historical_traffic_expiry_fix_receipt_binds_only_the_fix(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-traffic-expiry-fix-20261024.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "a37218e4ca7dcab4859d3c2a6ed91ed4cef7e147c7bc40cf4c30916094ef1339"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-live-traffic-private-airports-overlay-20261024.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "e5ef16580d831d16534402a8343d080188d3558e166bf57e876327744a3dfcd6"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"][name]} == TRAFFIC_EXPIRY_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == TRAFFIC_EXPIRY_CHANGED and len(receipt["repository_reconciliation"]["changes"]) == len(TRAFFIC_EXPIRY_CHANGED)
    for name in TRAFFIC_EXPIRY_CHANGED:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # Bound to the receipt's own declaration: the identity fix successor changes current bytes of two of these files.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "inventory_sha256", "predecessor_receipt", "predecessor_receipt_sha256",
                      "recorded_at", "repository_reconciled_base", "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    assert receipt["counts"] == previous["counts"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "848461d0a5a9a844f920af9a266290ac6ac7d4eb"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


TRAFFIC_IDENTITY_CHANGED = {"app/aviation-traffic.ts", "tests/aviation.test.mjs"}


def test_historical_traffic_identity_fix_receipt_binds_only_the_fix(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-traffic-identity-fix-20261024.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "80cbf64ded731867de68b7e0dd62ea51014581e3cf7274b7d3fac356670f515b"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-traffic-expiry-fix-20261024.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "a37218e4ca7dcab4859d3c2a6ed91ed4cef7e147c7bc40cf4c30916094ef1339"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"][name]} == TRAFFIC_IDENTITY_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == TRAFFIC_IDENTITY_CHANGED and len(receipt["repository_reconciliation"]["changes"]) == len(TRAFFIC_IDENTITY_CHANGED)
    for name in TRAFFIC_IDENTITY_CHANGED:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # Bound to the receipt's own declaration: the TFR volume successor changes current bytes of the test file.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "inventory_sha256", "predecessor_receipt", "predecessor_receipt_sha256",
                      "recorded_at", "repository_reconciled_base", "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    assert receipt["counts"] == previous["counts"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "0e434a0792ee80966e1411f49bc21c5e938e93df"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


TFR_VOLUMES_CHANGED = {
    "app/aviation-control.tsx", "app/aviation-drone-data.ts", "app/aviation-drone-server.ts", "app/aviation-weather-server.ts",
    "app/site-architecture.ts", "app/site-features.ts", "docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md", "docs/aviation-layers.md",
    "tests/aviation.test.mjs",
}


def test_historical_tfr_volumes_receipt_binds_only_the_tfr_volumes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-tfr-volumes-20261024.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "57b1cdbc695bdd559f50f02346f4ddc448a43231b5e8de62080aaf4fe889380f"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-traffic-identity-fix-20261024.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "80cbf64ded731867de68b7e0dd62ea51014581e3cf7274b7d3fac356670f515b"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"][name]} == TFR_VOLUMES_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == TFR_VOLUMES_CHANGED and len(receipt["repository_reconciliation"]["changes"]) == len(TFR_VOLUMES_CHANGED)
    for name in TFR_VOLUMES_CHANGED:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # Bound to the receipt's own declaration: the 2D chart successor changes current bytes of most of these files.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "inventory_sha256", "predecessor_receipt", "predecessor_receipt_sha256",
                      "recorded_at", "repository_reconciled_base", "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    assert receipt["counts"] == previous["counts"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "9678e903c7cf620373afc26170070a32c2da5e75"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


CHART_2D_ADDED = {"app/aviation-chart.ts", "app/aviation-profile.ts"}
CHART_2D_CHANGED = {
    "app/aviation-airspace.ts", "app/aviation-control.tsx", "app/aviation-drone-data.ts", "app/aviation-traffic.ts",
    "app/site-architecture.ts", "app/site-features.ts", "docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md", "docs/aviation-layers.md",
    "tests/aviation.test.mjs",
}


def test_historical_2d_chart_receipt_binds_only_the_2d_chart(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-2d-chart-20261025.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "0608a4ae27a0bf3e84f758db1fcb1d530808a8b81b078970794b8c87c50da31f"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-tfr-volumes-20261024.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "57b1cdbc695bdd559f50f02346f4ddc448a43231b5e8de62080aaf4fe889380f"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"]) | CHART_2D_ADDED
    assert not CHART_2D_ADDED & set(previous["comparison"])
    delta = {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"].get(name)}
    assert delta == CHART_2D_ADDED | CHART_2D_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == delta and len(receipt["repository_reconciliation"]["changes"]) == len(delta)
    for name in delta:
        entry, before = receipt["comparison"][name], previous["comparison"].get(name)
        # Bound to the receipt's own declaration: the Near-here successor changes current bytes of several of these files.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        if before is None:
            assert entry["state"] == "repository_only_overlay" and entry["site_sha256"] is None
        else:
            assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"] if before else None,
            "repository_base_sha256": before["mirror_sha256"] if before else None,
            "mirror_sha256": digest, "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "counts", "inventory_sha256", "predecessor_receipt",
                      "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                      "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + {"repository_only_overlay": 2}.get(key, 0), key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"] == previous["review"] and receipt["overlay"] == previous["overlay"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "4fd89b28a37211e47a9d5eae9934272fc64f896f"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


NEAR_HERE_ADDED = {"app/aviation-research.ts"}
NEAR_HERE_CHANGED = {
    "app/aviation-control.tsx", "app/page.tsx", "app/site-architecture.ts", "app/site-features.ts",
    "docs/SITE_FEATURE_CONNECTION_ACTION_MAP.md", "docs/aviation-layers.md", "docs/map-research-tools.md", "tests/aviation.test.mjs",
}


def test_historical_near_here_receipt_binds_only_the_dossier_link(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-near-here-dossier-20261025.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "0bbc3d604015b3047dc232ff5e826c41fd60a1abbbde89105a14c98c850a7cf3"
    receipt, expected = TOOL.reviewed_receipt()
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-2d-chart-20261025.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "0608a4ae27a0bf3e84f758db1fcb1d530808a8b81b078970794b8c87c50da31f"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"]) | NEAR_HERE_ADDED
    assert not NEAR_HERE_ADDED & set(previous["comparison"])
    delta = {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"].get(name)}
    assert delta == NEAR_HERE_ADDED | NEAR_HERE_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == delta and len(receipt["repository_reconciliation"]["changes"]) == len(delta)
    for name in delta:
        entry, before = receipt["comparison"][name], previous["comparison"].get(name)
        # Bound to the receipt's own declaration: the dossier Inspect fix changes current bytes of several of these files.
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        if before is None:
            assert entry["state"] == "repository_only_overlay" and entry["site_sha256"] is None
        elif before["state"] == "identical":
            # A previously identical Site file becomes an inherited repository overlay; its Site hash is preserved.
            assert entry["state"] == "inherited_repository_overlay" and entry["site_sha256"] == before["site_sha256"], name
        else:
            assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"] if before else None,
            "repository_base_sha256": before["mirror_sha256"] if before else None,
            "mirror_sha256": digest, "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "counts", "inventory_sha256", "predecessor_receipt",
                      "predecessor_receipt_sha256", "recorded_at", "repository_reconciled_base",
                      "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    for key, count in previous["counts"].items():
        assert receipt["counts"][key] == count + {"repository_only_overlay": 1, "identical": -1, "inherited_repository_overlay": 1}.get(key, 0), key
    assert receipt["status"] == "REVIEW_ONLY"
    assert receipt["review"] == previous["review"] and receipt["overlay"] == previous["overlay"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "d08e613d2cbf41af929a9f4b377b6694035b5ca5"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


DOSSIER_INSPECT_CHANGED = {"app/aviation-control.tsx", "app/page.tsx", "docs/aviation-layers.md", "docs/map-research-tools.md", "tests/aviation.test.mjs"}


def test_historical_dossier_inspect_receipt_binds_only_the_fix(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-aviation-dossier-inspect-20261025.json")
    receipt, expected = TOOL.reviewed_receipt()
    assert TOOL.RECEIPT.name == "site-v268-aviation-dossier-inspect-20261025.json"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-near-here-dossier-20261025.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"] == "0bbc3d604015b3047dc232ff5e826c41fd60a1abbbde89105a14c98c850a7cf3"
    previous = json.loads(predecessor.read_text())
    assert set(receipt) == set(previous)
    assert set(receipt["comparison"]) == set(previous["comparison"])
    assert {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"][name]} == DOSSIER_INSPECT_CHANGED
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == DOSSIER_INSPECT_CHANGED and len(receipt["repository_reconciliation"]["changes"]) == len(DOSSIER_INSPECT_CHANGED)
    for name in DOSSIER_INSPECT_CHANGED:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        digest = declarations[name]["mirror_sha256"]
        assert entry["mirror_sha256"] == digest and expected[name] == "sha256:" + digest
        assert entry["state"] == before["state"] and entry["site_sha256"] == before["site_sha256"], name
        assert declarations[name] == {
            "path": name, "previous_receipt_sha256": before["mirror_sha256"],
            "repository_base_sha256": before["mirror_sha256"], "mirror_sha256": digest,
            "state": entry["state"], "proposed_in_this_change": True,
        }
    administrative = {"comparison", "inventory_sha256", "predecessor_receipt", "predecessor_receipt_sha256",
                      "recorded_at", "repository_reconciled_base", "repository_reconciliation", "rollback", "security", "validation"}
    for key in previous.keys() - administrative:
        assert receipt[key] == previous[key], key
    assert receipt["counts"] == previous["counts"]
    assert receipt["repository_reconciled_base"] == receipt["repository_reconciliation"]["base_commit"] == "965b8783c171a14275e9b25e1ef84c0b174fb9f8"
    assert receipt["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    assert predecessor.name in receipt["rollback"]["mirror"]


AVIATION_BROWSER_CHANGED = {"app/aviation-airspace.ts", "app/aviation-control.tsx", "app/map-layers.css", "app/page.tsx", "docs/aviation-layers.md", "tests/aviation.test.mjs", "tests/local-atlas.test.mjs", "tests/map-hover-sampler.test.mjs", "tests/scene-surface-integration.test.mjs", "tests/inspection-panel.test.mjs"}

def test_historical_receipt_binds_only_aviation_browser_corrections() -> None:
    path = ROOT / "data/receipts/generated/site-v268-aviation-browser-qualification-20261025.json"
    assert hashlib.sha256(path.read_bytes()).hexdigest() == "1da1813c6447b60447cde5aa7fd71693577680fa7aea2faf225ee223e6b9f234"
    receipt = json.loads(path.read_text())
    expected = {name: "sha256:" + entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-dossier-inspect-20261025.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    previous = json.loads(predecessor.read_text())
    assert set(receipt["comparison"]) == set(previous["comparison"])
    delta = {n for n, e in receipt["comparison"].items() if e != previous["comparison"][n]}
    assert delta == AVIATION_BROWSER_CHANGED
    declarations = {e["path"]: e for e in receipt["repository_reconciliation"]["changes"]}
    assert set(declarations) == delta
    for name in delta:
        entry, before = receipt["comparison"][name], previous["comparison"][name]
        # This immutable receipt predates later source edits. Current bytes are
        # checked by the selected successor, not by this historical declaration.
        digest = declarations[name]["mirror_sha256"]
        assert expected[name] == "sha256:" + digest == "sha256:" + declarations[name]["mirror_sha256"]
        assert entry["site_sha256"] == before["site_sha256"]
        assert declarations[name]["previous_receipt_sha256"] == before["mirror_sha256"]
    assert receipt["review"] == previous["review"] and receipt["overlay"] == previous["overlay"]
    assert receipt["status"] == "REVIEW_ONLY" and receipt["review"]["hosted_equivalence"] is False
    inventory = {n:e["mirror_sha256"] for n,e in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def test_history_hold_receipt_withholds_carriers_without_restoring_or_releasing_them(monkeypatch) -> None:
    monkeypatch.setattr(TOOL, "RECEIPT", ROOT / "data/receipts/generated/site-v268-history-catalogue-hold-20261027.json")
    assert hashlib.sha256(TOOL.RECEIPT.read_bytes()).hexdigest() == "d2045f07d743262f6ad18d5c904e91479f533df7f94b87631bcdb3536c95abb4"
    receipt, expected = TOOL.reviewed_receipt()
    assert TOOL.RECEIPT.name == "site-v268-history-catalogue-hold-20261027.json"
    predecessor = ROOT / "data/receipts/generated" / receipt["predecessor_receipt"]
    assert predecessor.name == "site-v268-aviation-browser-qualification-20261025.json"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == receipt["predecessor_receipt_sha256"]
    previous = json.loads(predecessor.read_text())
    removed = {"public/history/people-events.json", "public/history/people-events.csv",
               "app/history-research-model.ts", "scripts/export-history-research.mjs"}
    assert set(previous["comparison"]) - set(receipt["comparison"]) == removed
    assert set(receipt["comparison"]) - set(previous["comparison"]) == {"scripts/validate-history-public.mjs"}
    for name in removed:
        assert name not in expected
        assert not (TOOL.DESTINATION / name).exists()
        assert {"path": name, "state": "repository_withheld", "site_sha256": previous["comparison"][name]["site_sha256"]} in receipt["overlay"]["withheld_paths"]
    declarations = {entry["path"]: entry for entry in receipt["repository_reconciliation"]["changes"]}
    changed = {name for name, entry in receipt["comparison"].items() if entry != previous["comparison"].get(name)}
    assert set(declarations) == changed | removed
    for name in changed:
        # Preserve the historical containment declaration. The active receipt
        # separately checks current source and still rejects withheld carriers.
        digest = declarations[name]["after_sha256"]
        assert declarations[name]["after_sha256"] == receipt["comparison"][name]["mirror_sha256"] == digest
        assert receipt["comparison"][name]["state"] == "repository_safety_overlay"
    for name in set(previous["comparison"]) - changed - removed:
        assert receipt["comparison"][name] == previous["comparison"][name]
    assert receipt["review"] == previous["review"]
    assert receipt["counts"]["repository_withheld"] == previous["counts"]["repository_withheld"] + 4
    assert receipt["repository_reconciliation"]["restored_recorded_paths"] == []
    assert receipt["history_research_containment"]["hosted_verification"] == "NOT_PERFORMED"
    inventory = {name: entry["mirror_sha256"] for name, entry in receipt["comparison"].items()}
    assert receipt["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def test_historical_explorer_successor_preserves_its_declared_overlays() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-minimatch-security-overlay-20261101.json'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == '2a711fde2878b6898c11d0dd8c76a46fb05b9f867da98bf4cb15ce467e584dc6'
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-explorer-recovery-overlay-20261109.json'
    assert hashlib.sha256(path.read_bytes()).hexdigest() == '471f81343aa7e815a11ab22e49ded8a421509e5a892e1900712d4991898a5d49'
    current = json.loads(path.read_text())
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == hashlib.sha256(predecessor.read_bytes()).hexdigest()
    for name in ('site_candidate_commit', 'site_project_id', 'site_version_id', 'site_audience',
                 'site_archive_sha256', 'authoritative_site_source_paths', 'canonical_document_mappings',
                 'canonical_tool_mappings', 'overlay', 'review', 'status'):
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'app/geology-point-explorer.module.css', 'app/geology-point-explorer.tsx',
        'docs/explorer-improvements-2026-11-09.md', 'docs/explorer-followup-2026-11-09.md',
        'tests/connections-status-recovery.test.mjs', 'tests/live-earthquake-context.test.mjs',
        'tests/recovery-navigation.test.mjs', 'tests/geology-point-lifecycle.test.mjs',
        'tests/live-fire-context.test.mjs', 'tests/daily-archive-recovery.test.mjs',
    }
    delta = {name for name in after if after[name] != before.get(name)}
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == delta and len(delta) == 25
    proposed = {name for name, entry in declarations.items() if entry['proposed_in_this_change']}
    assert proposed == {
        'app/api/live-context/route.ts', 'app/daily-archive/workspace.tsx', 'app/geology-point-explorer.tsx',
        'docs/explorer-followup-2026-11-09.md', 'tests/daily-archive.test.mjs',
        'tests/daily-archive-recovery.test.mjs', 'tests/geology-point-lifecycle.test.mjs',
        'tests/live-fire-context.test.mjs',
    }
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == 'a8e6fee3acc05608b57239898a9d1e949dbb9c9c'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    for name in delta:
        entry, declaration, old = after[name], declarations[name], before.get(name)
        assert declaration['previous_receipt_sha256'] == (old['mirror_sha256'] if old else None)
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] != 'identical'
        # Immutable historical bytes are pinned above; the selected successor
        # below checks current files after later corrections.
        digest = entry['mirror_sha256']
        assert declaration['mirror_sha256'] == entry['mirror_sha256'] == digest
        assert declaration['proposed_in_this_change'] == (declaration['repository_base_sha256'] != digest)
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')


def test_historical_source_resilience_successor_preserves_its_declared_corrections_and_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-explorer-recovery-overlay-20261109.json'
    previous_hash = '471f81343aa7e815a11ab22e49ded8a421509e5a892e1900712d4991898a5d49'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-source-resilience-overlay-20261109.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == 'e4c6587b4b5d7c7d858c292ce3c72d9e847c886b48ed017a99f472251fdb065f'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'tests/live-alert-context.test.mjs', 'tests/live-streamflow-context.test.mjs',
        'tests/lightning-transport.test.mjs', 'tests/observatory-science-probe.test.mjs',
        'docs/explorer-source-resilience-2026-11-09.md',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/api/live-context/route.ts', 'app/observatory/workspace.tsx',
        'app/lightning-server.ts', 'app/soil-moisture-server.ts',
        'tests/live-alert-context.test.mjs', 'tests/live-streamflow-context.test.mjs',
        'tests/lightning-transport.test.mjs', 'tests/soil-moisture.test.mjs',
        'tests/observatory-science-probe.test.mjs', 'docs/explorer-source-resilience-2026-11-09.md',
        'tests/live-earthquake-context.test.mjs', 'tests/live-fire-context.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] != 'identical'
        # This predecessor is immutable; current files are verified by its successor.
        digest = entry['mirror_sha256']
        assert digest == entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == '35b54959327fddc284457ea38bedf99304f600f1'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_historical_evidence_review_successor_preserves_its_declared_bytes_and_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-source-resilience-overlay-20261109.json'
    previous_hash = 'e4c6587b4b5d7c7d858c292ce3c72d9e847c886b48ed017a99f472251fdb065f'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-evidence-review-overlay-20261109.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == '94b0359c01ff06eafeb3717dbcd43790583740e60cf1566e91602265f1119063'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'tests/bounded-bytes.test.mjs', 'tests/data-review-lifecycle.test.mjs',
        'tests/land-evidence-recovery.test.mjs', 'docs/explorer-evidence-review-2026-11-09.md',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/api/data-submissions/[id]/route.ts',
        'app/bounded-json.ts',
        'app/data/land-records/workspace.tsx',
        'app/data/workspace.tsx',
        'app/governed-soil-availability.ts',
        'app/governed-water-admin-server.ts',
        'app/lightning-server.ts',
        'app/soil-moisture-server.ts',
        'docs/explorer-evidence-review-2026-11-09.md',
        'tests/bounded-bytes.test.mjs',
        'tests/data-review-lifecycle.test.mjs',
        'tests/governed-soil-control.test.mjs',
        'tests/governed-water-admin.test.mjs',
        'tests/intake-worker.test.mjs',
        'tests/land-evidence-recovery.test.mjs',
        'tests/soil-moisture.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(declarations) == len(current['repository_reconciliation']['changes']) == 16
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == (old['state'] if old and old['state'] != 'identical' else ('repository_safety_overlay' if old else 'repository_only_overlay'))
        # Historical receipt is pinned above; current bytes belong to its successor.
        digest = entry['mirror_sha256']
        assert digest == entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    for state, count in previous['counts'].items():
        expected_count = count + sum(entry['state'] == state for name, entry in after.items() if name not in before)
        expected_count += sum(after[name]['state'] == state for name in changed if name in before)
        expected_count -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected_count, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == 'df48fcfbcc8b3000c84c479bf410a40fd400e54b'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_context_selection_successor_binds_current_bytes_and_preserves_all_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-evidence-review-overlay-20261109.json'
    previous_hash = '94b0359c01ff06eafeb3717dbcd43790583740e60cf1566e91602265f1119063'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-context-selection-overlay-20261109.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == '33e690081788fde1632411fa5943f41fc2f053e36ff288b2840797c92c74ac88'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'tests/noaa-hydrology-transport.test.mjs', 'tests/repository-briefing-recovery.test.mjs',
        'docs/explorer-context-selection-2026-11-09.md',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/api/event-atlas/tile/route.ts',
        'app/api/event-atlas/upstream.ts',
        'app/api/hydrology/noaa/route.ts',
        'app/api/hydrology/streamflow/route.ts',
        'app/globals.css',
        'app/governed-water-control.tsx',
        'app/governed-weather-control.tsx',
        'app/page.tsx',
        'docs/explorer-context-selection-2026-11-09.md',
        'tests/event-atlas.test.mjs',
        'tests/governed-water-export-selection.test.mjs',
        'tests/governed-weather-control.test.mjs',
        'tests/noaa-hydrology-transport.test.mjs',
        'tests/repository-briefing-recovery.test.mjs',
        'tests/river-network-budget.test.mjs',
        'tests/river-network-route.test.mjs',
        'tests/security-upstream.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(declarations) == len(current['repository_reconciliation']['changes']) == 17
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == (old['state'] if old and old['state'] != 'identical' else ('repository_safety_overlay' if old else 'repository_only_overlay'))
        # Historical receipt is immutable; the successor binds current disk bytes.
        digest = entry['mirror_sha256']
        assert digest == entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    for state, count in previous['counts'].items():
        expected_count = count + sum(entry['state'] == state for name, entry in after.items() if name not in before)
        expected_count += sum(after[name]['state'] == state for name in changed if name in before)
        expected_count -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected_count, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == '91e743e940eb1b5f4db2e07473af460f274a2b1b'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_evidence_workspaces_successor_binds_current_bytes_and_preserves_all_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-context-selection-overlay-20261109.json'
    previous_hash = '33e690081788fde1632411fa5943f41fc2f053e36ff288b2840797c92c74ac88'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-evidence-workspaces-overlay-20261109.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == '48dcc1840afc15ff89a3ae4047927b979c17dfe54d2c7d88ec6ea722d809408d'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'docs/explorer-evidence-workspaces-2026-11-09.md',
        'tests/aviation-keyboard-focus.test.mjs',
        'tests/gauge-height-recovery.test.mjs',
        'tests/report-story-persistence.test.mjs',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/api/hydrology/streamflow/route.ts',
        'app/aviation-control.tsx',
        'app/evidence-drawer-data.ts',
        'app/governed-earthquakes-availability.ts',
        'app/governed-storm-events-availability.ts',
        'app/page.tsx',
        'app/report-story-workspaces.tsx',
        'app/workspace-model.ts',
        'app/workspace-storage.ts',
        'docs/explorer-evidence-workspaces-2026-11-09.md',
        'tests/aviation-keyboard-focus.test.mjs',
        'tests/aviation.test.mjs',
        'tests/evidence-drawer-data.test.mjs',
        'tests/gauge-height-recovery.test.mjs',
        'tests/governed-earthquakes-control.test.mjs',
        'tests/governed-storm-events-control.test.mjs',
        'tests/rendered-html.test.mjs',
        'tests/report-story-persistence.test.mjs',
        'tests/snapshot-workflows.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(declarations) == len(current['repository_reconciliation']['changes']) == 19
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == (old['state'] if old and old['state'] != 'identical' else ('repository_safety_overlay' if old else 'repository_only_overlay'))
        # Immutable history; the next successor binds current disk bytes.
        digest = entry['mirror_sha256']
        assert digest == entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    for state, count in previous['counts'].items():
        expected_count = count + sum(entry['state'] == state for name, entry in after.items() if name not in before)
        expected_count += sum(after[name]['state'] == state for name in changed if name in before)
        expected_count -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected_count, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == '05642be1bced8cfbd4bd1ab03e5c83dcc0c2e41f'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_historical_investigation_restore_successor_preserves_recorded_bytes_and_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-evidence-workspaces-overlay-20261109.json'
    previous_hash = '48dcc1840afc15ff89a3ae4047927b979c17dfe54d2c7d88ec6ea722d809408d'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-investigation-restore-overlay-20261109.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == 'c6ccd2d465f9e1eed9da8404cca025d38f550a3fe5a658a26c5812ee27566bcf'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'docs/explorer-investigation-restore-2026-11-09.md',
        'tests/saved-investigation-restore.test.mjs',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/governed-water-control.tsx',
        'app/governed-water.ts',
        'app/hms-smoke-playback-control.tsx',
        'app/page.tsx',
        'app/saved-workspaces.ts',
        'app/snapshot-map.tsx',
        'docs/explorer-investigation-restore-2026-11-09.md',
        'tests/governed-water-export-selection.test.mjs',
        'tests/governed-water-integrity.test.mjs',
        'tests/governed-water.test.mjs',
        'tests/hms-smoke-transition.test.mjs',
        'tests/layer-explorer.test.mjs',
        'tests/runtime-resilience.test.mjs',
        'tests/saved-investigation-restore.test.mjs',
        'tests/snapshot-map-state.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(declarations) == len(current['repository_reconciliation']['changes']) == 15
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == (old['state'] if old and old['state'] != 'identical' else ('repository_safety_overlay' if old else 'repository_only_overlay'))
        digest = entry['mirror_sha256']  # Pinned historical receipt, not moving application bytes.
        assert digest == entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    for state, count in previous['counts'].items():
        expected_count = count + sum(entry['state'] == state for name, entry in after.items() if name not in before)
        expected_count += sum(after[name]['state'] == state for name in changed if name in before)
        expected_count -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected_count, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == '7fdd160adb38ccaceeb6d625b9b26a8cc46486e1'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_historical_reading_context_integrity_successor_preserves_recorded_bytes_and_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-investigation-restore-overlay-20261109.json'
    previous_hash = 'c6ccd2d465f9e1eed9da8404cca025d38f550a3fe5a658a26c5812ee27566bcf'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-reading-context-integrity-overlay-20261109.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == '49f5c868d31d685feaf425eb95dbb8f61f071ae3654a3cd38d4673c115cc225b'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'docs/explorer-reading-context-integrity-2026-11-09.md',
        'tests/hydrology-unit-integrity.test.mjs',
        'tests/record-inspector-recovery.test.mjs',
        'tests/repository-modal-focus.test.mjs',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/blm-plss-inspector.tsx',
        'app/bridge-record-inspector.tsx',
        'app/hydrology-observatory.tsx',
        'app/page.tsx',
        'app/water-flow-context.ts',
        'docs/explorer-reading-context-integrity-2026-11-09.md',
        'tests/hydrology-unit-integrity.test.mjs',
        'tests/modal-background.test.mjs',
        'tests/mobile-compatibility.test.mjs',
        'tests/scene-surface-integration.test.mjs',
        'tests/record-inspector-recovery.test.mjs',
        'tests/repository-modal-focus.test.mjs',
        'tests/water-flow-context.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(declarations) == len(current['repository_reconciliation']['changes']) == 13
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == (old['state'] if old and old['state'] != 'identical' else ('repository_safety_overlay' if old else 'repository_only_overlay'))
        # Immutable historical receipt is pinned above; successor validates moving app bytes.
        digest = entry['mirror_sha256']
        assert digest == entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    for state, count in previous['counts'].items():
        expected_count = count + sum(entry['state'] == state for name, entry in after.items() if name not in before)
        expected_count += sum(after[name]['state'] == state for name in changed if name in before)
        expected_count -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected_count, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == 'e99759bb6cc6936d1ebe0f2b00d6b14892479e14'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_historical_share_context_integrity_successor_preserves_recorded_bytes_and_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-reading-context-integrity-overlay-20261109.json'
    previous_hash = '49f5c868d31d685feaf425eb95dbb8f61f071ae3654a3cd38d4673c115cc225b'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-share-context-integrity-overlay-20261109.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == 'd12d8a8ab30d83f7da1ccc01fc0e27d9b721218ca542f6435f90e8e4f81ffc20'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'docs/explorer-share-context-integrity-2026-11-09.md',
        'tests/explorer-share-terrain.test.mjs',
        'tests/observatory-weather-qualifiers.test.mjs',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/api/event-atlas/weather/route.ts',
        'app/observatory/workspace.tsx',
        'app/page.tsx',
        'app/soil-moisture.ts',
        'docs/explorer-share-context-integrity-2026-11-09.md',
        'tests/explorer-share-terrain.test.mjs',
        'tests/map-connections.test.mjs',
        'tests/observatory-weather-qualifiers.test.mjs',
        'tests/soil-moisture.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(declarations) == len(current['repository_reconciliation']['changes']) == 9
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == (old['state'] if old and old['state'] != 'identical' else ('repository_safety_overlay' if old else 'repository_only_overlay'))
        # Immutable historical receipt is pinned above; the selected successor validates current bytes.
        digest = entry['mirror_sha256']
        assert digest == entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    for state, count in previous['counts'].items():
        expected_count = count + sum(entry['state'] == state for name, entry in after.items() if name not in before)
        expected_count += sum(after[name]['state'] == state for name in changed if name in before)
        expected_count -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected_count, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == 'ed202b8f89a5d13e8a4851319669a6c325671f6a'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_historical_replay_record_successor_preserves_recorded_bytes_and_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-share-context-integrity-overlay-20261109.json'
    previous_hash = 'd12d8a8ab30d83f7da1ccc01fc0e27d9b721218ca542f6435f90e8e4f81ffc20'
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / 'site-v268-replay-record-integrity-overlay-20261110.json'
    current = json.loads(path.read_text())
    assert hashlib.sha256(path.read_bytes()).hexdigest() == 'afeba6365d7ae31476518ee403d615433b05e6365c62d6ea2765c7e2e078f0ec'
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == previous_hash
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'source_identity_currentness', 'validation', 'rollback'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == previous['counts']['repository_withheld'] == 262
    before, after = previous['comparison'], current['comparison']
    assert set(before) <= set(after)
    assert set(after) - set(before) == {
        'app/observatory/inspection.ts',
        'docs/explorer-replay-record-integrity-2026-11-10.md',
        'tests/observatory-inspection-frame.test.mjs',
    }
    changed = {name for name in after if after[name] != before.get(name)}
    assert changed == {
        'app/observatory/inspection.ts',
        'app/observatory/workspace.tsx',
        'docs/explorer-replay-record-integrity-2026-11-10.md',
        'tests/observatory-inspection-frame.test.mjs',
    }
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(declarations) == len(current['repository_reconciliation']['changes']) == 4
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        declaration, entry, old = declarations[name], after[name], before.get(name)
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == (old['state'] if old and old['state'] != 'identical' else ('repository_safety_overlay' if old else 'repository_only_overlay'))
        # The immutable historical receipt is hash-pinned above. The selected
        # successor and strict inventory check bind all current application bytes.
        assert entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
        if TOOL.RECEIPT == path:
            assert hashlib.sha256((TOOL.DESTINATION / name).read_bytes()).hexdigest() == entry['mirror_sha256']
    for state, count in previous['counts'].items():
        expected_count = count + sum(entry['state'] == state for name, entry in after.items() if name not in before)
        expected_count += sum(after[name]['state'] == state for name in changed if name in before)
        expected_count -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected_count, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == '028ffa0870068741c5594c716ae2b21ea22955f3'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    assert current['source_identity_currentness'].startswith('PREDECESSOR_DECLARATION_ONLY')
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def test_historical_react_flight_successor_binds_patched_dependencies_and_preserves_all_holds() -> None:
    directory = ROOT / 'data/receipts/generated'
    predecessor = directory / 'site-v268-replay-record-integrity-overlay-20261110.json'
    previous = json.loads(predecessor.read_text())
    receipt_path = directory / 'site-v268-react-flight-security-overlay-20261111.json'
    assert hashlib.sha256(receipt_path.read_bytes()).hexdigest() == '45900dd9bca1cecc7756f8f701ce43fb8081177b4d0844dd98042b674431854c'
    current = json.loads(receipt_path.read_text())
    assert current['predecessor_receipt'] == predecessor.name
    assert current['predecessor_receipt_sha256'] == hashlib.sha256(predecessor.read_bytes()).hexdigest() == 'afeba6365d7ae31476518ee403d615433b05e6365c62d6ea2765c7e2e078f0ec'
    administrative = {'comparison', 'counts', 'inventory_sha256', 'recorded_at',
                      'predecessor_receipt', 'predecessor_receipt_sha256', 'repository_reconciled_base',
                      'repository_reconciliation', 'validation', 'rollback', 'security'}
    assert set(current) == set(previous)
    for name in previous.keys() - administrative:
        assert current[name] == previous[name], name
    assert current['status'] == 'REVIEW_ONLY'
    assert current['review']['source_and_overlay_review'] == 'PENDING'
    assert current['review']['human_acceptance'] is current['review']['hosted_equivalence'] is False
    assert current['counts']['repository_withheld'] == 262
    assert current['security']['predecessor_declaration_only'] == previous['security']
    before, after = previous['comparison'], current['comparison']
    changed = {'package.json', 'package-lock.json', 'tests/react-flight-security.test.mjs',
               'docs/react-flight-security-20261111.md'}
    assert set(after) - set(before) == changed - {'package.json', 'package-lock.json'}
    assert {name for name in after if after[name] != before.get(name)} == changed
    declarations = {entry['path']: entry for entry in current['repository_reconciliation']['changes']}
    assert set(declarations) == changed
    assert len(current['repository_reconciliation']['changes']) == 4
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        entry, old, declaration = after[name], before.get(name), declarations[name]
        old_hash = old['mirror_sha256'] if old else None
        assert declaration['proposed_in_this_change'] is True
        assert declaration['repository_base_sha256'] == declaration['previous_receipt_sha256'] == old_hash
        assert entry['site_sha256'] == (old['site_sha256'] if old else None)
        assert entry['state'] == declaration['state'] == ('repository_safety_overlay' if old else 'repository_only_overlay')
        # Immutable historical bytes are hash-pinned above; selected parity checks current files.
        assert entry['mirror_sha256'] == declaration['mirror_sha256'] != old_hash
    for state, count in previous['counts'].items():
        expected = count + sum(after[name]['state'] == state for name in changed)
        expected -= sum(before[name]['state'] == state for name in changed if name in before)
        assert current['counts'][state] == expected, state
    assert current['repository_reconciled_base'] == current['repository_reconciliation']['base_commit'] == '60b9b7bc3aba19e7346b8cc2791bff1c5e69672e'
    assert current['repository_reconciliation']['authority'] == 'CONTENT_PARITY_ONLY'
    assert current['repository_reconciliation']['restored_recorded_paths'] == []
    inventory = {name: entry['mirror_sha256'] for name, entry in after.items()}
    assert current['inventory_sha256'] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def _assert_transport_successor(receipt_name, predecessor_name, predecessor_sha, changed, base_commit, *, already_merged=False, merged_paths=()):
    directory = ROOT / "data/receipts/generated"
    path, predecessor_path = directory / receipt_name, directory / predecessor_name
    current, previous = json.loads(path.read_text()), json.loads(predecessor_path.read_text())
    assert hashlib.sha256(predecessor_path.read_bytes()).hexdigest() == predecessor_sha
    assert current["predecessor_receipt"] == predecessor_name
    assert current["predecessor_receipt_sha256"] == predecessor_sha
    administrative = {"comparison", "counts", "inventory_sha256", "recorded_at",
                      "predecessor_receipt", "predecessor_receipt_sha256", "repository_reconciled_base",
                      "repository_reconciliation", "validation", "rollback"}
    assert set(current) == set(previous)
    for key in previous.keys() - administrative:
        assert current[key] == previous[key], key
    assert current["review"]["source_and_overlay_review"] == "PENDING"
    assert current["review"]["hosted_equivalence"] is current["review"]["human_acceptance"] is False
    assert current["status"] == "REVIEW_ONLY"
    assert current["counts"]["repository_withheld"] == 262
    before, after = previous["comparison"], current["comparison"]
    assert set(before) <= set(after)
    assert {name for name in after if after[name] != before.get(name)} == changed
    declarations = {entry["path"]: entry for entry in current["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed
    assert len(current["repository_reconciliation"]["changes"]) == len(changed)
    for name in set(before) - changed:
        assert after[name] == before[name], name
    for name in changed:
        entry, old, declaration = after[name], before.get(name), declarations[name]
        old_hash = old["mirror_sha256"] if old else None
        merged = already_merged or name in merged_paths
        assert declaration["proposed_in_this_change"] is (not merged)
        assert declaration["previous_receipt_sha256"] == old_hash
        assert declaration["repository_base_sha256"] == (entry["mirror_sha256"] if merged else old_hash)
        assert entry.get("site_sha256") == (old.get("site_sha256") if old else None)  # repository-only entries may omit the key
        state = old["state"] if old and old["state"] != "identical" else ("repository_safety_overlay" if old else "repository_only_overlay")
        assert entry["state"] == declaration["state"] == state
        assert entry["mirror_sha256"] == declaration["mirror_sha256"] != old_hash
        if TOOL.RECEIPT == path:
            # A later dependency companion may supersede only the npm digests.
            # Keep the historical delta checks above; validate current bytes
            # against the selected full receipt plus its validated companion.
            _, expected = TOOL.reviewed_receipt()
            assert TOOL.sha((TOOL.DESTINATION / name).read_bytes()) == expected[name]
    for state, count in previous["counts"].items():
        expected = count + sum(after[name]["state"] == state for name in changed)
        expected -= sum(before[name]["state"] == state for name in changed if name in before)
        assert current["counts"][state] == expected, state
    assert current["repository_reconciled_base"] == current["repository_reconciliation"]["base_commit"] == base_commit
    assert current["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    assert current["repository_reconciliation"]["restored_recorded_paths"] == []
    inventory = {name: entry["mirror_sha256"] for name, entry in after.items()}
    assert current["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def test_flight_binary_successor_preserves_immutable_history_and_all_holds():
    _assert_transport_successor(
        "site-v268-flight-binary-preload-overlay-20261111.json",
        "site-v268-react-flight-security-overlay-20261111.json",
        "45900dd9bca1cecc7756f8f701ce43fb8081177b4d0844dd98042b674431854c",
        {"vite.config.ts", "tests/react-flight-security.test.mjs", "worker/rsc-stream-hints.mjs",
         "tests/rsc-stream-hints.test.mjs", "docs/flight-binary-preload-hints-20261111.md"},
        "d4b02bfa6b5f0f27bb4e9b4374bf7578e80490c4",
    )


def test_zod_successor_preserves_flight_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-zod-collection-security-overlay-20261111.json",
        "site-v268-flight-binary-preload-overlay-20261111.json",
        "2a88c1b8eed0121016dd4bb67a00efc865ff8f87990bc8629f1bd8666ab43eb1",
        {"package.json", "package-lock.json", "tests/zod-collection-security.test.mjs",
         "docs/zod-collection-security-20261111.md"},
        "35c26af900e73c2473fd423ec42ed6b7602de997",
    )
    manifest = json.loads((TOOL.DESTINATION / "package.json").read_text())
    lock = json.loads((TOOL.DESTINATION / "package-lock.json").read_text())
    assert manifest["overrides"]["eslint-plugin-react-hooks"]["zod"] == "4.6.6"
    selected = {name: entry["version"] for name, entry in lock["packages"].items()
                if name.endswith("/node_modules/zod") or name == "node_modules/zod"}
    assert selected == {"node_modules/zod": "4.6.6"}


def test_interval_recovery_successor_preserves_zod_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-interval-recovery-overlay-20261111.json",
        "site-v268-zod-collection-security-overlay-20261111.json",
        "c12677c0b6e91f386d1179ac6e13d280aff0f904d697be27ce14c31397c149f9",
        {"app/observatory/workspace.tsx", "app/observatory/load-deadline.ts",
         "tests/observatory-load-recovery.test.mjs", "docs/observatory-interval-recovery-20261111.md"},
        "b4c07171560e19f8d72690dcaee03876f8b0e70e",
    )


def test_documentation_successor_preserves_interval_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-documentation-refresh-overlay-20261111.json",
        "site-v268-interval-recovery-overlay-20261111.json",
        "624562a174b9a97fe74a2511e35fd17ad03c03a124b29a988dc15dbd5829e0a1",
        {"README.md", "docs/README.md", "docs/observatory-replay.md",
         "docs/api-connections.md", "docs/daily-archive.md",
         "docs/map-research-tools.md", "docs/water-flow.md"},
        "d4d84171653a2f2582b48ece511dc010857fde15",
    )


def test_underground_map_space_successor_preserves_documentation_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-underground-map-space-overlay-20261111.json",
        "site-v268-documentation-refresh-overlay-20261111.json",
        "78dcd988961739cb5c76fc0fedc557c1a80c073e062973f42af2d47f829b29d7",
        {"app/aquifer-volume-view.tsx", "app/cutaway-locator.ts",
         "app/selected-surface-map.tsx", "app/subsurface.module.css",
         "docs/underground-explorer.md", "tests/cutaway-locator.test.mjs",
         "tests/selected-surface.test.mjs",
         "tests/underground-map-space.test.mjs"},
        "c9e4c808ced2be92548863b5636ff8af6885facb",
    )


def test_navigation_successor_preserves_underground_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-navigation-recovery-overlay-20261111.json",
        "site-v268-underground-map-space-overlay-20261111.json",
        "5d48938c94ee08a05a048590d42b9f1fb3a03d7a5d02522b0e50c1f4cd18f08a",
        {"app/downloads/workspace.tsx", "app/report-story-workspaces.tsx",
         "tests/download-workspace-ui.test.mjs", "tests/report-story-persistence.test.mjs",
         "docs/unified-download-workspace.md", "docs/explorer-evidence-workspaces-2026-11-09.md"},
        "cdc1008e9addd1811cde5e754e436b315792f2df",
    )


def test_source_read_successor_preserves_navigation_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-source-read-recovery-overlay-20261111.json",
        "site-v268-navigation-recovery-overlay-20261111.json",
        "7ad81427133e52cf538d90ebc9f96c9869dbc61b56244e3b33c27da7618f3160",
        {"app/history-reader-model.ts", "app/history/prentis-1909/page.tsx",
         "app/underground-resources.tsx", "tests/history-library.test.mjs",
         "tests/underground-resources.test.mjs", "tests/source-read-recovery.test.mjs",
         "docs/kansas-history-library.md", "docs/underground-explorer.md"},
        "a421ab22c3f71c87bf9bf06f6208f8ba4ffcffbc",
    )


def test_reviewed_requests_successor_preserves_source_read_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-reviewed-control-requests-overlay-20261111.json",
        "site-v268-source-read-recovery-overlay-20261111.json",
        "7a1879a85b4147072e8956cd9342bb2defc130b615266c1f052ba5906c240287",
        {"app/bounded-json.ts", "app/governed-earthquakes-control.tsx",
         "app/governed-soil-control.tsx", "app/governed-storm-events-control.tsx",
         "app/governed-water-control.tsx", "app/governed-weather-control.tsx",
         "docs/README.md", "docs/governed-earthquakes.md", "docs/governed-soil.md",
         "docs/governed-storm-events.md", "docs/governed-water.md", "docs/governed-weather.md",
         "docs/reviewed-control-requests.md", "tests/governed-earthquakes-control.test.mjs",
         "tests/governed-soil-control.test.mjs", "tests/governed-storm-events-control.test.mjs",
         "tests/governed-water-export-selection.test.mjs", "tests/governed-weather-control.test.mjs",
         "tests/reviewed-control-request-integrity.test.mjs"},
        "d58bd53a33bbe83a0f77dd98bc1b74a3d594aa7f",
    )


def test_discovery_layers_successor_preserves_reviewed_requests_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-discovery-layers-overlay-20261113.json",
        "site-v268-reviewed-control-requests-overlay-20261111.json",
        "bbd566849d5b9d915fd6801b28ba8cce2be41d047be32524e732ac0d1381beec",
        {"app/api/live-context/route.ts", "app/api/source-download/route.ts",
         "app/evidence-drawer-data.ts", "app/explorer-controls.css", "app/kansas-discovery-layers.ts",
         "app/layer-workspaces.ts", "app/live-context.ts", "app/map-layers.css",
         "app/map-starters-control.tsx", "app/map-starters.ts", "app/page.tsx",
         "app/site-connections.ts", "app/site-features.ts", "app/source-downloads.ts",
         "docs/README.md", "docs/explorer-discovery-layers-2026-11-13.md",
         "scripts/qwen-knowledge-curated.mjs", "scripts/qwen-knowledge-pack.mjs",
         "scripts/qwen-local-contract.mjs", "tests/kansas-discovery-layers.test.mjs",
         "tests/local-qwen-bridge.test.mjs", "tests/map-starters.test.mjs",
         "tests/qwen-real-envelope-size.test.mjs", "tests/rendered-html.test.mjs",
         "tests/runtime-resilience.test.mjs", "tests/temporal-sweep.test.mjs"},
        "e61e89a4c01ff24a760224db497382901e8ab9f3",
    )


def test_globe_zoom_stops_successor_preserves_discovery_layers_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-globe-zoom-stops-overlay-20261113.json",
        "site-v268-discovery-layers-overlay-20261113.json",
        "936d5ed1eb5a19e6fe83c063c6b289f21c47b09d95d3f242bf27e05f4030f827",
        {"app/live-context.ts", "tests/kansas-discovery-layers.test.mjs"},
        "680ff92ae225899d2940723b9a0a95afe1646c8a",
    )


def test_outdoor_access_soil_successor_preserves_globe_zoom_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-outdoor-access-soil-overlay-20261113.json",
        "site-v268-globe-zoom-stops-overlay-20261113.json",
        "ce4d34a11e278f55d7ab84d92278d2f2e9aacf0a2c4a86dac76902e8e352702e",
        {"app/api/live-context/route.ts", "app/api/source-download/route.ts", "app/evidence-drawer-data.ts",
         "app/kansas-discovery-layers.ts", "app/layer-workspaces.ts", "app/live-context.ts", "app/page.tsx",
         "app/site-connections.ts", "app/site-features.ts", "app/source-downloads.ts",
         "docs/README.md", "docs/explorer-outdoor-access-soil-layers-2026-11-13.md",
         "scripts/qwen-knowledge-pack.mjs", "scripts/qwen-local-contract.mjs",
         "tests/kansas-discovery-layers.test.mjs", "tests/local-qwen-bridge.test.mjs",
         "tests/rendered-html.test.mjs", "tests/runtime-resilience.test.mjs"},
        "a921a27523802ef35d1080f0c52cc18ac3b3b76c",
    )


def test_wiha_notes_privacy_successor_preserves_outdoor_access_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-wiha-notes-privacy-overlay-20261113.json",
        "site-v268-outdoor-access-soil-overlay-20261113.json",
        "bd9a187afc2351c77118f47cfbb6d987a0fea705e7a716b97f392e008ea8f2aa",
        {"app/api/live-context/route.ts", "app/evidence-drawer-data.ts",
         "docs/explorer-outdoor-access-soil-layers-2026-11-13.md", "tests/kansas-discovery-layers.test.mjs"},
        "d787e1c4c6f11e74265abd283ec22add3d90692a",
    )


def test_frontier_trails_successor_preserves_wiha_notes_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-frontier-trails-overlay-20261114.json",
        "site-v268-wiha-notes-privacy-overlay-20261113.json",
        "26ce1160975a1bdd68e78f2a202350dfc6addd126baca262d6b40e0b8d3971ea",
        {"app/api/live-context/route.ts", "app/api/source-download/route.ts", "app/evidence-drawer-data.ts",
         "app/kansas-discovery-layers.ts", "app/layer-workspaces.ts", "app/live-context.ts", "app/map-starters.ts",
         "app/page.tsx", "app/site-connections.ts", "app/site-features.ts", "app/source-downloads.ts",
         "docs/README.md", "docs/explorer-frontier-trails-2026-11-14.md",
         "scripts/qwen-knowledge-pack.mjs", "scripts/qwen-local-contract.mjs",
         "tests/kansas-discovery-layers.test.mjs", "tests/local-qwen-bridge.test.mjs", "tests/map-starters.test.mjs",
         "tests/rendered-html.test.mjs", "tests/runtime-resilience.test.mjs"},
        "08d5d9d5e682308b870299a40aab394308973578",
    )


def test_trail_offsets_successor_preserves_frontier_trails_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-trail-offsets-overlay-20261114.json",
        "site-v268-frontier-trails-overlay-20261114.json",
        "1ea1f2de3bed96004eb2f579a0e127229d4795d509d79b933beaa3f51099bd33",
        {"app/live-context.ts", "docs/explorer-frontier-trails-2026-11-14.md", "tests/kansas-discovery-layers.test.mjs"},
        "33b69ce6c93a0961706548360f7f55a73e1286a7",
    )


def test_trail_places_successor_preserves_trail_offsets_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-trail-places-overlay-20261114.json",
        "site-v268-trail-offsets-overlay-20261114.json",
        "e3b8e9a692bfe18944d9748e7860e1273d3d1d5b5d069a39c3543cee982d51a4",
        {"app/api/live-context/route.ts", "app/api/source-download/route.ts", "app/evidence-drawer-data.ts",
         "app/kansas-discovery-layers.ts", "app/layer-workspaces.ts", "app/live-context.ts", "app/map-starters.ts",
         "app/page.tsx", "app/site-connections.ts", "app/site-features.ts", "app/source-downloads.ts",
         "docs/explorer-frontier-trails-2026-11-14.md", "scripts/qwen-knowledge-pack.mjs", "scripts/qwen-local-contract.mjs",
         "tests/kansas-discovery-layers.test.mjs", "tests/local-qwen-bridge.test.mjs", "tests/rendered-html.test.mjs",
         "tests/runtime-resilience.test.mjs"},
        "774220c04f46df4ab7160fbe6c4a9a49b41417e5",
    )


def test_guides_categories_successor_preserves_trail_places_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-guides-categories-overlay-20261115.json",
        "site-v268-trail-places-overlay-20261114.json",
        "af303217aa3358db11bffb337485c40ee0fed0c319018ce9abd68e1c853bb030",
        {"app/api/source-download/route.ts", "app/explore/drought-and-water/page.tsx", "app/explore/explore.module.css",
         "app/explore/frontier-trails/page.tsx", "app/explore/guide-page.tsx", "app/explore/historic-places/page.tsx",
         "app/explore/hunting-and-wildlife-areas/page.tsx", "app/explore/page.tsx", "app/landing-guides.ts",
         "app/layer-workspaces.ts", "app/page.tsx", "app/topics/page.tsx", "tests/kansas-discovery-layers.test.mjs",
         "tests/landing-guides.test.mjs"},
        "54725be513186123529998c68aa391aa9bc97a1a",
    )


def test_bridge_clusters_successor_preserves_guides_categories_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-bridge-clusters-overlay-20261115.json",
        "site-v268-guides-categories-overlay-20261115.json",
        "0992b5b20871d05e9858fa88c47cbf1b0bf4cdcc0effe66d27c23e7e58ca9ac6",
        {"app/api/bridge-detail/route.ts", "app/api/live-context/kdot-bridges.ts", "app/api/live-context/route.ts",
         "app/evidence-drawer-data.ts", "app/kansas-discovery-layers.ts", "app/kansas-reference-layers.ts", "app/kdot-bridges.ts",
         "app/layer-json-reads.ts", "app/live-context.ts", "app/map-starters.ts", "app/page.tsx", "app/site-connections.ts",
         "app/site-features.ts", "docs/kdot-bridge-clusters-20261115.md", "docs/smoke-imagery-bridges.md",
         "scripts/qwen-knowledge-pack.mjs", "tests/bridge-records.test.mjs", "tests/kansas-reference-layers.test.mjs",
         "tests/kdot-bridges.test.mjs", "tests/layer-lifecycle.test.mjs", "tests/live-alert-context.test.mjs",
         "tests/live-earthquake-context.test.mjs", "tests/live-fire-context.test.mjs", "tests/live-streamflow-context.test.mjs",
         "tests/rendered-html.test.mjs", "tests/security-upstream.test.mjs", "tests/temporal-sweep.test.mjs"},
        "55dad5950ca31ec2b976a309c48818c77cb04477",
    )


def test_register_clusters_successor_preserves_bridge_clusters_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-register-clusters-overlay-20261116.json",
        "site-v268-bridge-clusters-overlay-20261115.json",
        "a8b1a222a00f1c2ec842b7a1df7f45a816b6a22c18c4ee8039219e82f254ab10",
        {"app/context-clusters.ts", "app/explore/kansas-bridges/page.tsx", "app/landing-guides.ts", "app/live-context.ts",
         "app/modal-background.ts", "app/page.tsx", "docs/kdot-bridge-clusters-20261115.md",
         "tests/kansas-discovery-layers.test.mjs", "tests/kdot-bridges.test.mjs", "tests/landing-guides.test.mjs",
         "tests/modal-background.test.mjs", "tests/rendered-html.test.mjs", "tests/temporal-sweep.test.mjs",
         "tests/water-flow-sync.test.mjs"},
        "665a9124c5bed7e56cd1df7bc2569f0108ab8163",
    )


def test_next_runtime_reconciliation_preserves_history_and_review_boundaries():
    directory = ROOT / "data/receipts/generated"
    predecessor = directory / "site-v268-register-clusters-overlay-20261116.json"
    previous_hash = "47a1a62d7bdc4a1e56e287a83e781dcd28c55dfb85e53e0993df91af9fc8a59f"
    assert hashlib.sha256(predecessor.read_bytes()).hexdigest() == previous_hash
    previous = json.loads(predecessor.read_text())
    path = directory / "site-v268-next-runtime-reconciliation-20261117.json"
    current = json.loads(path.read_text())
    assert current["predecessor_receipt"] == predecessor.name
    assert current["predecessor_receipt_sha256"] == previous_hash
    administrative = {"comparison", "inventory_sha256", "recorded_at", "predecessor_receipt",
                      "predecessor_receipt_sha256", "repository_reconciled_base",
                      "repository_reconciliation", "validation", "rollback"}
    assert set(current) == set(previous)
    for key in previous.keys() - administrative:
        assert current[key] == previous[key], key
    before, after = previous["comparison"], current["comparison"]
    changed = {"package.json", "package-lock.json"}
    assert set(before) == set(after)
    assert {name for name in before if before[name] != after[name]} == changed
    declarations = {entry["path"]: entry for entry in current["repository_reconciliation"]["changes"]}
    assert set(declarations) == changed
    assert len(current["repository_reconciliation"]["changes"]) == 2
    for name in changed:
        old, entry, declaration = before[name], after[name], declarations[name]
        for key in old.keys() - {"mirror_sha256", "difference"}:
            assert entry[key] == old[key], (name, key)
        digest = entry["mirror_sha256"]
        if TOOL.RECEIPT == path:
            assert hashlib.sha256((TOOL.DESTINATION / name).read_bytes()).hexdigest() == digest
        assert declaration["previous_receipt_sha256"] == old["mirror_sha256"] != digest
        assert declaration["repository_base_sha256"] == declaration["mirror_sha256"] == entry["mirror_sha256"] == digest
        assert declaration["proposed_in_this_change"] is False  # Already integrated by Dependabot.
    assert current["repository_reconciled_base"] == current["repository_reconciliation"]["base_commit"] == "e87494a7d29390fabe7f6398d0b345ff884f2fe8"
    assert current["repository_reconciliation"]["restored_recorded_paths"] == []
    assert current["repository_reconciliation"]["authority"] == "CONTENT_PARITY_ONLY"
    inventory = {name: entry["mirror_sha256"] for name, entry in after.items()}
    assert current["inventory_sha256"] == hashlib.sha256(json.dumps(inventory, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def test_old_new_data_successor_preserves_runtime_reconciliation_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-old-new-data-overlay-20261118.json",
        "site-v268-next-runtime-reconciliation-20261117.json",
        "71014ac5978ac478d273d70214acde6145d1c6f25a9e7999f6561f6185084dee",
        {"README.md", "app/about/page.tsx", "app/api/live-context/route.ts",
         "app/explore/aquifers-and-groundwater/page.tsx", "app/explore/earthquakes-in-kansas/page.tsx", "app/explore/explore.module.css",
         "app/explore/fire-and-smoke/page.tsx", "app/explore/guide-page.tsx", "app/explore/land-cover-and-public-lands/page.tsx",
         "app/explore/land-survey-and-soils/page.tsx", "app/explore/page.tsx", "app/explore/rivers-and-floods/page.tsx",
         "app/explore/roads-and-railroads/page.tsx", "app/explore/storms-and-severe-weather/page.tsx", "app/governed-water-control.tsx",
         "app/kansas-discovery-layers.ts", "app/landing-guides.ts", "app/layer-json-reads.ts",
         "app/layer-workspaces.ts", "app/layout.tsx", "app/lightning-flash-loop.tsx",
         "app/live-context.ts", "app/map-performance.ts", "app/map-starters-control.tsx",
         "app/map-starters.ts", "app/map-toolbar.tsx", "app/not-found.tsx",
         "app/observatory/sources/page.tsx", "app/observatory/workspace.tsx", "app/page.tsx",
         "app/robots.ts", "app/science-events.ts", "app/site-connections.ts",
         "app/site-features.ts", "app/site-identity.ts", "app/sitemap.ts",
         "app/soil-moisture-control.tsx", "app/topics/page.tsx", "app/water-release-console.tsx",
         "docs/README.md", "docs/explorer-frontier-trails-2026-11-14.md", "docs/explorer-old-and-new-data-2026-11-18.md",
         "docs/layer-lifecycle-performance.md", "package.json", "scripts/measure-layer-lifecycle.mjs",
         "scripts/qwen-knowledge-curated.mjs", "scripts/qwen-knowledge-pack.mjs", "tests/docs-index.test.mjs",
         "tests/kansas-discovery-layers.test.mjs", "tests/kansas-reference-layers.test.mjs", "tests/landing-guides.test.mjs",
         "tests/layer-explorer.test.mjs", "tests/layer-lifecycle.test.mjs", "tests/map-starters.test.mjs",
         "tests/observatory-science-probe.test.mjs", "tests/rendered-html.test.mjs", "tests/runtime-resilience.test.mjs",
         "tests/sitemap-robots.test.mjs", "tests/topic-organization.test.mjs"},
        "2aaf6626a5a2e8c8bd5bdefc13c3c0a6eb811619",
    )


def test_console_kdwp_followup_successor_preserves_old_new_data_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-console-kdwp-followup-overlay-20261118.json",
        "site-v268-old-new-data-overlay-20261118.json",
        "b0aff0e696153c09be88169fdf3da3d8ef5d0d6f1089f473e88293c989dc181f",
        {"app/api/live-context/route.ts", "app/water-release-console.tsx", "docs/explorer-old-and-new-data-2026-11-18.md",
         "tests/kansas-discovery-layers.test.mjs", "tests/water-release-console-reads.test.mjs"},
        "1584fd15edd6a70b588e3f4177d52d0d13c0050d",
    )


def test_coverage_pass_2_successor_preserves_followup_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-coverage-pass-2-overlay-20261118.json",
        "site-v268-console-kdwp-followup-overlay-20261118.json",
        "bc2aa67e432f700622ecbf7447861441dcabc7baa12bc78e07edc2be3e2d15f8",
        {"app/api/live-context/route.ts", "app/explore/kansas-aquifers/page.tsx", "app/explore/lightning-and-the-sky/page.tsx",
         "app/landing-guides.ts", "app/map-starters.ts", "app/page.tsx",
         "app/site-features.ts", "docs/explorer-old-and-new-data-2026-11-18.md", "tests/kansas-discovery-layers.test.mjs",
         "tests/landing-guides.test.mjs", "tests/map-starters.test.mjs"},
        "e4e0b1032f29077551a4abf2afcb89c3bd6fe22a",
    )


def test_picomatch_redos_successor_preserves_coverage_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-picomatch-redos-overlay-20261118.json",
        "site-v268-coverage-pass-2-overlay-20261118.json",
        "5d348893284ce8a9d327056bab161fef57398babe78b7492183db9709de3252c",
        {"package-lock.json", "package.json", "tests/picomatch-redos.test.mjs", "vendor/picomatch-2.3.2-kfm.1.tgz",
         "vendor/picomatch-4.0.7-kfm.1.tgz", "vendor/picomatch-kfm.md"},
        "3e4137714e97c960dad7cf10e973481559a14782",
    )


def test_basemap_gap_warning_successor_preserves_picomatch_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-basemap-gap-warning-overlay-20261118.json",
        "site-v268-picomatch-redos-overlay-20261118.json",
        "862f2d6958e7a68d9bfa4398b765070727b8517db5db2368c75c71fd8a014917",
        {"app/basemap-raster-health.ts", "app/page.tsx", "docs/basemap-cache.md",
         "tests/basemap-raster-health.test.mjs", "tests/cutaway-basemap-failure.test.mjs"},
        "c31a6825ce7393a75d1de0671f55764af3f243dd",
    )


def test_coverage_pass_3_successor_preserves_basemap_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-coverage-pass-3-overlay-20261118.json",
        "site-v268-basemap-gap-warning-overlay-20261118.json",
        "b8d6e7254b15cfa34813f08e0b66cf8c43e80eaf6f7afc25612176bd28f76658",
        {"app/explore/terrain-and-slope/page.tsx", "app/landing-guides.ts", "app/map-starters.ts", "app/site-features.ts",
         "docs/README.md", "docs/explorer-old-and-new-data-2026-11-18.md", "tests/landing-guides.test.mjs",
         "tests/map-starters.test.mjs"},
        "ccb28a12cc5768ee7578f7d796d6cdcfac2304f2",
    )


def test_accessible_names_successor_preserves_coverage_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-accessible-names-overlay-20261118.json",
        "site-v268-coverage-pass-3-overlay-20261118.json",
        "f09cb36d2ed83db2992de66f306af0f283e09a3216d72e080bb5af5707b67f53",
        {"app/aquifer-volume-view.tsx", "app/downloads/workspace.tsx", "app/earth-engine-globe.tsx",
         "app/historical-topo-control.tsx", "app/hydrology-observatory.tsx", "app/local-atlas-control.tsx",
         "app/map-toolbar.tsx", "app/observatory/storm-panel.tsx", "app/observatory/workspace.tsx", "app/page.tsx",
         "app/public-map-browser.tsx", "app/public-map-preview.tsx", "app/selected-surface-map.tsx",
         "app/storm-events-queue.tsx", "app/subsurface-three.tsx", "app/underground-panel.tsx",
         "tests/accessible-names.test.mjs", "tests/mobile-compatibility.test.mjs", "tests/rendered-html.test.mjs"},
        "bef673cc4c1694f6bd1628ce7c50b75dddba35d9",
    )


def test_dead_controls_successor_preserves_accessible_names_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-dead-controls-overlay-20261118.json",
        "site-v268-accessible-names-overlay-20261118.json",
        "4a739e343fcec1d0b098603aa721997e459d880809be0185af46cb6b7f163029",
        {"app/page.tsx", "tests/aviation.test.mjs", "tests/rendered-html.test.mjs"},
        "1cef2d54bd6d9ce3827f0e4614f0ff440299cec2",
    )


def test_trail_site_clusters_successor_preserves_dead_controls_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-trail-site-clusters-overlay-20261118.json",
        "site-v268-dead-controls-overlay-20261118.json",
        "4dd639f2b0100619ef6e679418cb45ff4030357f2d7a61ef7d4813591f3e7959",
        {"app/context-clusters.ts", "app/live-context.ts", "docs/kdot-bridge-clusters-20261115.md",
         "tests/kansas-discovery-layers.test.mjs"},
        "12c39b6bb118aecf750fc063bf113aba5db4ab85",
    )


def test_storm_times_successor_preserves_trail_site_clusters_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-storm-times-overlay-20261118.json",
        "site-v268-trail-site-clusters-overlay-20261118.json",
        "0d385a6aadbbdb981b91cbfc42846882688cd23351bd33365d3ed9dc90fff17b",
        {"app/event-atlas.ts", "app/observatory/workspace.tsx", "tests/event-atlas.test.mjs"},
        "8fdefd21d68ea8263566421bb83b238a6ad1f989",
    )


def test_page_heading_successor_preserves_storm_times_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-page-heading-overlay-20261118.json",
        "site-v268-storm-times-overlay-20261118.json",
        "b602a8eb2d94f1bf95141a65b6f4a6589691cd3127d6724388d2707e829385cc",
        {"app/explorer-controls.css", "app/map-layers.css", "app/page.tsx", "tests/accessible-names.test.mjs"},
        "03d477b2da3f08c5d1a7ac65a45a1d21a618601b",
    )


def test_hunting_access_overview_successor_preserves_page_heading_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-hunting-access-overview-overlay-20261119.json",
        "site-v268-page-heading-overlay-20261118.json",
        "0457931eab8cc5e9465db5aade65de7eb655e91dcf78b909a1685287f7ba7e77",
        {"app/context-clusters.ts", "app/live-context.ts", "docs/kdot-bridge-clusters-20261115.md",
         "tests/kansas-discovery-layers.test.mjs"},
        "effb3de6d6ddb7fe62e784f4a60cb875be2af6d5",
    )


def test_underground_soil_recovery_successor_preserves_hunting_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-underground-soil-recovery-overlay-20261118.json",
        "site-v268-hunting-access-overview-overlay-20261119.json",
        "55a9798d6ad5ab7239a5e16176ea3cdbca4df6f0535c4e827480e50ff3f3ce16",
        {"app/underground-panel.tsx", "docs/underground-explorer.md",
         "tests/subsurface-slice.test.mjs", "tests/underground-soil-view.test.mjs"},
        "ca7c97598e96f7891f17ad32190462c46130a380",
    )


def test_underground_survey_recovery_successor_preserves_soil_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-underground-survey-recovery-overlay-20261119.json",
        "site-v268-underground-soil-recovery-overlay-20261118.json",
        "9ee93aae7ba3e13eb2ccc8263de7c251e91433960db4fde5ac3b32f631152b58",
        {"app/underground-panel.tsx", "docs/subsurface-geophysics.md",
         "tests/underground-surveys-view.test.mjs"},
        "875758d4d90078429a9ac487629458a0852922fa",
    )
    # The later POSIX-version successor now owns the current inventory selector.


def test_picomatch_posix_version_successor_preserves_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-picomatch-posix-version-overlay-20261119.json",
        "site-v268-underground-survey-recovery-overlay-20261119.json",
        "492ef2cb2d1ef42f6f1bd987b85083d2695d9e729dedd0be7c166c019054edc0",
        {"package-lock.json", "tests/picomatch-redos.test.mjs",
         "vendor/picomatch-2.3.2-kfm.1.tgz", "vendor/picomatch-kfm.md"},
        "6142bfcc5f50f7db5677ca0d211d0083a5d39df9",
    )
    # The Connections response-recovery successor now owns the current selector.


def test_connections_response_recovery_successor_preserves_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-connections-response-recovery-overlay-20261119.json",
        "site-v268-picomatch-posix-version-overlay-20261119.json",
        "52a77d56d280cbe808bfb4b9afc5174e2b9aa25dde5559db53486727050d807d",
        {"app/connections/workspace.tsx", "tests/connections-status-recovery.test.mjs"},
        "1f33854127007e9fffbd2fea59281b39678c02ab",
    )
    # A later immutable successor now owns the current selector.


def test_geology_preview_recovery_successor_preserves_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-geology-preview-recovery-overlay-20261119.json",
        "site-v268-connections-response-recovery-overlay-20261119.json",
        "f8fc7e73ccb875fac2b97833d1873123646015001b9f9b5aa0b416be2c57f451",
        {'app/geology-point-explorer.tsx', 'tests/geology-point-explorer.test.mjs', 'tests/geology-point-lifecycle.test.mjs'},
        "6c2fda695a08942e4373420d78418e117c23c8cc",
    )
    # A later immutable successor now owns the current selector.


def test_connections_capture_recovery_successor_preserves_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-connections-capture-recovery-overlay-20261119.json",
        "site-v268-geology-preview-recovery-overlay-20261119.json",
        "d0a0062c6d65c177b3d17d892ab9ae3737d2925678497bdf70a5f0a9b49e19ac",
        {'tests/connections-capture-recovery.test.mjs', 'app/connections/workspace.tsx', 'tests/connections-status-recovery.test.mjs'},
        "4e7612adbd5cdee5bfeae87d2a76ae49faa45bdf",
    )


def test_live_context_deadline_successor_preserves_inventory_and_all_holds():
    _assert_transport_successor(
        'site-v268-live-context-deadline-overlay-20261119.json',
        'site-v268-connections-capture-recovery-overlay-20261119.json',
        'd47bf1e7147dcbe9350b6d84e9c662f2a8a18362d64e58fbe055a219830d2df2',
        {"app/api/live-context/route.ts", "tests/live-context-deadline.test.mjs"},
        'ff0d7b7a4a0ee54395c5039ae03b6ec8ecbbf3f8',
    )

    # A later immutable successor now owns the current selector.


def test_unused_code_successor_preserves_connections_capture_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-unused-code-overlay-20261119.json",
        "site-v268-connections-capture-recovery-overlay-20261119.json",
        "d47bf1e7147dcbe9350b6d84e9c662f2a8a18362d64e58fbe055a219830d2df2",
        {
            "app/api-connections-runtime/provider-10.mjs",
            "app/api-connections-runtime/provider-14.mjs",
            "app/api-connections-runtime/provider-6.mjs",
            "app/crop-casma-control.tsx",
            "eslint.config.mjs",
            "tests/aquifer-layers.test.mjs",
            "tests/lightning-archive.test.mjs",
            "tests/rendered-html.test.mjs",
            "tests/river-network-budget.test.mjs",
            "tests/water-flow-sync.test.mjs",
        },
        "ff0d7b7a4a0ee54395c5039ae03b6ec8ecbbf3f8",
    )


def test_live_context_deadline_main_reconciliation_preserves_both_histories():
    _assert_transport_successor(
        'site-v268-live-context-deadline-main-reconciliation-20261119.json',
        'site-v268-unused-code-overlay-20261119.json',
        '5e1cdd95fe8b727760df4b2e1ffab477221f08aa6347a450a34efc1ae98a0737',
        {"app/api/live-context/route.ts", "tests/live-context-deadline.test.mjs"},
        '0c882dedae7a492678b281f3e5be5b8fa3221126',
    )
    current = json.loads((ROOT / 'data/receipts/generated' / 'site-v268-live-context-deadline-main-reconciliation-20261119.json').read_text())
    prior = ROOT / "data/receipts/generated" / current["repository_reconciliation"]["prior_branch_receipt"]
    assert prior.name == 'site-v268-live-context-deadline-overlay-20261119.json'
    assert hashlib.sha256(prior.read_bytes()).hexdigest() == current["repository_reconciliation"]["prior_branch_receipt_sha256"] == 'c0b0b2bd2487f1feda0808371196e6f38235b99575d9655588bc3a12e75f0f11'


def test_connections_profile_outcomes_successor_preserves_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-connections-profile-outcomes-overlay-20261119.json",
        "site-v268-unused-code-overlay-20261119.json",
        "5e1cdd95fe8b727760df4b2e1ffab477221f08aa6347a450a34efc1ae98a0737",
        {'tests/connections-profile-recovery.test.mjs', 'app/connections/workspace.tsx'},
        "0c882dedae7a492678b281f3e5be5b8fa3221126",
    )
    # A later immutable successor now owns the current selector.


def test_live_context_deadline_profile_reconciliation_preserves_both_histories():
    _assert_transport_successor(
        'site-v268-live-context-deadline-profile-reconciliation-20261119.json',
        'site-v268-connections-profile-outcomes-overlay-20261119.json',
        '4d228837ea07ab67ad06800f09e355c1d5465d39edee1edab73aca5d3fe83597',
        {"app/api/live-context/route.ts", "tests/live-context-deadline.test.mjs"},
        "162d89630c78860c9e3751bc548153ada62c6f57",
    )
    # A later immutable successor now owns the current selector.
    current = json.loads((ROOT / 'data/receipts/generated/site-v268-live-context-deadline-profile-reconciliation-20261119.json').read_text())
    prior = ROOT / "data/receipts/generated" / current["repository_reconciliation"]["prior_branch_receipt"]
    assert prior.name == 'site-v268-live-context-deadline-main-reconciliation-20261119.json'
    assert hashlib.sha256(prior.read_bytes()).hexdigest() == current["repository_reconciliation"]["prior_branch_receipt_sha256"] == '625ee4c76b964dbf77221a866f3fa42639680f57a0d506014c2167c65d378ec7'


def test_connections_action_deadlines_successor_preserves_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-connections-action-deadlines-overlay-20261119.json",
        "site-v268-live-context-deadline-profile-reconciliation-20261119.json",
        "aaf6382348101fb0c649427ca03152a490d8b0089b5ffa9dca0013f844ef195d",
        {'tests/connections-status-recovery.test.mjs', 'tests/connections-action-deadlines.test.mjs', 'app/connections/workspace.tsx'},
        "f0bda109e334964776e9cd5362a4b309dba2ced4",
    )


def test_guides_counted_circles_successor_preserves_connections_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-guides-counted-circles-overlay-20261120.json",
        "site-v268-connections-action-deadlines-overlay-20261119.json",
        "04e89490eedac516d9c56ff92a2848485d833bbc93cadec6310210f771ded8f7",
        {"app/landing-guides.ts", "tests/landing-guides.test.mjs"},
        "c47f52e185bd1c6540801af8551c75cf12e6cbb6",
    )


def test_view_tally_successor_preserves_guides_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-view-tally-overlay-20261121.json",
        "site-v268-guides-counted-circles-overlay-20261120.json",
        "d43a616be8458d22bc707b9d3b5824844f94146ed53f09a958a15049dafaffa4",
        {"app/map-layers.css", "app/page.tsx", "app/view-tally-line.tsx", "app/view-tally.ts", "docs/kdot-bridge-clusters-20261115.md", "tests/view-tally.test.mjs"},
        "12e71c04b659903ee9e60d740bfa576e38994c41",
    )


def test_view_tally_status_successor_preserves_view_tally_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-view-tally-status-overlay-20261121.json",
        "site-v268-view-tally-overlay-20261121.json",
        "df432a0dc112c711894fc96a16afbff39d266c22c683e6040e8e601fe917e106",
        {"app/map-layers.css", "app/page.tsx", "app/view-tally-line.tsx", "app/view-tally.ts", "docs/kdot-bridge-clusters-20261115.md", "tests/view-tally.test.mjs"},
        "25f6f6b541d7eca0966cc6ca78e27091f205633a",
    )


def test_view_highlights_successor_preserves_view_tally_status_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-view-highlights-overlay-20261121.json",
        "site-v268-view-tally-status-overlay-20261121.json",
        "ba320613f47b77c9c465f1ab7843e87f46bc0d25b57cbd00290273773e73ae84",
        {"app/map-layers.css", "app/view-tally-line.tsx", "app/view-tally.ts", "docs/kdot-bridge-clusters-20261115.md", "tests/view-tally.test.mjs"},
        "dd52826484401adfabd9e24b1a2a20d5b6ce869a",
    )


def test_county_baseline_resilience_successor_preserves_view_highlights_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-county-baseline-resilience-overlay-20261122.json",
        "site-v268-view-highlights-overlay-20261121.json",
        "bdf999b5491b38a5d06352ea4008778a5c3e19bc782ded46ae1b0c1a4e25a561",
        {"app/county-baseline.ts", "docs/README.md", "docs/county-baseline-resilience-20261122.md", "tests/county-baseline.test.mjs"},
        "93435e62dc1b47dbc79b3415d088d5094d54a97a",
    )


def test_highlight_select_successor_preserves_county_baseline_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-highlight-select-overlay-20261122.json",
        "site-v268-county-baseline-resilience-overlay-20261122.json",
        "da54ee196a4eb5c8ba6619b77168ac5e2859fcf128a20b3032c475e269862738",
        {"app/map-layers.css", "app/page.tsx", "app/view-tally-line.tsx", "app/view-tally.ts", "docs/kdot-bridge-clusters-20261115.md", "tests/view-tally.test.mjs"},
        "37715cf20e8de11519ffc3c7d5ac0ef11d283f67",
    )


def test_kept_feed_answers_successor_preserves_highlight_select_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-kept-feed-answers-overlay-20261122.json",
        "site-v268-highlight-select-overlay-20261122.json",
        "f43978f90bb8e34a9fc9db97adf7bfff86bb5d5339eed3c66009460f39096547",
        {
            "app/api/live-context/route.ts", "docs/README.md", "docs/live-context-kept-answers-20261122.md",
            "tests/kansas-discovery-layers.test.mjs", "tests/live-alert-context.test.mjs", "tests/live-context-kept-feeds.test.mjs",
            "tests/live-fire-context.test.mjs", "tests/live-streamflow-context.test.mjs",
        },
        "088b2e129995a5f561422d8c1b1fa55e9665e840",
    )


def test_kept_feeds_parity_successor_preserves_kept_feed_answers_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-kept-feeds-parity-overlay-20261122.json",
        "site-v268-kept-feed-answers-overlay-20261122.json",
        "68b7908aad2d732d4e8c1707965fcaddc577a597c94de8ae8ac14a4fa471fe7e",
        {"docs/live-context-kept-answers-20261122.md", "tests/live-context-kept-feeds.test.mjs"},
        "169d32c4d2258f2cd600174b8c5f0b26c5652b20",
    )


def test_topo_catalog_address_successor_preserves_kept_feeds_parity_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-topo-catalog-address-overlay-20261122.json",
        "site-v268-kept-feeds-parity-overlay-20261122.json",
        "a9b6a0915d7bc6fa65293276239d6c3b2bd524f47f31a4183f68906b3818fa4b",
        {
            "app/api/event-atlas/upstream.ts", "app/historical-topo.ts",
            "tests/historical-topo-quota.test.mjs", "tests/historical-topo.test.mjs",
        },
        "9890000f2e9f337c689817fdfc63910eaa383026",
    )


def test_web_fixes_successor_preserves_topo_catalog_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-web-fixes-overlay-20261124.json",
        "site-v268-topo-catalog-address-overlay-20261122.json",
        "e05414c89cd644be40d3b51ca45b84aec26cc9c2f333fe71487a9085a28e29b2",
        WEB_FIXES_CHANGED,
        "de7901fd65f5287f246acdb61d83c25a84db4c38",
    )


WEB_FIXES_CHANGED = {
    "app/knowledge/record/page.tsx", "tests/knowledge-record-retry.test.mjs",
}


def test_web_cleanup_successor_preserves_web_fixes_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-web-cleanup-overlay-20261124.json",
        "site-v268-web-fixes-overlay-20261124.json",
        "da3d968886f5878c145fec8baba570ef99968571bb8a2689fdd133532949a169",
        WEB_CLEANUP_CHANGED,
        "709332690ad4ebf5db49e0bdb00244bd22969de6",
    )


WEB_CLEANUP_CHANGED = {
    "app/api/event-atlas/radar-frame/route.ts",
    "app/api/event-atlas/tile/route.ts",
    "app/daily-archive/workspace.tsx",
    "app/data/land-records/workspace.tsx",
    "app/daylight-layer.ts",
    "app/earth-engine-export.ts",
    "app/globals.css",
    "app/governed-water-admin-server.ts",
    "app/hms-smoke-playback-control.tsx",
    "app/local-cache-settings.tsx",
    "app/map-layer-composition.ts",
    "app/map-layers.css",
    "app/page.tsx",
    "app/scene-overlays.ts",
    "app/soil-moisture-control.tsx",
    "app/subsurface-model.ts",
    "tests/event-atlas.test.mjs",
}


def test_web_followups_successor_preserves_web_cleanup_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-web-followups-overlay-20261125.json",
        "site-v268-web-cleanup-overlay-20261124.json",
        "010617fd8b38213876db1139ef22b4076db1faf22e3ad12bd90a5d6657f796a8",
        WEB_FOLLOWUPS_CHANGED,
        "9de4defdf49c71925491a932477d258100fc5ce6",
    )


WEB_FOLLOWUPS_CHANGED = {
    "app/api/daily-archive/route.ts",
    "app/api/data-submissions/[id]/route.ts",
    "app/api/earth-engine-context/activate/route.ts",
    "app/api/historical-topo/activate/route.ts",
    "app/api/historical-topo/overlay/route.ts",
    "app/api/lightning/tiles/[frame]/[z]/[x]/[y]/route.ts",
    "app/api/subsurface/soil/route.ts",
    "app/chatgpt-auth.ts",
    "app/connection-map.tsx",
    "app/data/land-records/page.tsx",
    "app/data/page.tsx",
    "app/download-library.tsx",
    "app/earth-engine-context-client.ts",
    "app/earth-engine-context/install/installer.tsx",
    "app/earth-engine-display.tsx",
    "app/globals.css",
    "app/historical-topo-overlay-server.ts",
    "app/history/people-events/page.tsx",
    "app/history/prentis-1909/layout.tsx",
    "app/knowledge/layout.tsx",
    "app/knowledge/record/layout.tsx",
    "app/lightning-flash-loop.tsx",
    "app/map-layers.css",
    "app/page.tsx",
    "app/scene-effects.css",
    "app/stewards/page.tsx",
    "tests/chatgpt-auth-return-path.test.mjs",
    "tests/daily-archive-auth.test.mjs",
    "tests/download-center.test.mjs",
    "tests/earth-engine-history-contract.test.mjs",
    "tests/earth-engine-installer-selection.test.mjs",
    "tests/historical-topo-quota.test.mjs",
    "tests/historical-topo-routes.test.mjs",
    "tests/intake-worker.test.mjs",
    "tests/lightning-flash-loop-order.test.mjs",
    "tests/lightning-transport.test.mjs",
    "tests/subsurface-soil.test.mjs",
}


def test_web_a11y_perf_successor_preserves_web_followups_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-web-a11y-perf-overlay-20261125.json",
        "site-v268-web-followups-overlay-20261125.json",
        "33f0bb824ebdc07bb57ce6392e12301002956dd1e575b669d4ad31c599548902",
        WEB_A11Y_PERF_CHANGED,
        "de7ec1d5aa39b9db46672189986212e5eb0a1026",
    )


WEB_A11Y_PERF_CHANGED = {
    "app/explorer-guide.tsx",
    "app/page.tsx",
    "app/scene-effects-controls.tsx",
}


def test_page_scroll_successor_preserves_web_a11y_perf_inventory_and_all_holds():
    _assert_transport_successor(
        "site-v268-page-scroll-overlay-20261126.json",
        "site-v268-web-a11y-perf-overlay-20261125.json",
        "c0c163b418a17fa60417d15646668af73a66d6bccbb4b058da20885f153d5852",
        PAGE_SCROLL_CHANGED,
        "1f82ec8b908679ad6e2c102818f7185e0dc9340a",
    )


PAGE_SCROLL_CHANGED = {
    "app/earth-engine/workspace.module.css",
    "app/globals.css",
}


def test_heat_and_rain_successor_preserves_source_history_and_all_holds():
    predecessor = ROOT / "data/receipts/generated/site-v268-page-scroll-overlay-20261126.json"
    _assert_transport_successor(
        "site-v268-heat-and-rain-overlay-20261126.json",
        predecessor.name,
        "49aeed616db60e8f8e6e2a45dc9fcf5952f8b2257dd9cc6280e115311b3f71e8",
        HEAT_AND_RAIN_CHANGED,
        "363ab3d86800f966910cdc5ed7168d7be5573e9e",
    )


HEAT_AND_RAIN_CHANGED = {
    "app/labs/heat-and-rain/heat-and-rain.jsx",
    "app/labs/heat-and-rain/page.tsx",
    "app/labs/heat-and-rain/heat-and-rain.module.css",
    "app/labs/heat-and-rain/climate-model.mjs",
    "app/labs/heat-and-rain/snapshot-loader.mjs",
    "app/labs/heat-and-rain/snapshot-manifest.json",
    "app/observatory/sources/page.tsx",
    "app/sitemap.ts",
    "docs/README.md",
    "docs/heat-and-rain-lab.md",
    "public/science-data/daily-climate/usw00013985-d69ba63bc5223929.json",
    "public/science-data/daily-climate/usw00003928-b945aa52a206ad3f.json",
    "public/science-data/daily-climate/usw00013996-46bce3b93367f4a5.json",
    "scripts/prepare-daily-climate.py",
    "tests/heat-and-rain.test.mjs",
    "tests/heat-and-rain-ui.test.mjs",
}


def test_drought_soil_science_successor_preserves_source_history_and_all_holds():
    _assert_transport_successor(
        "site-v268-drought-soil-science-overlay-20261126.json",
        "site-v268-heat-and-rain-overlay-20261126.json",
        "8c120e4011dc386101217d6fe78811be598bcab218babdbd843972e1dee356e6",
        DROUGHT_SOIL_SCIENCE_CHANGED,
        "8f455b794cea5c047130e604b942198e598682c5",
    )


DROUGHT_SOIL_SCIENCE_CHANGED = {
    "app/labs/county-drought/county-drought.jsx",
    "app/labs/county-drought/county-drought.module.css",
    "app/labs/county-drought/drought-model.mjs",
    "app/labs/county-drought/page.tsx",
    "app/labs/county-drought/snapshot-loader.mjs",
    "app/labs/county-drought/snapshot-manifest.json",
    "app/labs/heat-and-rain/heat-and-rain.jsx",
    "app/labs/soil-profile/page.tsx",
    "app/labs/soil-profile/snapshot-loader.mjs",
    "app/labs/soil-profile/snapshot-manifest.json",
    "app/labs/soil-profile/soil-model.mjs",
    "app/labs/soil-profile/soil-profile.jsx",
    "app/labs/soil-profile/soil-profile.module.css",
    "app/layer-workspaces.ts",
    "app/observatory/sources/page.tsx",
    "app/page.tsx",
    "app/science/page.tsx",
    "app/science/science-model.mjs",
    "app/science/science.module.css",
    "app/science/snapshot-loader.mjs",
    "app/sitemap.ts",
    "docs/README.md",
    "docs/drought-and-soil-labs.md",
    "public/science-data/county-drought/kansas-4ca3a97c9d597afe.json",
    "public/science-data/soil-profile/03067-38078772371cbf34.json",
    "public/science-data/soil-profile/53974-d7476f6fba73aa93.json",
    "scripts/prepare-drought-and-soil.py",
    "tests/county-drought-ui.test.mjs",
    "tests/drought-and-soil.test.mjs",
    "tests/soil-profile-ui.test.mjs",
}


def test_science_compression_successor_preserves_data_and_all_holds():
    _assert_transport_successor(
        "site-v268-science-compression-overlay-20261126.json",
        "site-v268-drought-soil-science-overlay-20261126.json",
        "b86bb419658de1f63df50bee618357df808f5675be86d02886fee3e33d44b395",
        {"app/science/snapshot-loader.mjs", "tests/drought-and-soil.test.mjs"},
        "02f2a7c312c449c03e21b8ccaa18f80a99a61d71",
    )


def test_science_deadline_successor_preserves_runtime_data_and_all_holds():
    _assert_transport_successor(
        "site-v268-science-test-deadlines-overlay-20261126.json",
        "site-v268-science-compression-overlay-20261126.json",
        "1effdf8a2026ee37bb27a0f11a896fcc965a086bed2034dafd1b18cba302751b",
        {"tests/heat-and-rain.test.mjs", "tests/drought-and-soil.test.mjs"},
        "7ccf135966acf3deb63220347f3bb87eb033f1d2",
    )


def test_daily_air_quality_successor_preserves_scientific_states_and_all_holds():
    _assert_transport_successor(
        "site-v268-daily-air-quality-overlay-20261126.json",
        "site-v268-science-test-deadlines-overlay-20261126.json",
        "41a1f7c165cce5c1a8bea94372352aa08b9fe2d68484c5c9fc787bdf098dc119",
        DAILY_AIR_QUALITY_CHANGED,
        "54973bc72508f0fe5d4d249458c566ea93c54f2f",
    )
    manifest = json.loads((TOOL.DESTINATION / "app/labs/daily-air-quality/snapshot-manifest.json").read_text())
    assert manifest["review"] == manifest["admission"] == "PENDING"
    assert manifest["release"] == "UNRELEASED"


DAILY_AIR_QUALITY_CHANGED = {
    "app/labs/daily-air-quality/air-model.mjs",
    "app/labs/daily-air-quality/daily-air-quality.jsx",
    "app/labs/daily-air-quality/daily-air-quality.module.css",
    "app/labs/daily-air-quality/page.tsx",
    "app/labs/daily-air-quality/snapshot-loader.mjs",
    "app/labs/daily-air-quality/snapshot-manifest.json",
    "app/layer-workspaces.ts", "app/page.tsx", "app/science/page.tsx",
    "app/science/science.module.css", "app/sitemap.ts",
    "docs/daily-air-quality-lab.md",
    "public/science-data/daily-air-quality/kansas-b571e1266c363d9d.json",
    "scripts/prepare-daily-air-quality.py", "tests/county-drought-ui.test.mjs",
    "tests/daily-air-quality-ui.test.mjs", "tests/daily-air-quality.test.mjs",
    "tests/sitemap-robots.test.mjs", "tests/test_daily_air_quality_display.py",
    "tests/topic-organization.test.mjs",
}


def test_daily_air_quality_doc_index_successor_preserves_runtime_data_and_all_holds():
    _assert_transport_successor(
        "site-v268-daily-air-quality-doc-index-overlay-20261126.json",
        "site-v268-daily-air-quality-overlay-20261126.json",
        "35223d1d9e08fa84a4beafb794da4deca2f39a7a2eb450d219d9eed561a6ced1",
        {"docs/README.md"},
        "a483745288a2fd715d21bb4de28995414a7a9080",
    )


def test_sunlight_successor_preserves_immutable_history_scientific_states_and_all_holds():
    _assert_transport_successor(
        'site-v268-sunlight-science-overlay-20261126.json',
        'site-v268-daily-air-quality-doc-index-overlay-20261126.json',
        'ce6d518444a7aa73cb19abf0cababb5342f2d5b9d655dc3e396f721c7d429b90',
        {
            'app/labs/sunlight-and-sky/page.tsx',
            'app/labs/sunlight-and-sky/snapshot-loader.mjs',
            'app/labs/sunlight-and-sky/snapshot-manifest.json',
            'app/labs/sunlight-and-sky/sunlight-and-sky.jsx',
            'app/labs/sunlight-and-sky/sunlight-and-sky.module.css',
            'app/labs/sunlight-and-sky/sunlight-model.mjs',
            'app/layer-workspaces.ts',
            'app/page.tsx',
            'app/science/page.tsx',
            'app/science/science.module.css',
            'app/sitemap.ts',
            'docs/README.md',
            'docs/sunlight-and-sky-lab.md',
            'public/science-data/sunlight/dodge-city-34cb2b0a4c18b671.json',
            'public/science-data/sunlight/topeka-e813440e4ae96182.json',
            'public/science-data/sunlight/wichita-46c54872d6dd5c10.json',
            'scripts/prepare-sunlight.py',
            'tests/county-drought-ui.test.mjs',
            'tests/sitemap-robots.test.mjs',
            'tests/sunlight-and-sky-ui.test.mjs',
            'tests/sunlight.test.mjs',
            'tests/test_sunlight_display.py',
            'tests/topic-organization.test.mjs',
        },
        '7a4d5233d96c71378285329eb5c8da905f95cf5e',
    )
    manifest = json.loads((TOOL.DESTINATION / "app/labs/sunlight-and-sky/snapshot-manifest.json").read_text())
    assert manifest["review"] == manifest["admission"] == "PENDING"
    assert manifest["release"] == "UNRELEASED"


def test_science_snapshot_integrity_successor_preserves_sources_and_all_holds():
    _assert_transport_successor(
        "site-v268-science-snapshot-integrity-overlay-20261126.json",
        "site-v268-sunlight-science-overlay-20261126.json",
        "f9f83163c2faa8fab80e1ce8941283c19466d66c850e861060ff20d22919e2e3",
        {
            "app/labs/county-drought/county-drought.jsx",
            "app/labs/county-drought/drought-model.mjs",
            "app/labs/heat-and-rain/climate-model.mjs",
            "app/labs/heat-and-rain/heat-and-rain.jsx",
            "app/labs/heat-and-rain/page.tsx",
            "app/labs/heat-and-rain/snapshot-loader.mjs",
            "app/labs/soil-profile/soil-model.mjs",
            "app/labs/soil-profile/soil-profile.jsx",
            "app/science/page.tsx",
            "app/science/snapshot-loader.mjs",
            "docs/drought-and-soil-labs.md",
            "docs/heat-and-rain-lab.md",
            "tests/drought-and-soil.test.mjs",
            "tests/heat-and-rain-ui.test.mjs",
            "tests/heat-and-rain.test.mjs",
            "tests/science-snapshot-requests.test.mjs",
        },
        "fd2ce47b4bb615e7d434236cd4a815904e9fb1d9",
    )


def test_science_comparison_successor_keeps_source_snapshots_and_holds():
    _assert_transport_successor(
        "site-v268-science-comparison-overlay-20261127.json",
        "site-v268-science-snapshot-integrity-overlay-20261126.json",
        "2b21053098f8d5479c9cd0dd0d7054b1a837c354294393cac4b24c51e68a1756",
        {
            "app/science/compare/comparison-client.tsx",
            "app/science/compare/comparison-model.mjs",
            "app/science/compare/comparison-report.mjs",
            "app/science/compare/comparison-selection.mjs",
            "app/science/compare/comparison-snapshots.ts",
            "app/science/compare/comparison-view.tsx",
            "app/science/compare/comparison.module.css",
            "app/science/compare/page.tsx",
            "app/science/page.tsx",
            "app/science/science.module.css",
            "app/sitemap.ts",
            "tests/science-comparison-model.test.mjs",
            "tests/science-comparison-report.test.mjs",
            "tests/science-comparison-ui.test.mjs",
            "tests/science-comparison-view.test.mjs",
            "tests/sitemap-robots.test.mjs",
        },
        "f724de1c2d0508b1cc889f7095f39681e4a4d27b",
    )


def test_connected_science_successor_preserves_free_exports_sources_and_all_holds():
    _assert_transport_successor(
        'site-v268-connected-science-inquiry-overlay-20261127.json',
        'site-v268-science-comparison-overlay-20261127.json',
        '1b84c3afd088387d14f5890ff742930bb88ca98c2225f03e10ef110cb3c09495',
        {
            'app/about/page.tsx',
            'app/labs/county-drought/county-drought.jsx',
            'app/labs/daily-air-quality/daily-air-quality.jsx',
            'app/labs/heat-and-rain/heat-and-rain.jsx',
            'app/labs/soil-profile/soil-profile.jsx',
            'app/labs/sunlight-and-sky/sunlight-and-sky.jsx',
            'app/observatory/sources/page.tsx',
            'app/science/compare/comparison-client.tsx',
            'app/science/compare/page.tsx',
            'app/science/page.tsx',
            'app/science/science-handoff.mjs',
            'app/science/science-launcher.jsx',
            'app/science/science-nav.jsx',
            'app/science/science-nav.module.css',
            'app/science/science.module.css',
            'app/science/services/inquiry-builder.jsx',
            'app/science/services/page.tsx',
            'app/science/services/services.module.css',
            'app/sitemap.ts',
            'docs/README.md',
            'docs/science-custom-work.md',
            'tests/client-store-boundary.test.mjs',
            'tests/county-drought-ui.test.mjs',
            'tests/daily-air-quality-ui.test.mjs',
            'tests/heat-and-rain-ui.test.mjs',
            'tests/science-comparison-ui.test.mjs',
            'tests/science-connected-ui.test.mjs',
            'tests/science-handoff.test.mjs',
            'tests/soil-profile-ui.test.mjs',
            'tests/sunlight-and-sky-ui.test.mjs',
        },
        '913db2eac8fbffc94dac31660e8e6b51bcf3f8f6',
    )


def test_unified_science_labs_successor_preserves_capture_and_release_boundaries():
    _assert_transport_successor(
        "site-v268-unified-science-labs-overlay-20261127.json",
        "site-v268-connected-science-inquiry-overlay-20261127.json",
        "d274851d4759dde0770279489e1aa7fdd2e0045bc978d630e9c5e8c0b426f584",
        {
            "app/globals.css",
            "app/labs/county-drought/county-drought.jsx",
            "app/labs/county-drought/drought-model.mjs",
            "app/page.tsx",
            "app/science/compare/comparison-client.tsx",
            "app/science/compare/comparison-model.mjs",
            "app/science/compare/comparison-places.mjs",
            "app/science/compare/comparison-report.mjs",
            "app/science/compare/comparison-selection.mjs",
            "app/science/compare/comparison-snapshots.ts",
            "app/science/compare/comparison-view.tsx",
            "app/science/compare/comparison.module.css",
            "app/science/compare/page.tsx",
            "app/science/page.tsx",
            "app/science/science-directory.mjs",
            "app/science/science-handoff.mjs",
            "app/science/science-launcher.jsx",
            "app/science/science-nav.jsx",
            "app/science/science.module.css",
            "tests/county-drought-ui.test.mjs",
            "tests/science-comparison-model.test.mjs",
            "tests/science-comparison-report.test.mjs",
            "tests/science-comparison-ui.test.mjs",
            "tests/science-comparison-view.test.mjs",
            "tests/science-connected-ui.test.mjs",
            "tests/science-handoff.test.mjs",
        },
        "06a43eed78c5db79aa4dacd1c91977ab449c8dac",
    )


def test_science_reports_and_archive_readiness_preserve_source_holds():
    _assert_transport_successor(
        "site-v268-science-reports-archive-readiness-overlay-20261127.json",
        "site-v268-unified-science-labs-overlay-20261127.json",
        "b84292087364064fe797ec0997b165935085bb02abbd80fb93c24ea9b77bf8c6",
        {
            "app/labs/heat-and-rain/climate-model.mjs",
            "app/labs/heat-and-rain/heat-and-rain.jsx",
            "app/labs/heat-and-rain/heat-and-rain.module.css",
            "app/science/compare/comparison-view.tsx",
            "app/science/compare/comparison.module.css",
            "app/science/page.tsx",
            "app/science/science-data-coverage.jsx",
            "app/science/science-directory.mjs",
            "app/science/science.module.css",
            "docs/daily-archive.md",
            "scripts/archive-access.mjs",
            "scripts/capture-daily-archive.mjs",
            "tests/archive-access.test.mjs",
            "tests/heat-and-rain-ui.test.mjs",
            "tests/heat-and-rain.test.mjs",
            "tests/science-comparison-view.test.mjs",
        },
        "a727f167ae19da1fdafcbe6d3c77dedf80a55866",
    )


def test_merged_mesonet_link_test_preserves_source_holds_and_existing_overlay():
    _assert_transport_successor(
        "site-v268-merged-mesonet-link-test-overlay-20261128.json",
        "site-v268-science-reports-archive-readiness-overlay-20261127.json",
        "3f31755073edb6e7d0af5a112f5c873eda6530bba408eab3dea5005aaea02e9c",
        {"tests/heat-and-rain-ui.test.mjs"},
        "fb92e2d227a1d748b2b456519402d0dcaad9408b",
        already_merged=True,
    )


def test_daily_archive_read_contract_successor_preserves_source_holds_and_shared_storage_boundary():
    _assert_transport_successor(
        'site-v268-daily-archive-read-contract-overlay-20261129.json',
        'site-v268-merged-mesonet-link-test-overlay-20261128.json',
        '021923ead4556707501069703d65f090b2e9cd8026819bda77b6df49f3dae96e',
        {'app/daily-archive-store.ts', 'app/daily-archive/workspace.tsx', 'tests/daily-archive.test.mjs', 'app/daily-archive.ts', 'tests/daily-archive-recovery.test.mjs'},
        '1ba4e0df008c18422f3b5c3364d0fb23e5f49ce4',
    )


def test_merged_npm_security_successor_records_merged_bytes_and_retires_the_dependency_overlay():
    _assert_transport_successor(
        "site-v268-merged-npm-security-tests-overlay-20261203.json",
        "site-v268-climate-events-daily-archive-overlay-20261130.json",
        "3ebd3a092d3eedf3623b6c57920cbed7707c0fdbc5361a1e6f01ee5e8ae892c9",
        {"package.json", "package-lock.json", "tests/minimatch-security.test.mjs"},
        "82789f88f360a2e7236feab7b7c599673680a9d0",
        already_merged=True,
    )
    directory = ROOT / "data/receipts/generated"
    recorded = json.loads((directory / "site-v268-merged-npm-security-tests-overlay-20261203.json").read_text())["comparison"]
    retired = json.loads((directory / "site-v268-npm-security-tests-overlay-20261202.json").read_text())
    # The full receipt holds exactly the bytes the retired companion bound to its predecessor.
    assert retired["predecessor_sha256"] == "sha256:3ebd3a092d3eedf3623b6c57920cbed7707c0fdbc5361a1e6f01ee5e8ae892c9"
    assert retired["digests"] == {name: "sha256:" + recorded[name]["mirror_sha256"] for name in retired["digests"]}
    assert "site-v268-climate-events-daily-archive-overlay-20261130.json" not in TOOL.DEPENDENCY_OVERLAY_RECEIPTS


def test_qwen_site_surfaces_successor_changes_only_the_knowledge_pack_paths_and_keeps_all_holds():
    _assert_transport_successor(
        "site-v268-qwen-site-surfaces-knowledge-overlay-20261203.json",
        "site-v268-merged-npm-security-tests-overlay-20261203.json",
        "17d262c550fefd4a1e92a2ebea64f42ce15b85d7edcd4340498b24558d851421",
        {
            "README.md",
            "scripts/build-qwen-knowledge-pack.mjs",
            "scripts/qwen-knowledge-curated.mjs",
            "scripts/qwen-knowledge-pack.mjs",
            "scripts/qwen-knowledge.mjs",
            "tests/qwen-knowledge.test.mjs",
        },
        "82789f88f360a2e7236feab7b7c599673680a9d0",
    )
    # The companion's bridge, contract and context validator are untouched: only knowledge metadata moved.
    current = json.loads((ROOT / "data/receipts/generated/site-v268-qwen-site-surfaces-knowledge-overlay-20261203.json").read_text())
    previous = json.loads((ROOT / "data/receipts/generated/site-v268-merged-npm-security-tests-overlay-20261203.json").read_text())
    for name in ("scripts/local-qwen-bridge.mjs", "scripts/qwen-local-contract.mjs", "app/api/qwen/route.ts",
                 "app/api-connections-runtime/connections.mjs", "app/science/science-handoff.mjs"):
        assert current["comparison"][name] == previous["comparison"][name], name


def test_javascript_fixture_successor_keeps_source_identity_and_separates_merged_dependencies():
    merged = {"package.json", "package-lock.json", "tests/minimatch-security.test.mjs"}
    _assert_transport_successor(
        "site-v268-js-fixtures-overlay-20261216.json",
        "site-v268-qwen-site-surfaces-knowledge-overlay-20261203.json",
        "4fe7412eff652c131d8d4be3166b24b13e45b9b0506d4937795946dfc08fccb6",
        merged | {
            "docs/layer-lifecycle-performance.md",
            "scripts/measure-layer-lifecycle.mjs",
            "tests/acquisition-integrity.test.mjs",
            "tests/api-connections.test.mjs",
            "tests/browser-request-lifecycle.test.mjs",
            "tests/custom-report-privacy.test.mjs",
            "tests/data-intake.test.mjs",
            "tests/earth-engine-comparison.test.mjs",
            "tests/earth-engine-display-years.test.mjs",
            "tests/earth-engine-history-contract.test.mjs",
            "tests/evidence-drawer-data.test.mjs",
            "tests/explorer-layer-history.test.mjs",
            "tests/explorer-menu-dismissal.test.mjs",
            "tests/explorer-share-terrain.test.mjs",
            "tests/frame-check.test.mjs",
            "tests/godaddy-layout-port.test.mjs",
            "tests/header-focus.test.mjs",
            "tests/helpers/trusted-fixture.mjs",
            "tests/historical-topo-privacy.test.mjs",
            "tests/historical-topo.test.mjs",
            "tests/hms-smoke-playback.test.mjs",
            "tests/hms-smoke-transition.test.mjs",
            "tests/intake-worker.test.mjs",
            "tests/layer-explorer.test.mjs",
            "tests/layer-lifecycle.test.mjs",
            "tests/lightning-transport.test.mjs",
            "tests/local-atlas.test.mjs",
            "tests/local-worker-runtime.test.mjs",
            "tests/map-controls-tidy.test.mjs",
            "tests/map-hover-sampler.test.mjs",
            "tests/map-starters.test.mjs",
            "tests/measure-layer-lifecycle.test.mjs",
            "tests/modal-background.test.mjs",
            "tests/noaa-hydrology-transport.test.mjs",
            "tests/observatory-load-recovery.test.mjs",
            "tests/observatory-science-probe.test.mjs",
            "tests/public-map-catalog.test.mjs",
            "tests/public-map-preview.test.mjs",
            "tests/qwen-local-eval.test.mjs",
            "tests/report-story-persistence.test.mjs",
            "tests/repository-modal-focus.test.mjs",
            "tests/river-archive-request.test.mjs",
            "tests/river-layer-recovery.test.mjs",
            "tests/river-network-budget.test.mjs",
            "tests/river-pulse-visuals.test.mjs",
            "tests/river-startup-restoration.test.mjs",
            "tests/saved-investigation-restore.test.mjs",
            "tests/scene-landscape-integration.test.mjs",
            "tests/scene-studio.test.mjs",
            "tests/scene-surface-integration.test.mjs",
            "tests/security-boundaries.test.mjs",
            "tests/soil-moisture.test.mjs",
            "tests/streamflow.test.mjs",
            "tests/trusted-fixture.test.mjs",
            "tests/underground-entry-focus.test.mjs",
            "tests/water-release-console-reads.test.mjs",
            "tests/workspace-help-navigation.test.mjs",
            "tests/workspace-map-navigation.test.mjs",
        },
        "a53f875b27931ab54023c957d958b96727b1f3f2",
        merged_paths=merged,
    )


def test_daily_archive_runner_receipts_successor_preserves_parent_and_all_source_holds():
    _assert_transport_successor(
        "site-v268-daily-archive-runner-receipts-overlay-20261129.json",
        "site-v268-daily-archive-read-contract-overlay-20261129.json",
        "28cebf6870654255e2f3cd3f6281eaa45e31c654df9afc6488c20bb070979c56",
        {
            "docs/daily-archive.md",
            "scripts/capture-daily-archive.mjs",
            "tests/archive-access.test.mjs",
            "tests/daily-archive-runner.test.mjs",
            "tests/daily-archive.test.mjs",
        },
        "e5e9d7c431b7617147737b88afa750cc435c3b25",
    )


def test_archive_runner_reconciles_fixture_history_and_merged_npm_digests():
    _assert_transport_successor(
        "site-v268-archive-runner-reconciliation-20261223.json",
        "site-v268-js-fixtures-overlay-20261216.json",
        "50bcf864cf3d936bc3a0b9564022fb57818dd60fb71b4726349cf8f845f6786d",
        {
            "scripts/capture-daily-archive.mjs",
            "tests/archive-access.test.mjs",
            "tests/daily-archive.test.mjs",
            "tests/daily-archive-runner.test.mjs",
            "docs/daily-archive.md",
            "package.json",
            "package-lock.json",
        },
        "3dbe2805cc78979e84d7efc3bd64a5b82b269291",
        merged_paths={"package.json", "package-lock.json"},
    )
