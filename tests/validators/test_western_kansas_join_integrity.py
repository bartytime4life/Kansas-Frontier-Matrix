"""Synthetic drought/streamflow candidate integrity, without release acceptance."""
from __future__ import annotations

import copy
import hashlib
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from tools.validators.evidence import validate_western_kansas_observation_assessment as validator


def case(name):
    matrix = json.loads(validator.CASES_PATH.read_text(encoding="utf-8"))
    selected = next(item for item in matrix["cases"] if item["case_id"] == name)
    return validator.candidate_from_case(matrix["base_candidate"], selected)


@pytest.fixture
def drought_flow():
    candidate = case("derived_cross_source_stress")
    candidate["sources"] = candidate["sources"][:2]
    candidate["claim"]["tuple_evidence_refs"] = [
        source["evidence_ref"] for source in candidate["sources"]
    ]
    return candidate


def test_two_source_context_preserves_each_support_and_clock(drought_flow):
    original = copy.deepcopy(drought_flow)
    left, right = drought_flow["sources"]
    assert (left["source_family"], right["source_family"]) == ("USDM", "USGS_STREAMFLOW")
    assert (left["support_kind"], right["support_kind"]) == ("POLYGON", "STATION")
    assert left["support_id"] != right["support_id"]
    assert left["unit"] is None and right["unit"] == "unit"
    assert left["payload_digest"] != right["payload_digest"]
    for field in ("observation_start", "observation_end"):
        assert left[field] == right[field]
    assert set(drought_flow["claim"]["tuple_evidence_refs"]) == {
        left["evidence_ref"], right["evidence_ref"]
    }
    for _ in range(2):
        assert validator.assess(drought_flow) == validator.Assessment("DERIVED", ())
        assert drought_flow == original
    assert all(value is False for value in drought_flow["governance"].values())


@pytest.mark.parametrize("resampled", [False, True])
@pytest.mark.parametrize("kind", ["observed", "derived", "conflict"])
def test_lost_support_is_an_error_even_without_resampling(drought_flow, resampled, kind):
    candidate = case("observed_streamflow") if kind == "observed" else drought_flow
    candidate["claim"].update(source_support_preserved=False, resampled=resampled,
                              source_conflict=kind == "conflict")
    if resampled:
        candidate["claim"]["transformation_ref"] = "transform:synthetic:resampling"
    candidate["outcome"] = "ERROR"
    assert validator.assess(candidate) == validator.Assessment(
        "ERROR", ("SOURCE_SUPPORT_ERASURE_DENIED",)
    )


@pytest.mark.parametrize("conflict", [False, True])
@pytest.mark.parametrize("copies", ["single", "repeated", "different_evidence"])
def test_one_source_version_cannot_be_a_cross_source_derivation(drought_flow, copies, conflict):
    source = drought_flow["sources"][0]
    drought_flow["sources"] = [source]
    if copies != "single":
        duplicate = copy.deepcopy(source)
        if copies == "different_evidence":
            duplicate.update(evidence_ref="evidence:synthetic:second-citation",
                             payload_digest="sha256:" + "a" * 64,
                             method="synthetic re-description of the same source version")
        drought_flow["sources"].append(duplicate)
    drought_flow["claim"]["tuple_evidence_refs"] = sorted({
        item["evidence_ref"] for item in drought_flow["sources"]
    })
    drought_flow["claim"]["source_conflict"] = conflict
    drought_flow["outcome"] = "ERROR"
    assert validator.assess(drought_flow) == validator.Assessment(
        "ERROR", ("CROSS_SOURCE_INPUTS_REQUIRED",)
    )


def test_direct_single_source_remains_observed():
    assert validator.assess(case("observed_streamflow")) == validator.Assessment("OBSERVED", ())


@pytest.mark.parametrize("state,reason", [
    ("missing", "MISSING_OBSERVATION"),
    ("superseded", "SOURCE_SUPERSEDED"),
    ("stale", "OBSERVATION_STALE"),
])
def test_invalid_join_keeps_errors_ahead_of_other_dispositions(drought_flow, state, reason):
    source = drought_flow["sources"][0]
    drought_flow["sources"] = [source]
    drought_flow["claim"]["tuple_evidence_refs"] = [source["evidence_ref"]]
    if state == "missing":
        source["observation_status"] = "MISSING"
    elif state == "superseded":
        source.update(revision_status="SUPERSEDED", supersedes_ref="source:synthetic:predecessor")
    else:
        drought_flow["max_age_days"] = 0
    drought_flow["outcome"] = "ERROR"
    assert validator.assess(drought_flow) == validator.Assessment(
        "ERROR", tuple(sorted(("CROSS_SOURCE_INPUTS_REQUIRED", reason)))
    )


