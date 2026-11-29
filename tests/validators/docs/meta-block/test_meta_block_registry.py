from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from meta_block_support import (
    DocsMetaBlockTestCase, FIXTURE_ROOT, REPO_PATCH_ROOT, VALIDATOR_PATH, meta_block,
)
from meta_block_registry import _parse_registry


class DocsMetaBlockRegistryTests(DocsMetaBlockTestCase):
    def _parse_text(self, text: str):
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(text, encoding="utf-8")
        return _parse_registry(registry)

    def test_repository_projection_is_not_misread_as_flat_document_entries(self) -> None:
        registry = REPO_PATCH_ROOT / "control_plane" / "document_registry.yaml"
        before = registry.read_bytes()
        _, findings = _parse_registry(registry)
        self.assertTrue(all(item.severity == "WARN" for item in findings))
        self.assertLessEqual({item.code for item in findings}, {"REGISTRY_ENTRY_NOT_COMPARABLE"})
        self.assertEqual(registry.read_bytes(), before)

    def test_scalar_lists_do_not_create_entry_fields_or_hide_following_entry(self) -> None:
        entries, findings = self._parse_text(
            "entries:\n"
            "  - doc_id: kfm://doc/fixture-alpha\n"
            "    path: docs/alpha.md\n"
            "    governing_refs:\n"
            "      - docs/one.md\n"
            "      - docs/two.md\n"
            "    source_digests:\n"
            "      - sha256:aaaa\n"
            "      - sha256:bbbb\n"
            "    notes: retained\n"
            "  - doc_id: kfm://doc/fixture-beta\n"
            "    path: docs/beta.md\n"
        )
        self.assertEqual(findings, [])
        self.assertEqual([item.path for item in entries], ["docs/alpha.md", "docs/beta.md"])

    def test_projection_identity_is_never_invented_from_subject_id(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            "authority_mode: projection_only\nentries:\n"
            "  - entry_id: document.alpha\n"
            "    subject_id: kfm://doc/fixture-alpha\n"
            "    path: docs/alpha.md\n",
            encoding="utf-8",
        )
        result = self._validate(root)
        self.assertEqual(result.outcome, "DOC_META_BLOCK_WARN")
        self.assertEqual(result.counts["registered_documents"], 0)
        self.assertEqual(result.counts["registry_add_candidates"], 2)
        self.assertIn("REGISTRY_ENTRY_NOT_COMPARABLE", self._codes(result))

    def test_incomplete_rows_do_not_gain_a_projection_exception(self) -> None:
        for header, fields in (
            ("", "    subject_id: kfm://doc/fixture-alpha\n"),
            ("authority_mode: projection_only\n", ""),
            ("authority_mode: projection_only\n", "    subject_id: kfm://doc/fixture-alpha\n    doc_id:\n"),
        ):
            with self.subTest(header=header, fields=fields):
                entries, findings = self._parse_text(
                    header + "entries:\n  - entry_id: document.alpha\n"
                    + "    path: docs/alpha.md\n" + fields
                )
                self.assertEqual(entries, ())
                self.assertIn("REGISTRY_ENTRY_INCOMPLETE", {item.code for item in findings})

    def test_nested_mapping_cannot_supply_a_document_identity(self) -> None:
        entries, findings = self._parse_text(
            "entries:\n  - path: docs/alpha.md\n"
            "    details:\n      doc_id: kfm://doc/fixture-alpha\n"
        )
        self.assertEqual(entries, ())
        self.assertIn("REGISTRY_UNSUPPORTED_NESTING", {item.code for item in findings})

    def test_comparison_fields_must_be_scalars(self) -> None:
        for field in ("doc_id", "path"):
            with self.subTest(field=field):
                other = "path: docs/alpha.md" if field == "doc_id" else "doc_id: kfm://doc/fixture-alpha"
                entries, findings = self._parse_text(
                    f"entries:\n  - {other}\n    {field}:\n      - value\n"
                )
                self.assertEqual(entries, ())
                self.assertIn("REGISTRY_ENTRY_INCOMPLETE", {item.code for item in findings})

    def test_duplicate_fields_and_identities_still_fail(self) -> None:
        for extra, code in (
            ("    path: docs/other.md\n", "REGISTRY_DUPLICATE_KEY"),
            ("  - doc_id: kfm://doc/fixture-alpha\n    path: docs/beta.md\n", "REGISTRY_DUPLICATE_DOC_ID"),
            ("  - doc_id: kfm://doc/fixture-beta\n    path: docs/alpha.md\n", "REGISTRY_DUPLICATE_PATH"),
        ):
            with self.subTest(code=code):
                _, findings = self._parse_text(
                    "entries:\n  - doc_id: kfm://doc/fixture-alpha\n"
                    "    path: docs/alpha.md\n" + extra
                )
                finding = next(item for item in findings if item.code == code)
                self.assertEqual(finding.severity, "FAIL")

    def test_missing_or_unsupported_entries_section_fails(self) -> None:
        for text in ("meta:\n  status: PROPOSED\n", "entries: {alpha: docs/alpha.md}\n"):
            with self.subTest(text=text):
                entries, findings = self._parse_text(text)
                self.assertEqual(entries, ())
                self.assertIn("REGISTRY_ENTRIES_MALFORMED", {item.code for item in findings})

    def test_explicit_empty_registry_is_supported(self) -> None:
        self.assertEqual(self._parse_text("entries: []\n"), ((), []))

    def test_changed_registry_failures_are_not_treated_as_historical(self) -> None:
        for replacement, code in (
            ("path: docs/beta.md\n    path: docs/other.md", "REGISTRY_DUPLICATE_KEY"),
            ("path: docs/other.md", "REGISTRY_DOC_ID_PATH_CONFLICT"),
        ):
            with self.subTest(code=code):
                temporary, root = self._copy_fixture()
                self.addCleanup(temporary.cleanup)
                base = self._init_git(root)
                registry = root / "control_plane" / "document_registry.yaml"
                registry.write_text(
                    registry.read_text(encoding="utf-8").replace("path: docs/beta.md", replacement),
                    encoding="utf-8",
                )
                self._git(root, "add", "control_plane/document_registry.yaml")
                self._git(root, "commit", "-qm", "change registry only")
                result = self._validate(root, git_diff=f"{base}...HEAD")
                self.assertEqual(result.outcome, "DOC_META_BLOCK_FAIL")
                finding = next(item for item in result.findings if item.code == code)
                self.assertEqual(finding.severity, "FAIL")
                self.assertFalse(finding.historical)
                self.assertEqual(result.changed_documents, ())
                self.assertIn("HOLD_CONFLICT", {item.action for item in result.registry_delta})

    def test_unchanged_registry_failures_remain_historical(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            registry.read_text(encoding="utf-8").replace("path: docs/beta.md", "path: docs/other.md"),
            encoding="utf-8",
        )
        base = self._init_git(root)
        readme = root / "README.md"
        readme.write_text(readme.read_text(encoding="utf-8") + "\nChanged.\n")
        self._git(root, "add", "README.md")
        self._git(root, "commit", "-qm", "change unrelated document")
        result = self._validate(root, git_diff=f"{base}...HEAD")
        self.assertEqual(result.outcome, "DOC_META_BLOCK_WARN")
        finding = next(item for item in result.findings if item.code == "REGISTRY_DOC_ID_PATH_CONFLICT")
        self.assertTrue(finding.historical)

    def test_custom_registry_path_is_normalized_for_findings_and_ratchet(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "alternate.yaml"
        registry.write_bytes((root / "control_plane" / "document_registry.yaml").read_bytes())
        base = self._init_git(root)
        registry.write_text(
            registry.read_text(encoding="utf-8").replace(
                "path: docs/beta.md", "path: docs/beta.md\n    path: docs/other.md"
            ),
            encoding="utf-8",
        )
        self._git(root, "add", "control_plane/alternate.yaml")
        self._git(root, "commit", "-qm", "change alternate registry")
        result = meta_block.validate_meta_blocks(
            repo_root=root, inputs=("README.md", "docs"),
            registry_path="./control_plane/alternate.yaml", git_diff=f"{base}...HEAD",
        )
        self.assertEqual(result.outcome, "DOC_META_BLOCK_FAIL")
        finding = next(item for item in result.findings if item.code == "REGISTRY_DUPLICATE_KEY")
        self.assertEqual(finding.path, "control_plane/alternate.yaml")
        self.assertFalse(finding.historical)

    def test_missing_registry_entry_emits_review_only_add_candidate(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            registry.read_text(encoding="utf-8").split(
                "  - doc_id: kfm://doc/fixture-beta", 1
            )[0],
            encoding="utf-8",
        )
        result = self._validate(root)
        self.assertEqual(result.outcome, "DOC_META_BLOCK_WARN")
        self.assertIn("REGISTRY_ENTRY_MISSING", self._codes(result))
        self.assertEqual(len(result.registry_delta), 1)
        self.assertEqual(result.registry_delta[0].action, "ADD_REVIEW")
        delta = json.loads(result.registry_delta_json())
        self.assertTrue(delta["review_only"])
        self.assertFalse(delta["mutates_registry"])
        self.assertEqual(delta["entries"][0]["unresolved_fields"], ["authority"])

    def test_registry_doc_id_path_conflict_fails_closed(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            registry.read_text(encoding="utf-8").replace(
                "path: docs/beta.md", "path: docs/other.md"
            ),
            encoding="utf-8",
        )
        result = self._validate(root)
        self.assertIn("REGISTRY_DOC_ID_PATH_CONFLICT", self._codes(result))
        self.assertEqual(result.registry_delta[0].action, "HOLD_CONFLICT")

    def test_registry_path_doc_id_conflict_fails_closed(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            registry.read_text(encoding="utf-8").replace(
                "kfm://doc/fixture-beta", "kfm://doc/other-beta"
            ),
            encoding="utf-8",
        )
        result = self._validate(root)
        self.assertIn("REGISTRY_PATH_DOC_ID_CONFLICT", self._codes(result))

    def test_historical_failures_are_downgraded_by_git_ratchet(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        beta = root / "docs" / "beta.md"
        beta.write_text(
            beta.read_text(encoding="utf-8").replace(
                "kfm://doc/fixture-beta", "kfm://doc/fixture-alpha"
            ),
            encoding="utf-8",
        )
        base = self._init_git(root)
        readme = root / "README.md"
        readme.write_text(readme.read_text(encoding="utf-8") + "\nChanged.\n")
        self._git(root, "add", "README.md")
        self._git(root, "commit", "-qm", "change unrelated doc")

        result = self._validate(root, registry=False, git_diff=f"{base}...HEAD")
        self.assertEqual(result.outcome, "DOC_META_BLOCK_WARN")
        duplicates = [item for item in result.findings if item.code == "DUPLICATE_DOC_ID"]
        self.assertTrue(duplicates)
        self.assertTrue(all(item.historical for item in duplicates))
        self.assertTrue(all(item.severity == "WARN" for item in duplicates))

    def test_current_registry_warning_can_be_promoted_to_failure(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        registry = root / "control_plane" / "document_registry.yaml"
        registry.write_text(
            registry.read_text(encoding="utf-8").split(
                "  - doc_id: kfm://doc/fixture-beta", 1
            )[0],
            encoding="utf-8",
        )
        base = self._init_git(root)
        beta = root / "docs" / "beta.md"
        beta.write_text(
            beta.read_text(encoding="utf-8").replace(
                "title: Beta Fixture", "title: Beta Fixture Revised"
            ),
            encoding="utf-8",
        )
        self._git(root, "add", "docs/beta.md")
        self._git(root, "commit", "-qm", "change beta")

        result = self._validate(
            root,
            git_diff=f"{base}...HEAD",
            warnings_as_errors=True,
        )
        self.assertEqual(result.outcome, "DOC_META_BLOCK_FAIL")
        finding = next(item for item in result.findings if item.code == "REGISTRY_ENTRY_MISSING")
        self.assertEqual(finding.severity, "FAIL")
        self.assertFalse(finding.historical)

    def test_cli_writes_report_and_registry_delta_without_mutating_registry(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        report = root / "out" / "report.json"
        delta = root / "out" / "delta.json"
        registry = root / "control_plane" / "document_registry.yaml"
        before = registry.read_bytes()
        run = subprocess.run(
            [
                sys.executable,
                str(VALIDATOR_PATH),
                "--repo-root",
                str(root),
                "--registry",
                "control_plane/document_registry.yaml",
                "--format",
                "json",
                "--output",
                str(report),
                "--registry-delta-output",
                str(delta),
                "README.md",
                "docs",
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            check=False,
        )
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertTrue(report.is_file())
        self.assertTrue(delta.is_file())
        self.assertEqual(registry.read_bytes(), before)
        self.assertFalse(json.loads(delta.read_text(encoding="utf-8"))["mutates_registry"])

    @unittest.skipIf(os.name == "nt", "symlink semantics differ on Windows")
    def test_symbolic_link_in_scope_is_denied(self) -> None:
        temporary, root = self._copy_fixture()
        self.addCleanup(temporary.cleanup)
        (root / "docs" / "link.md").symlink_to(root / "docs" / "alpha.md")
        with self.assertRaises(meta_block.MetaBlockError):
            self._validate(root)

    @unittest.skipIf(os.name == "nt", "symlink semantics differ on Windows")
    def test_dangling_output_symlink_is_denied(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        target = Path(temporary.name) / "target.json"
        link = Path(temporary.name) / "report.json"
        link.symlink_to(target)
        with self.assertRaisesRegex(meta_block.MetaBlockError, "symbolic link denied"):
            meta_block._write_output(link, "{}")
        self.assertFalse(target.exists())

    def test_validator_has_no_network_client_import(self) -> None:
        source = VALIDATOR_PATH.read_text(encoding="utf-8")
        for forbidden in ("import requests", "import urllib", "import socket", "httpx"):
            self.assertNotIn(forbidden, source)


