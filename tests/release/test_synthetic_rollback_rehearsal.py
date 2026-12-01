from __future__ import annotations
import importlib.util, json, shutil, subprocess, sys, tempfile, unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch

PATH = Path(__file__).resolve().parents[2] / "tools/release/rollback_apply.py"
SPEC = importlib.util.spec_from_file_location("rollback_apply", PATH)
assert SPEC and SPEC.loader
m = importlib.util.module_from_spec(SPEC); sys.modules[SPEC.name] = m; SPEC.loader.exec_module(m)


def emit(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, sort_keys=True, indent=2) + "\n", encoding="utf-8")


def snapshot(root: Path) -> dict:
    return {str(p.relative_to(root)): ("symlink", str(p.readlink())) if p.is_symlink()
            else ("directory",) if p.is_dir() else ("file", p.read_bytes())
            for p in root.rglob("*")}


class RehearsalTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory(); self.root = Path(self.tmp.name)
        (self.root / m.MARKER).write_text("synthetic-only\n", encoding="utf-8")
        self.current, self.prior = "release:synthetic:v2", "release:synthetic:v1"
        self.cm = self.install(self.current, b"current\n", self.prior)
        self.pm = self.install(self.prior, b"prior\n", None)
        self.alias = {"status": "ACTIVE", "release_id": self.current}
        emit(self.root / "published/current.json", self.alias)
        self.scenario = self.make("ROLLBACK")

    def tearDown(self) -> None: self.tmp.cleanup()

    @contextmanager
    def fresh_workspace(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "workspace"
            shutil.copytree(self.root, root)
            yield root

    def install(self, rid: str, data: bytes, previous: str | None) -> dict:
        d = self.root / "releases" / rid; d.mkdir(parents=True)
        (d / "artifact.txt").write_bytes(data)
        manifest = {"release_id": rid, "previous_release_id": previous,
                    "artifacts": [{"path": "artifact.txt", "digest": m.digest_bytes(data)}]}
        emit(d / "manifest.json", manifest); return manifest

    def make(self, operation: str) -> dict:
        target = self.prior if operation == "ROLLBACK" else None
        return {"scenario_id": f"rehearsal:{operation.lower()}:001", "synthetic": True,
                "operation": operation, "affected_release_id": self.current,
                "target_release_id": target,
                "correction": {"correction_id": f"correction:{operation.lower()}:001",
                               "reason_code": "SYNTHETIC_DEFECT",
                               "decided_at": "2026-08-16T00:00:00Z"},
                "invalidations": list(m.INVALIDATIONS),
                "expected": {"current_alias_digest": m.digest_bytes(m.canonical(self.alias)),
                             "affected_manifest_digest": m.digest_bytes(m.canonical(self.cm)),
                             "target_manifest_digest": m.digest_bytes(m.canonical(self.pm)) if target else None}}

    def test_plan_is_deterministic_and_no_write(self):
        a = m.rehearse(self.root, self.scenario); b = m.rehearse(self.root, self.scenario)
        self.assertEqual(a, b); self.assertEqual(a["mode"], "PLAN")
        self.assertFalse((self.root / "corrections").exists())

    def test_rollback_switches_alias_preserves_history_and_invalidates(self):
        before = (self.root / "releases" / self.current / "manifest.json").read_bytes()
        report = m.rehearse(self.root, self.scenario, apply=True)
        alias = json.loads((self.root / "published/current.json").read_text())
        self.assertEqual(alias["release_id"], self.prior); self.assertEqual(report["outcome"], "PASS")
        self.assertEqual(before, (self.root / "releases" / self.current / "manifest.json").read_bytes())
        self.assertTrue((self.root / "corrections" / "correction:rollback:001.json").is_file())
        inv = json.loads((self.root / "invalidations" / "rehearsal:rollback:001.json").read_text())
        self.assertEqual(inv["invalidations"], list(m.INVALIDATIONS))

    def test_withdrawal_removes_current_alias_and_retains_release(self):
        report = m.rehearse(self.root, self.make("WITHDRAWAL"), apply=True)
        self.assertEqual(report["after"]["current_alias"]["status"], "WITHDRAWN")
        self.assertTrue((self.root / "releases" / self.current / "artifact.txt").is_file())

    def test_non_synthetic_denied(self):
        self.scenario["synthetic"] = False
        with self.assertRaises(m.RehearsalError) as c: m.rehearse(self.root, self.scenario, apply=True)
        self.assertEqual(c.exception.code, "NON_SYNTHETIC_INPUT_DENIED")

    def test_incomplete_invalidations_denied(self):
        self.scenario["invalidations"] = ["API_CACHE"]
        with self.assertRaises(m.RehearsalError) as c: m.rehearse(self.root, self.scenario, apply=True)
        self.assertEqual(c.exception.code, "INVALIDATION_SET_INCOMPLETE")

    def test_wrong_target_denied(self):
        self.scenario["target_release_id"] = "release:synthetic:missing"
        with self.assertRaises(m.RehearsalError) as c: m.rehearse(self.root, self.scenario, apply=True)
        self.assertEqual(c.exception.code, "REQUIRED_FILE_MISSING")

    def test_digest_mismatch_denied(self):
        (self.root / "releases" / self.current / "artifact.txt").write_text("tampered\n")
        with self.assertRaises(m.RehearsalError) as c: m.rehearse(self.root, self.scenario, apply=True)
        self.assertEqual(c.exception.code, "ARTIFACT_DIGEST_MISMATCH")

    def test_missing_marker_denied(self):
        (self.root / m.MARKER).unlink()
        with self.assertRaises(m.RehearsalError) as c: m.rehearse(self.root, self.scenario, apply=True)
        self.assertEqual(c.exception.code, "SYNTHETIC_MARKER_MISSING")

    def test_apply_ignores_preexisting_temporary_siblings(self):
        sentinel = self.root / "sentinel.txt"
        sentinel.write_text("synthetic sentinel\n", encoding="utf-8")
        outputs = [
            self.root / "published/current.json",
            self.root / "corrections/correction:rollback:001.json",
            self.root / "invalidations/rehearsal:rollback:001.json",
        ]
        for output in outputs:
            output.parent.mkdir(parents=True, exist_ok=True)
            output.with_name(output.name + ".tmp").symlink_to(sentinel)

        self.assertEqual(m.rehearse(self.root, self.scenario, apply=True)["outcome"], "PASS")
        self.assertEqual(sentinel.read_text(encoding="utf-8"), "synthetic sentinel\n")
        for output in outputs:
            self.assertFalse(output.is_symlink())
            self.assertIsInstance(json.loads(output.read_text(encoding="utf-8")), dict)
            self.assertTrue(output.with_name(output.name + ".tmp").is_symlink())
            self.assertEqual(list(output.parent.glob(f".{output.name}.*.tmp")), [])

    def test_failed_replace_preserves_destination_and_removes_own_temporary(self):
        output = self.root / "published/current.json"
        before = output.read_bytes()
        with patch.object(m.os, "replace", side_effect=OSError("synthetic failure")):
            with self.assertRaises(OSError):
                m.write_json(output, {"fixture": "synthetic"})
        self.assertEqual(output.read_bytes(), before)
        self.assertEqual(list(output.parent.glob(".current.json.*.tmp")), [])

        report = m.rehearse(self.root, self.scenario, apply=True)
        self.assertEqual(json.loads(output.read_text()), report["after"]["current_alias"])
        self.assertEqual(list(output.parent.glob(".current.json.*.tmp")), [])

    def test_safe_rejects_live_and_dangling_leaf_and_parent_links(self):
        for directory in (False, True):
            for dangling in (False, True):
                with self.subTest(directory=directory, dangling=dangling):
                    target = self.root / f"target-{directory}-{dangling}"
                    if not dangling:
                        if directory:
                            target.mkdir()
                            (target / "child.json").write_bytes(b"sentinel\n")
                        else:
                            target.write_bytes(b"sentinel\n")
                    link = self.root / f"link-{directory}-{dangling}"
                    link.symlink_to(target.name, target_is_directory=directory)
                    relative = link.name + ("/child.json" if directory else "")
                    with self.assertRaises(m.RehearsalError) as caught:
                        m.safe(self.root, relative)
                    self.assertEqual(caught.exception.code, "UNSAFE_SYMLINK")
                    self.assertTrue(link.is_symlink())
                    if dangling:
                        self.assertFalse(target.exists())
                    else:
                        sentinel = target / "child.json" if directory else target
                        self.assertEqual(sentinel.read_bytes(), b"sentinel\n")

    def test_safe_accepts_regular_files_and_missing_output_paths(self):
        for relative in ("published/current.json",
                         f"releases/{self.current}/artifact.txt",
                         "corrections/new/note.json"):
            with self.subTest(relative=relative):
                self.assertEqual(m.safe(self.root, relative), self.root / relative)
        self.assertFalse((self.root / "corrections").exists())

    def test_symlinked_alias_is_denied_before_writes_and_can_recover(self):
        alias = self.root / "published/current.json"
        original = alias.read_bytes()
        for dangling in (False, True):
            with self.subTest(dangling=dangling):
                target = self.root / f"alias-target-{dangling}.json"
                if not dangling:
                    target.write_bytes(original)
                alias.unlink()
                alias.symlink_to(target)
                with self.assertRaises(m.RehearsalError) as caught:
                    m.rehearse(self.root, self.scenario, apply=True)
                self.assertEqual(caught.exception.code, "UNSAFE_SYMLINK")
                self.assertTrue(alias.is_symlink())
                self.assertFalse((self.root / "corrections").exists())
                self.assertFalse((self.root / "invalidations").exists())
                if dangling:
                    self.assertFalse(target.exists())
                else:
                    self.assertEqual(target.read_bytes(), original)
                alias.unlink()
                alias.write_bytes(original)
        self.assertEqual(m.rehearse(self.root, self.scenario, apply=True)["outcome"], "PASS")

    def assert_symlinked_output_denied_and_recoverable(self, directory):
        for operation in ("ROLLBACK", "WITHDRAWAL"):
            scenario = self.make(operation)
            name = (scenario["correction"]["correction_id"] if directory == "corrections"
                    else scenario["scenario_id"]) + ".json"
            for dangling in (False, True):
                with self.subTest(directory=directory, operation=operation, dangling=dangling), self.fresh_workspace() as root:
                    output = root / directory / name
                    output.parent.mkdir(parents=True, exist_ok=True)
                    target = root / f"target-{directory}-{operation}-{dangling}.json"
                    if not dangling:
                        target.write_bytes(b"sentinel\n")
                    output.symlink_to(target)
                    before = snapshot(root)
                    with self.assertRaises(m.RehearsalError) as caught:
                        m.rehearse(root, scenario, apply=True)
                    self.assertEqual(caught.exception.code, "UNSAFE_SYMLINK")
                    self.assertEqual(snapshot(root), before)
                    # Removing only the deliberately invalid fixture allows a fresh apply.
                    output.unlink()
                    history = snapshot(root / "releases")
                    report = m.rehearse(root, scenario, apply=True)
                    self.assertEqual(report["outcome"], "PASS")
                    self.assertFalse(output.is_symlink())
                    self.assertTrue(output.is_file())
                    if dangling:
                        self.assertFalse(target.exists())
                    else:
                        self.assertEqual(target.read_bytes(), b"sentinel\n")
                    self.assertEqual(snapshot(root / "releases"), history)
                    self.assertEqual(list(root.rglob(".*.tmp")), [])

    def test_symlinked_correction_output_is_denied_and_can_recover(self):
        self.assert_symlinked_output_denied_and_recoverable("corrections")

    def test_symlinked_invalidation_output_is_denied_and_can_recover(self):
        self.assert_symlinked_output_denied_and_recoverable("invalidations")

    def record_path(self, root, scenario, kind):
        identity = scenario["correction"]["correction_id"] if kind == "corrections" else scenario["scenario_id"]
        return root / kind / (identity + ".json")

    def test_existing_records_are_denied_without_any_write(self):
        for operation in ("ROLLBACK", "WITHDRAWAL"):
            for kind in ("corrections", "invalidations"):
                for apply in (False, True):
                    for existing in ("json", "opaque-bytes", "directory"):
                        with self.subTest(operation=operation, kind=kind, apply=apply, existing=existing), self.fresh_workspace() as root:
                            scenario = self.make(operation)
                            path = self.record_path(root, scenario, kind)
                            path.parent.mkdir()
                            if existing == "directory":
                                path.mkdir()
                            elif existing == "opaque-bytes":
                                path.write_bytes(b"prior synthetic record\xff\x00")
                            else:
                                emit(path, {"prior_synthetic_record": True})
                            before = snapshot(root)
                            with self.assertRaises(m.RehearsalError) as caught:
                                m.rehearse(root, scenario, apply=apply)
                            self.assertEqual(caught.exception.code, "REHEARSAL_RECORD_EXISTS")
                            self.assertEqual(snapshot(root), before)

    def test_invalid_record_paths_are_denied_before_alias_change(self):
        for operation in ("ROLLBACK", "WITHDRAWAL"):
            for kind in ("corrections", "invalidations"):
                for apply in (False, True):
                    with self.subTest(operation=operation, kind=kind, apply=apply), self.fresh_workspace() as root:
                        scenario = self.make(operation)
                        if kind == "corrections":
                            scenario["correction"]["correction_id"] = "../escape"
                        else:
                            scenario["scenario_id"] = "../escape"
                        before = snapshot(root)
                        with self.assertRaises(m.RehearsalError) as caught:
                            m.rehearse(root, scenario, apply=apply)
                        self.assertEqual(caught.exception.code, "UNSAFE_PATH")
                        self.assertEqual(snapshot(root), before)

    def test_record_parent_file_is_denied_before_any_write(self):
        for operation in ("ROLLBACK", "WITHDRAWAL"):
            for kind in ("corrections", "invalidations"):
                for apply in (False, True):
                    with self.subTest(operation=operation, kind=kind, apply=apply), self.fresh_workspace() as root:
                        (root / kind).write_bytes(b"prior synthetic file\n")
                        before = snapshot(root)
                        with self.assertRaises(m.RehearsalError) as caught:
                            m.rehearse(root, self.make(operation), apply=apply)
                        self.assertEqual(caught.exception.code, "OUTPUT_PARENT_NOT_DIRECTORY")
                        self.assertEqual(snapshot(root), before)

    def test_exclusive_writer_preserves_existing_names_and_cleans_temporary(self):
        for kind in ("regular", "directory", "symlink", "dangling-symlink"):
            with self.subTest(kind=kind), self.fresh_workspace() as root:
                output, target = root / "record.json", root / "sentinel.json"
                if kind == "directory":
                    output.mkdir()
                elif "symlink" in kind:
                    if kind == "symlink":
                        target.write_bytes(b"synthetic sentinel\n")
                    output.symlink_to(target)
                else:
                    output.write_bytes(b"prior synthetic record\n")
                before = snapshot(root)
                with self.assertRaises(m.RehearsalError) as caught:
                    m.write_json(output, {"new": "synthetic"}, exclusive=True)
                self.assertEqual(caught.exception.code, "REHEARSAL_RECORD_EXISTS")
                self.assertEqual(snapshot(root), before)
                self.assertEqual(list(root.rglob(".*.tmp")), [])

    def test_exclusive_create_and_mutable_replace_keep_complete_json(self):
        output = self.root / "new" / "record.json"
        value = {"synthetic": True, "value": "first"}
        m.write_json(output, value, exclusive=True)
        self.assertEqual(json.loads(output.read_text()), value)
        self.assertEqual(list(output.parent.glob(".*.tmp")), [])
        # Mutable aliases/reports retain the original two-argument writer behavior.
        m.write_json(output, {"synthetic": True, "value": "replacement"})
        self.assertEqual(json.loads(output.read_text())["value"], "replacement")

    def test_record_creation_race_never_replaces_history_or_advances_alias(self):
        real_link = m.os.link
        for operation in ("ROLLBACK", "WITHDRAWAL"):
            for kind in ("corrections", "invalidations"):
                with self.subTest(operation=operation, kind=kind), self.fresh_workspace() as root:
                    scenario = self.make(operation)
                    collision = self.record_path(root, scenario, kind)
                    alias_before = (root / "published/current.json").read_bytes()
                    history = snapshot(root / "releases")

                    def competing_record(source, destination):
                        if destination == collision:
                            destination.write_bytes(b"competing synthetic record\n")
                        return real_link(source, destination)

                    with patch.object(m.os, "link", side_effect=competing_record):
                        with self.assertRaises(m.RehearsalError) as caught:
                            m.rehearse(root, scenario, apply=True)
                    self.assertEqual(caught.exception.code, "REHEARSAL_RECORD_EXISTS")
                    self.assertEqual(collision.read_bytes(), b"competing synthetic record\n")
                    self.assertEqual((root / "published/current.json").read_bytes(), alias_before)
                    self.assertEqual(snapshot(root / "releases"), history)
                    self.assertEqual(list(root.rglob(".*.tmp")), [])
                    if kind == "invalidations":
                        # The first append is retained: this is not a three-file transaction.
                        correction = json.loads(self.record_path(root, scenario, "corrections").read_text())
                        self.assertEqual(correction["correction_id"], scenario["correction"]["correction_id"])

    def test_failed_final_alias_write_retains_appended_evidence(self):
        alias = self.root / "published/current.json"
        before = alias.read_bytes()
        with patch.object(m.os, "replace", side_effect=OSError("synthetic alias-write failure")):
            with self.assertRaises(OSError):
                m.rehearse(self.root, self.scenario, apply=True)
        self.assertEqual(alias.read_bytes(), before)
        for kind in ("corrections", "invalidations"):
            self.assertTrue(self.record_path(self.root, self.scenario, kind).is_file())
        self.assertEqual(list(self.root.rglob(".*.tmp")), [])

    def test_cli_reports_finite_collision_and_changes_no_workspace_bytes(self):
        for operation in ("ROLLBACK", "WITHDRAWAL"):
            for kind in ("corrections", "invalidations"):
                for apply in (False, True):
                    with self.subTest(operation=operation, kind=kind, apply=apply), self.fresh_workspace() as root:
                        scenario = self.make(operation)
                        emit(self.record_path(root, scenario, kind), {"prior_synthetic_record": True})
                        scenario_path = root / "scenario.json"
                        emit(scenario_path, scenario)
                        before = snapshot(root)
                        result = subprocess.run(
                            [sys.executable, str(PATH), "--workspace", str(root), "--scenario", str(scenario_path)]
                            + (["--apply"] if apply else []), capture_output=True, text=True, timeout=10,
                        )
                        self.assertEqual(result.returncode, 2, result.stderr)
                        self.assertEqual(result.stderr, "")
                        report = json.loads(result.stdout)
                        self.assertEqual((report["outcome"], report["reason_code"]), ("HOLD", "REHEARSAL_RECORD_EXISTS"))
                        self.assertFalse(report["governance"]["authority_created"])
                        self.assertFalse(report["governance"]["public_state_mutated"])
                        self.assertEqual(snapshot(root), before)

    def test_cli_report_cannot_replace_rehearsal_state_or_scenario(self):
        for operation in ("ROLLBACK", "WITHDRAWAL"):
            for target in ("corrections", "invalidations", "alias", "artifact", "marker", "scenario", "root", "symlinked-parent"):
                for apply in (False, True):
                    with self.subTest(operation=operation, target=target, apply=apply), self.fresh_workspace() as root:
                        scenario = self.make(operation)
                        scenario_path = root / "scenario.json"
                        emit(scenario_path, scenario)
                        paths = {"alias": root / "published/current.json",
                                 "artifact": root / "releases" / self.current / "artifact.txt",
                                 "marker": root / m.MARKER, "scenario": scenario_path, "root": root}
                        report_path = (self.record_path(root, scenario, target) if target in ("corrections", "invalidations")
                                       else paths.get(target))
                        if target == "symlinked-parent":
                            (root / "corrections").mkdir()
                            link = root.parent / "report-parent"
                            link.symlink_to(root / "corrections", target_is_directory=True)
                            report_path = link / "latest.json"
                        before = snapshot(root)
                        result = subprocess.run(
                            [sys.executable, str(PATH), "--workspace", str(root), "--scenario", str(scenario_path),
                             "--report", str(report_path)] + (["--apply"] if apply else []),
                            capture_output=True, text=True, timeout=10,
                        )
                        self.assertEqual(result.returncode, 2, result.stderr)
                        self.assertEqual(result.stderr, "")
                        report = json.loads(result.stdout)
                        self.assertEqual((report["outcome"], report["reason_code"]), ("HOLD", "REPORT_PATH_CONFLICT"))
                        self.assertEqual(snapshot(root), before)
                        if target == "symlinked-parent":
                            self.assertTrue(link.is_symlink())

    def test_cli_mutable_report_stays_separate_from_history(self):
        for apply in (False, True):
            for outside in (False, True):
                with self.subTest(apply=apply, outside=outside), self.fresh_workspace() as root:
                    scenario_path = root / "scenario.json"
                    emit(scenario_path, self.scenario)
                    report_path = (root.parent if outside else root / "reports") / "latest.json"
                    emit(report_path, {"previous_synthetic_report": True})
                    history = snapshot(root / "releases")
                    result = subprocess.run(
                        [sys.executable, str(PATH), "--workspace", str(root), "--scenario", str(scenario_path),
                         "--report", str(report_path)] + (["--apply"] if apply else []),
                        capture_output=True, text=True, timeout=10,
                    )
                    self.assertEqual(result.returncode, 0, result.stderr)
                    report = json.loads(result.stdout)
                    self.assertEqual(report["outcome"], "PASS")
                    self.assertEqual(json.loads(report_path.read_text()), report)
                    self.assertEqual(snapshot(root / "releases"), history)
                    self.assertEqual(json.loads(scenario_path.read_text()), self.scenario)
                    if apply:
                        for kind in ("corrections", "invalidations"):
                            record = json.loads(self.record_path(root, self.scenario, kind).read_text())
                            self.assertNotIn("schema", record)  # A report never replaces a history record.
                    else:
                        self.assertEqual(json.loads((root / "published/current.json").read_text()), self.alias)


if __name__ == "__main__": unittest.main()