def test_declaring_derived_does_not_override_input_error(drought_flow):
    drought_flow["sources"] = drought_flow["sources"][:1]
    drought_flow["claim"]["tuple_evidence_refs"] = [drought_flow["sources"][0]["evidence_ref"]]
    assert validator.assess(drought_flow) == validator.Assessment(
        "ERROR", ("CROSS_SOURCE_INPUTS_REQUIRED", "DECLARED_OUTCOME_MISMATCH")
    )


def test_cli_rejects_both_gaps_without_mutating_input_files(drought_flow, tmp_path):
    lost = copy.deepcopy(drought_flow)
    lost["claim"]["source_support_preserved"] = False
    single = copy.deepcopy(drought_flow)
    single["sources"] = single["sources"][:1]
    single["claim"]["tuple_evidence_refs"] = [single["sources"][0]["evidence_ref"]]
    paths = []
    for name, candidate in (("lost.json", lost), ("single.json", single)):
        candidate["outcome"] = "ERROR"
        path = tmp_path / name
        path.write_text(json.dumps(candidate), encoding="utf-8")
        paths.append(path)
    before = [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]
    root = validator.REPO_ROOT
    env = {**os.environ, "KFM_NO_NETWORK": "1", "PYTHONDONTWRITEBYTECODE": "1",
           "PYTHONPATH": os.pathsep.join([str(root / "tools/ci/kfm_no_network"), str(root)])}
    result = subprocess.run(
        [sys.executable, str(Path(validator.__file__)), *map(str, paths)],
        cwd=root, env=env, capture_output=True, text=True, timeout=30,
    )
    assert result.returncode == 1 and result.stderr == ""
    reports = [json.loads(line) for line in result.stdout.splitlines()]
    assert [(r["file"], r["outcome"], r["reason_codes"]) for r in reports] == [
        ("lost.json", "ERROR", ["SOURCE_SUPPORT_ERASURE_DENIED"]),
        ("single.json", "ERROR", ["CROSS_SOURCE_INPUTS_REQUIRED"]),
    ]
    assert before == [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]


@pytest.fixture
def resampled_flow():
    candidate = case("observed_streamflow")
    candidate["claim"].update(
        resampled=True, support_kind="GRID_CELL", support_id="synthetic:target-grid",
        transformation_ref="transform:synthetic:resampling",
    )
    candidate["outcome"] = "DERIVED"
    return candidate


@pytest.mark.parametrize("kind", ["resampled", "cross_source"])
@pytest.mark.parametrize("reference", [None, "", " \t\n", "\u00a0"])
def test_derivation_requires_a_nonblank_reference(resampled_flow, kind, reference):
    candidate = case("derived_cross_source_stress") if kind == "cross_source" else resampled_flow
    candidate["claim"]["transformation_ref"] = reference
    candidate["outcome"] = "ERROR"
    assert validator.assess(candidate) == validator.Assessment(
        "ERROR", ("DERIVATION_REFERENCE_REQUIRED",)
    )


@pytest.mark.parametrize("changed_support", [False, True])
def test_resampling_is_derived_and_preserves_its_source(resampled_flow, changed_support):
    source = resampled_flow["sources"][0]
    if not changed_support:
        resampled_flow["claim"].update(
            support_kind=source["support_kind"], support_id=source["support_id"],
        )
    original = copy.deepcopy(resampled_flow)
    assert source == case("observed_streamflow")["sources"][0]
    for _ in range(2):
        assert validator.assess(resampled_flow) == validator.Assessment("DERIVED", ())
        assert resampled_flow == original
    assert all(value is False for value in resampled_flow["governance"].values())


def test_resampled_source_cannot_be_declared_observed(resampled_flow):
    resampled_flow["outcome"] = "OBSERVED"
    assert validator.assess(resampled_flow) == validator.Assessment(
        "ERROR", ("DECLARED_OUTCOME_MISMATCH",)
    )


@pytest.mark.parametrize("state,outcome,reason", [
    ("missing", "ABSTAIN", "MISSING_OBSERVATION"),
    ("superseded", "ABSTAIN", "SOURCE_SUPERSEDED"),
    ("stale", "STALE", "OBSERVATION_STALE"),
    ("conflict", "CONFLICT", "SOURCE_CONFLICT"),
])
def test_resampling_cannot_override_source_dispositions(resampled_flow, state, outcome, reason):
    source = resampled_flow["sources"][0]
    if state == "missing":
        source["observation_status"] = "MISSING"
    elif state == "superseded":
        source.update(revision_status="SUPERSEDED", supersedes_ref="source:synthetic:predecessor")
    elif state == "stale":
        resampled_flow["max_age_days"] = 0
    else:
        resampled_flow["claim"]["source_conflict"] = True
    resampled_flow["outcome"] = outcome
    assert validator.assess(resampled_flow) == validator.Assessment(outcome, (reason,))


