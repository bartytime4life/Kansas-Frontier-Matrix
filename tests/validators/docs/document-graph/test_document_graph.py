from __future__ import annotations

import importlib.util
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path


REPO_PATCH_ROOT = Path(__file__).resolve().parents[4]
VALIDATOR_DIR = (
    REPO_PATCH_ROOT
    / "tools"
    / "validators"
    / "docs"
    / "document-graph"
)
VALIDATOR_PATH = VALIDATOR_DIR / "check_document_graph.py"
FIXTURE_ROOT = Path(__file__).parent / "fixtures" / "valid_repo"

spec = importlib.util.spec_from_file_location("kfm_document_graph", VALIDATOR_PATH)
if spec is None or spec.loader is None:  # pragma: no cover - import failure is fatal
    raise RuntimeError("could not load document-graph validator")
document_graph = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = document_graph
spec.loader.exec_module(document_graph)

from document_graph_core import Finding


class DocumentGraphTests(unittest.TestCase):
    maxDiff = None

    def _copy_fixture(self) -> tuple[tempfile.TemporaryDirectory[str], Path]:
        temporary = tempfile.TemporaryDirectory()
        root = Path(temporary.name) / "repo"
        shutil.copytree(FIXTURE_ROOT, root)
        return temporary, root

    def _build(
        self,
        root: Path,
        *,
        warnings_as_errors: bool = False,
    ):
        return document_graph.build_document_graph(
            repo_root=root,
            inputs=("README.md", "docs"),
            entrypoints=("README.md",),
            registry_path="control_plane/document_registry.yaml",
            warnings_as_errors=warnings_as_errors,
        )

    @staticmethod
    def _codes(result) -> set[str]:
        return {finding.code for finding in result.findings}

    def test_valid_fixture_builds_reachable_graph_with_backlinks(self) -> None:
        result = self._build(FIXTURE_ROOT)

        self.assertEqual(result.outcome, "DOC_GRAPH_PASS")
        self.assertEqual(result.exit_code, 0)
        self.assertEqual(result.counts["documents"], 4)
        self.assertEqual(result.counts["edges"], 8)
        self.assertEqual(result.counts["reachable_documents"], 4)
        self.assertEqual(result.counts["orphan_documents"], 0)
        self.assertEqual(result.findings, ())

        documents = {str(item["path"]): item for item in result.documents}
        beta = documents["docs/domains/beta.md"]
        self.assertTrue(beta["reachable"])
        self.assertIn("docs/README.md", beta["backlinks"])
        self.assertIn("docs/architecture/alpha.md", beta["backlinks"])
        self.assertEqual(beta["registry_state"], "registered")

    def test_json_and_digest_are_deterministic(self) -> None:
        first = self._build(FIXTURE_ROOT)
        second = self._build(FIXTURE_ROOT)

        self.assertEqual(first.graph_digest, second.graph_digest)
        self.assertEqual(first.to_json(), second.to_json())
        payload = json.loads(first.to_json())
        self.assertEqual(payload["profile"], "kfm.docs.document-graph.v1")
        self.assertEqual(payload["outcome"], "DOC_GRAPH_PASS")
        self.assertTrue(payload["graph_digest"].startswith("sha256:"))

    def test_valid_fixture_matches_reviewed_snapshot(self) -> None:
        expected = json.loads(
            (FIXTURE_ROOT / "expected_document_graph.json").read_text(encoding="utf-8")
        )
        actual = json.loads(self._build(FIXTURE_ROOT).to_json())

        self.assertEqual(actual, expected)

    def test_markdown_workbench_contains_mocs_and_backlink_index(self) -> None:
        report = self._build(FIXTURE_ROOT).to_markdown()

        self.assertIn("# KFM Documentation Graph Workbench", report)
        self.assertIn("## Generated Maps of Content", report)
        self.assertIn("## Backlink Index", report)
        self.assertIn("docs/domains/beta.md", report)
        self.assertIn("not doctrine", report)

    def test_summary_bounds_oversized_unicode_graph_without_changing_full_report(self) -> None:
        fixture = self._build(FIXTURE_ROOT)
        documents = tuple(
            dict(fixture.documents[0], path=f"docs/{index}/" + "\U0001f333" * 180 + ".md")
            for index in range(4000)
        )
        findings = tuple(
            Finding("WARN", "DOC_UNREACHABLE", f"docs/{index}/" + "\U0001f333" * 1000,
                    (), "synthetic rendering stress", historical=True)
            for index in range(1000)
        )
        result = replace(
            fixture, outcome="DOC_GRAPH_WARN", documents=documents, findings=findings,
            counts=dict(fixture.counts, documents=4000, warn_findings=1000),
        )
        full_json = result.to_json()
        full_markdown = result.to_markdown()
        self.assertGreater(len(full_markdown.encode("utf-8")), 1024 * 1024)

        summary = result.to_summary()

        self.assertLessEqual(len(summary.encode("utf-8")), 64 * 1024)
        self.assertEqual(summary, result.to_summary())
        self.assertIn("Showing 50 of 1000 retained findings; 950 omitted", summary)
        self.assertIn(result.graph_digest, summary)
        self.assertNotIn("## Generated Maps of Content", summary)
        self.assertNotIn("## Backlink Index", summary)
        self.assertEqual(result.to_json(), full_json)
        self.assertEqual(result.to_markdown(), full_markdown)
        self.assertEqual(result.exit_code, 0)

    def test_summary_prioritizes_current_findings_and_escapes_display_text(self) -> None:
        fixture = self._build(FIXTURE_ROOT)
        historical = tuple(
            Finding("WARN", "OLD", f"docs/history-{index}.md", (), "old", True)
            for index in range(100)
        )
        current = Finding("FAIL", "CURRENT", "docs/<script>|`[link]*_\ncurrent.md", (), "new")
        result = replace(
            fixture, outcome="DOC_GRAPH_FAIL", findings=historical + (current,),
            counts=dict(fixture.counts, fail_findings=1, warn_findings=100),
        )

        summary = result.to_summary()

        self.assertLess(summary.index("| FAIL | CURRENT |"), summary.index("| WARN | OLD |"))
        self.assertIn("1 current, 100 historical", summary)
        self.assertIn("Showing 50 of 101 retained findings; 51 omitted", summary)
        self.assertNotIn("<script>", summary)
        self.assertNotIn("[link]", summary)
        for line in summary.splitlines():
            if line.startswith(("| FAIL |", "| WARN |")):
                self.assertEqual(line.count("|"), 5)
        self.assertEqual(result.exit_code, 1)

    def test_summary_stops_on_utf8_byte_budget_before_finding_limit(self) -> None:
        fixture = self._build(FIXTURE_ROOT)
        findings = tuple(
            Finding("WARN", "\U0001f333" * 1000, str(index) + "\U0001f332" * 1000,
                    (), "multibyte display fields")
            for index in range(1000)
        )
        result = replace(fixture, findings=findings)

        summary = result.to_summary()

        self.assertLessEqual(len(summary.encode("utf-8")), 64 * 1024)
        shown = int(re.search(r"Showing (\d+) of 1000", summary).group(1))
        self.assertGreater(shown, 0)
        self.assertLess(shown, 50)
        self.assertIn(f"{1000 - shown} omitted from this summary", summary)
        self.assertEqual(summary.encode("utf-8").decode("utf-8"), summary)

    def _summary_cli(self, root: Path, *options: str, inputs=("README.md", "docs")):
        return subprocess.run(
            [sys.executable, str(VALIDATOR_PATH), "--repo-root", str(root),
             "--entrypoint", "README.md", "--registry", "control_plane/document_registry.yaml",
             "--format", "json", *options, *inputs],
            check=False, capture_output=True, text=True,
        )

    def test_cli_summary_preserves_pass_warn_fail_and_error_reports_and_exits(self) -> None:
        for outcome, exit_code in (("DOC_GRAPH_PASS", 0), ("DOC_GRAPH_WARN", 0),
                                   ("DOC_GRAPH_FAIL", 1), ("ERROR", 2)):
            with self.subTest(outcome=outcome):
                temporary, root = self._copy_fixture()
                self.addCleanup(temporary.cleanup)
                inputs = ("README.md", "docs")
                if outcome == "DOC_GRAPH_WARN":
                    (root / "docs/orphan.md").write_text("# Orphan\n", encoding="utf-8")
                elif outcome == "DOC_GRAPH_FAIL":
                    beta = root / "docs/domains/beta.md"
                    beta.write_text(beta.read_text().replace(
                        "kfm://doc/fixture-beta", "kfm://doc/fixture-alpha"), encoding="utf-8")
                elif outcome == "ERROR":
                    inputs = ("missing.md",)
                full, summary = root.parent / "full.json", root.parent / "summary.md"
                original = self._summary_cli(root, inputs=inputs)
                completed = self._summary_cli(
                    root, "--output", str(full), "--summary-output", str(summary), inputs=inputs)

                self.assertEqual(completed.returncode, exit_code, completed.stderr)
                self.assertEqual(completed.returncode, original.returncode)
                self.assertEqual(full.read_text(), original.stdout)
                payload = json.loads(full.read_text())
                self.assertEqual(payload["outcome"], outcome)
                self.assertIn(outcome, summary.read_text())
                self.assertIn(payload["graph_digest"], summary.read_text())
                self.assertLessEqual(summary.stat().st_size, 64 * 1024)
                self.assertEqual(completed.stdout, "")

    def test_cli_summary_requires_a_distinct_full_report(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            full = Path(temp) / "full.json"
            summary = Path(temp) / "summary.md"
            missing = self._summary_cli(FIXTURE_ROOT, "--summary-output", str(summary))
            self.assertEqual(missing.returncode, 2)
            self.assertFalse(summary.exists())

            full.write_bytes(b"existing report")
            summary.hardlink_to(full)
            for destination in (full, str(full.parent) + "/./" + full.name, summary):
                with self.subTest(destination=destination):
                    completed = self._summary_cli(
                        FIXTURE_ROOT, "--output", str(full),
                        "--summary-output", str(destination))
                    self.assertEqual(completed.returncode, 2)
                    self.assertEqual(full.read_bytes(), b"existing report")
                    self.assertEqual(summary.read_bytes(), b"existing report")

    def test_cli_summary_symlink_refusal_preserves_target_and_can_recover(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            full, summary = Path(temp) / "full.json", Path(temp) / "summary.md"
            target = Path(temp) / "retained.txt"
            target.write_text("retained", encoding="utf-8")
            summary.symlink_to(target)
            completed = self._summary_cli(
                FIXTURE_ROOT, "--output", str(full), "--summary-output", str(summary))
            self.assertEqual(completed.returncode, 2)
            self.assertEqual(target.read_text(), "retained")
            self.assertEqual(json.loads(full.read_text())["outcome"], "DOC_GRAPH_PASS")
            summary.unlink()
            recovered = self._summary_cli(
                FIXTURE_ROOT, "--output", str(full), "--summary-output", str(summary))
            self.assertEqual(recovered.returncode, 0, recovered.stderr)
            self.assertIn("DOC_GRAPH_PASS", summary.read_text())

    def test_cli_summary_write_error_keeps_full_report_and_returns_error(self) -> None:
        with tempfile.TemporaryDirectory() as temp:
            full, directory = Path(temp) / "full.json", Path(temp) / "occupied"
            directory.mkdir()
            completed = self._summary_cli(
                FIXTURE_ROOT, "--output", str(full), "--summary-output", str(directory))
            self.assertEqual(completed.returncode, 2)
            self.assertEqual(json.loads(full.read_text())["outcome"], "DOC_GRAPH_PASS")
            self.assertTrue(directory.is_dir())

    def test_link_parser_ignores_fenced_and_inline_code(self) -> None:
        text = """
[visible](docs/README.md)

```markdown
[ignored](missing.md)
```

`[also ignored](missing-two.md)`
[reference][docs]
[docs]: docs/README.md
"""
        targets = [target for _line, target in document_graph.extract_links(text)]

        self.assertEqual(targets, ["docs/README.md", "docs/README.md"])

    def test_shorter_fence_run_cannot_expose_links_from_longer_example(self) -> None:
        for marker in ("`", "~"):
            with self.subTest(marker=marker):
                text = (
                    f"{marker * 4}markdown\n"
                    "[ignored one](missing-one.md)\n"
                    f"{marker * 3}\n"
                    "[ignored two](missing-two.md)\n"
                    f"{marker * 4}\n"
                )

                self.assertEqual(document_graph.extract_links(text), ())

    def test_longer_fence_run_closes_the_example(self) -> None:
        for marker in ("`", "~"):
            with self.subTest(marker=marker):
                text = (
                    f"{marker * 3}markdown\n"
                    "[ignored](missing.md)\n"
                    f"{marker * 4}\n"
                    "[visible](docs/README.md)\n"
                )

                self.assertEqual(
                    document_graph.extract_links(text),
                    ((4, "docs/README.md"),),
                )

    def test_duplicate_document_identity_fails_closed(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        beta = root / "docs" / "domains" / "beta.md"
        beta.write_text(
            beta.read_text(encoding="utf-8").replace(
                "kfm://doc/fixture-beta", "kfm://doc/fixture-alpha"
            ),
            encoding="utf-8",
        )

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_FAIL")
        self.assertIn("DUPLICATE_DOC_ID", self._codes(result))

    def test_missing_metadata_path_relationship_fails_closed(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        beta = root / "docs" / "domains" / "beta.md"
        content = beta.read_text(encoding="utf-8").replace(
            "policy_label: public\n",
            "policy_label: public\nrelated:\n  - docs/missing.md\n",
        )
        beta.write_text(content, encoding="utf-8")

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_FAIL")
        self.assertIn("RELATED_TARGET_MISSING", self._codes(result))

    def test_null_metadata_relationship_is_absent(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        beta = root / "docs" / "domains" / "beta.md"
        beta.write_text(
            beta.read_text(encoding="utf-8").replace(
                "policy_label: public\n",
                "policy_label: public\nsuperseded_by: null\n",
            ),
            encoding="utf-8",
        )

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_PASS")
        self.assertNotIn("RELATED_TARGET_MISSING", self._codes(result))

    def test_missing_metadata_document_identity_relationship_fails_closed(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        beta = root / "docs" / "domains" / "beta.md"
        content = beta.read_text(encoding="utf-8").replace(
            "policy_label: public\n",
            "policy_label: public\nrelated:\n  - kfm://doc/not-present\n",
        )
        beta.write_text(content, encoding="utf-8")

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_FAIL")
        self.assertIn("RELATED_DOC_ID_MISSING", self._codes(result))

    def test_registry_identity_mismatch_fails_closed(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            registry.read_text(encoding="utf-8").replace(
                "kfm://doc/fixture-beta", "kfm://doc/registry-beta"
            ),
            encoding="utf-8",
        )

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_FAIL")
        self.assertIn("REGISTRY_DOC_ID_MISMATCH", self._codes(result))

    def test_registry_non_markdown_entry_is_outside_graph_without_failure(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            registry.read_text(encoding="utf-8")
            + "\n  - doc_id: kfm://registry/non-markdown\n"
            + "    path: control_plane/document_registry.yaml\n"
            + "    kind: machine_register\n"
            + "    authority: fixture\n"
            + "    status: active\n",
            encoding="utf-8",
        )

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_PASS")
        self.assertEqual(result.counts["registered_markdown_documents"], 4)

    def test_orphan_and_unreachable_document_are_visible_warnings(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        orphan = root / "docs" / "orphan.md"
        orphan.write_text("# Orphan fixture\n", encoding="utf-8")

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_WARN")
        self.assertIn("DOC_ORPHANED", self._codes(result))
        self.assertIn("DOC_UNREACHABLE", self._codes(result))
        self.assertEqual(result.exit_code, 0)

    def test_current_warnings_can_be_promoted_to_failures(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        (root / "docs" / "orphan.md").write_text("# Orphan fixture\n", encoding="utf-8")

        result = self._build(root, warnings_as_errors=True)

        self.assertEqual(result.outcome, "DOC_GRAPH_FAIL")
        self.assertEqual(result.exit_code, 1)
        self.assertTrue(
            all(
                finding.severity == "FAIL"
                for finding in result.findings
                if finding.code in {"DOC_ORPHANED", "DOC_UNREACHABLE"}
            )
        )

    def test_ratchet_downgrades_unchanged_failure_but_keeps_changed_failure(self) -> None:
        finding = document_graph.Finding(
            "FAIL",
            "DUPLICATE_DOC_ID",
            "docs/a.md",
            ("docs/b.md",),
            "duplicate",
        )

        historical = document_graph._ratchet_findings(
            (finding,), frozenset({"docs/c.md"}), git_diff_active=True
        )
        current = document_graph._ratchet_findings(
            (finding,), frozenset({"docs/b.md"}), git_diff_active=True
        )

        self.assertEqual(historical[0].severity, "WARN")
        self.assertTrue(historical[0].historical)
        self.assertEqual(current[0].severity, "FAIL")
        self.assertFalse(current[0].historical)

    def test_path_escape_in_metadata_fails_closed(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        alpha = root / "docs" / "architecture" / "alpha.md"
        alpha.write_text(
            alpha.read_text(encoding="utf-8").replace(
                "  - kfm://doc/fixture-beta\n",
                "  - kfm://doc/fixture-beta\n  - ../../../../outside.md\n",
            ),
            encoding="utf-8",
        )

        result = self._build(root)

        self.assertEqual(result.outcome, "DOC_GRAPH_FAIL")
        self.assertIn("PATH_ESCAPE", self._codes(result))

    @unittest.skipUnless(hasattr(Path, "symlink_to"), "symlinks unavailable")
    def test_symbolic_link_in_scope_is_denied(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        target = root / "docs" / "domains" / "beta.md"
        link = root / "docs" / "linked.md"
        try:
            link.symlink_to(target)
        except OSError as error:
            self.skipTest(f"symlink creation unavailable: {error}")

        with self.assertRaises(document_graph.DocumentGraphError):
            self._build(root)

    def test_cli_emits_json_and_expected_exit_codes(self) -> None:
        valid = subprocess.run(
            [
                sys.executable,
                str(VALIDATOR_PATH),
                "--repo-root",
                str(FIXTURE_ROOT),
                "--entrypoint",
                "README.md",
                "--registry",
                "control_plane/document_registry.yaml",
                "--format",
                "json",
                "README.md",
                "docs",
            ],
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(valid.returncode, 0, valid.stderr)
        self.assertEqual(json.loads(valid.stdout)["outcome"], "DOC_GRAPH_PASS")

        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        beta = root / "docs" / "domains" / "beta.md"
        beta.write_text(
            beta.read_text(encoding="utf-8").replace(
                "kfm://doc/fixture-beta", "kfm://doc/fixture-alpha"
            ),
            encoding="utf-8",
        )
        invalid = subprocess.run(
            [
                sys.executable,
                str(VALIDATOR_PATH),
                "--repo-root",
                str(root),
                "--entrypoint",
                "README.md",
                "--registry",
                "control_plane/document_registry.yaml",
                "--format",
                "json",
                "README.md",
                "docs",
            ],
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(invalid.returncode, 1, invalid.stderr)
        self.assertEqual(json.loads(invalid.stdout)["outcome"], "DOC_GRAPH_FAIL")

    def test_source_contains_no_network_client(self) -> None:
        source = "\n".join(
            path.read_text(encoding="utf-8")
            for path in sorted(VALIDATOR_DIR.glob("*.py"))
        )
        forbidden = ("urllib.request", "requests.", "httpx.", "socket.", "urlopen(")
        for token in forbidden:
            self.assertNotIn(token, source)


    @unittest.skipUnless(hasattr(Path, "symlink_to"), "symlinks unavailable")
    def test_cli_denies_dangling_symbolic_link_output(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        target = Path(temporary.name) / "target.json"
        link = Path(temporary.name) / "graph.json"
        link.symlink_to(target)
        completed = subprocess.run(
            [
                sys.executable,
                str(VALIDATOR_PATH),
                "--repo-root",
                str(FIXTURE_ROOT),
                "--entrypoint",
                "README.md",
                "--registry",
                "control_plane/document_registry.yaml",
                "--format",
                "json",
                "--output",
                str(link),
                "README.md",
                "docs",
            ],
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(completed.returncode, 2, completed.stderr)
        self.assertFalse(target.exists())

if __name__ == "__main__":
    unittest.main()