def test_cli_distinguishes_resampling_from_observation_without_rewriting_inputs(resampled_flow, tmp_path):
    missing = copy.deepcopy(resampled_flow)
    missing["claim"]["transformation_ref"] = " \t"
    missing["outcome"] = "ERROR"
    mislabeled = copy.deepcopy(resampled_flow)
    mislabeled["outcome"] = "OBSERVED"
    paths = []
    for name, candidate in (("a-derived.json", resampled_flow),
                            ("b-missing-reference.json", missing),
                            ("c-observed.json", mislabeled)):
        path = tmp_path / name
        path.write_text(json.dumps(candidate), encoding="utf-8")
        paths.append(path)
    before = [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]
    root = validator.REPO_ROOT
    env = {**os.environ, "KFM_NO_NETWORK": "1", "PYTHONDONTWRITEBYTECODE": "1",
           "PYTHONPATH": os.pathsep.join([str(root / "tools/ci/kfm_no_network"), str(root)])}
    command = [sys.executable, str(Path(validator.__file__))]
    valid = subprocess.run(command + [str(paths[0])], cwd=root, env=env,
                           capture_output=True, text=True, timeout=30)
    assert valid.returncode == 0 and valid.stderr == ""
    assert json.loads(valid.stdout)["outcome"] == "DERIVED"
    result = subprocess.run(command + list(map(str, paths)), cwd=root, env=env,
                            capture_output=True, text=True, timeout=30)
    assert result.returncode == 1 and result.stderr == ""
    reports = [json.loads(line) for line in result.stdout.splitlines()]
    assert [(r["file"], r["outcome"], r["reason_codes"]) for r in reports] == [
        ("a-derived.json", "DERIVED", []),
        ("b-missing-reference.json", "ERROR", ["DERIVATION_REFERENCE_REQUIRED"]),
        ("c-observed.json", "ERROR", ["DECLARED_OUTCOME_MISMATCH"]),
    ]
    assert before == [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]


@pytest.mark.parametrize("revision,field", [
    ("CORRECTED", "correction_ref"),
    ("CORRECTED", "supersedes_ref"),
    ("SUPERSEDED", "supersedes_ref"),
])
@pytest.mark.parametrize("reference", [None, "", " \t\n", "\u00a0"])
def test_required_lineage_references_are_nonblank(revision, field, reference):
    candidate = case("corrected_observation" if revision == "CORRECTED" else "superseded_observation")
    candidate["sources"][0][field] = reference
    candidate["outcome"] = "ERROR"
    reasons = ("CORRECTION_LINK_REQUIRED",) if revision == "CORRECTED" else (
        "SOURCE_SUPERSEDED", "SUPERSESSION_LINK_REQUIRED",
    )
    assert validator.assess(candidate) == validator.Assessment("ERROR", reasons)


@pytest.mark.parametrize("kind", ["observed", "derived"])
@pytest.mark.parametrize("reference", [" \t\n", "\u00a0", "\u2003"])
def test_matching_blank_evidence_does_not_complete_a_claim(drought_flow, kind, reference):
    candidate = case("observed_streamflow") if kind == "observed" else drought_flow
    candidate["sources"][0]["evidence_ref"] = reference
    candidate["claim"]["tuple_evidence_refs"] = [source["evidence_ref"] for source in candidate["sources"]]
    candidate["outcome"] = "ERROR"
    assert validator.assess(candidate) == validator.Assessment("ERROR", ("TUPLE_EVIDENCE_INCOMPLETE",))


@pytest.mark.parametrize("reference", [" \t\n", "\u00a0"])
def test_complete_coverage_does_not_allow_extra_blank_evidence(reference):
    candidate = case("observed_streamflow")
    candidate["claim"]["tuple_evidence_refs"].append(reference)
    candidate["outcome"] = "ERROR"
    assert validator.assess(candidate) == validator.Assessment("ERROR", ("TUPLE_EVIDENCE_INCOMPLETE",))


def test_reference_presence_does_not_normalize_opaque_identifiers():
    candidate = case("observed_streamflow")
    reference = candidate["sources"][0]["evidence_ref"]
    candidate["claim"]["tuple_evidence_refs"] = [f" {reference} "]
    candidate["outcome"] = "ERROR"
    assert validator.assess(candidate) == validator.Assessment("ERROR", ("TUPLE_EVIDENCE_INCOMPLETE",))
    candidate["sources"][0]["evidence_ref"] = f" {reference} "
    candidate["outcome"] = "OBSERVED"
    original = copy.deepcopy(candidate)
    assert validator.assess(candidate) == validator.Assessment("OBSERVED", ())
    assert candidate == original


@pytest.mark.parametrize("name,outcome,reasons", [
    ("corrected_observation", "OBSERVED", ()),
    ("superseded_observation", "ABSTAIN", ("SOURCE_SUPERSEDED",)),
    ("observed_streamflow", "OBSERVED", ()),
])
def test_valid_lineage_and_optional_null_references_preserve_disposition(name, outcome, reasons):
    candidate = case(name)
    original = copy.deepcopy(candidate)
    for _ in range(2):
        assert validator.assess(candidate) == validator.Assessment(outcome, reasons)
        assert candidate == original
    assert all(value is False for value in candidate["governance"].values())


@pytest.mark.parametrize("state,other_reason", [
    ("missing", "MISSING_OBSERVATION"),
    ("stale", "OBSERVATION_STALE"),
    ("conflict", None),
    ("resampled", None),
])
def test_invalid_lineage_cannot_be_masked_by_another_disposition(state, other_reason):
    candidate = case("corrected_observation")
    candidate["sources"][0]["correction_ref"] = " \t"
    if state == "missing":
        candidate["sources"][0]["observation_status"] = "MISSING"
    elif state == "stale":
        candidate["max_age_days"] = 0
    elif state == "conflict":
        candidate["claim"]["source_conflict"] = True
    else:
        candidate["claim"].update(resampled=True, transformation_ref="transform:synthetic:resampling")
    candidate["outcome"] = "ERROR"
    reasons = ["CORRECTION_LINK_REQUIRED"] + ([other_reason] if other_reason else [])
    assert validator.assess(candidate) == validator.Assessment("ERROR", tuple(sorted(reasons)))


def test_cli_rejects_blank_lineage_and_evidence_without_rewriting_inputs(tmp_path):
    corrected = case("corrected_observation")
    superseded = case("superseded_observation")
    bad_correction = copy.deepcopy(corrected)
    bad_correction["sources"][0]["correction_ref"] = " \t"
    bad_supersession = copy.deepcopy(superseded)
    bad_supersession["sources"][0]["supersedes_ref"] = ""
    bad_evidence = case("observed_streamflow")
    bad_evidence["sources"][0]["evidence_ref"] = "\u00a0"
    bad_evidence["claim"]["tuple_evidence_refs"] = ["\u00a0"]
    for candidate in (bad_correction, bad_supersession, bad_evidence):
        candidate["outcome"] = "ERROR"
    candidates = [corrected, superseded, bad_correction, bad_supersession, bad_evidence]
    paths = [tmp_path / name for name in ("a-corrected.json", "b-superseded.json",
             "c-correction.json", "d-supersession.json", "e-evidence.json")]
    for path, candidate in zip(paths, candidates):
        path.write_text(json.dumps(candidate), encoding="utf-8")
    before = [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]
    root = validator.REPO_ROOT
    env = {**os.environ, "KFM_NO_NETWORK": "1", "PYTHONDONTWRITEBYTECODE": "1",
           "PYTHONPATH": os.pathsep.join([str(root / "tools/ci/kfm_no_network"), str(root)])}
    command = [sys.executable, str(Path(validator.__file__))]
    valid = subprocess.run(command + list(map(str, paths[:2])), cwd=root, env=env,
                           capture_output=True, text=True, timeout=30)
    assert valid.returncode == 0 and valid.stderr == ""
    assert [json.loads(line)["outcome"] for line in valid.stdout.splitlines()] == ["OBSERVED", "ABSTAIN"]
    result = subprocess.run(command + list(map(str, paths)), cwd=root, env=env,
                            capture_output=True, text=True, timeout=30)
    assert result.returncode == 1 and result.stderr == ""
    reports = [json.loads(line) for line in result.stdout.splitlines()]
    assert [(r["file"], r["outcome"], r["reason_codes"]) for r in reports] == [
        ("a-corrected.json", "OBSERVED", []),
        ("b-superseded.json", "ABSTAIN", ["SOURCE_SUPERSEDED"]),
        ("c-correction.json", "ERROR", ["CORRECTION_LINK_REQUIRED"]),
        ("d-supersession.json", "ERROR", ["SOURCE_SUPERSEDED", "SUPERSESSION_LINK_REQUIRED"]),
        ("e-evidence.json", "ERROR", ["TUPLE_EVIDENCE_INCOMPLETE"]),
    ]
    assert before == [hashlib.sha256(path.read_bytes()).hexdigest() for path in paths]
