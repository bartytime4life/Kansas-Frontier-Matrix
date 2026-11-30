"""Fail-closed checks for the exact renderer patch accepted by performance CI."""

from __future__ import annotations

import ast
import hashlib
from pathlib import Path
import re
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[2]
PATCH_PATH = "configs/dependency-patches/maplibre-gl-6.9.0.patch"
PATCH_HASH = "17b0fc9bc1fb1b5db292a20ca5d0df7137752faecc52adc2421dd4228da122c2"


class RendererPatchLockTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        workflow = (ROOT / ".github/workflows/maplibre-perf-governance.yml").read_text()
        blocks = re.findall(r"(?ms)^          python - <<'PY'\n(.*?)^          PY\s*$", workflow)
        functions = [
            node
            for block in blocks
            for node in ast.parse(textwrap.dedent(block)).body
            if isinstance(node, ast.FunctionDef) and node.name == "reviewed_renderer_resolution"
        ]
        if len(functions) != 1:
            raise AssertionError("Expected one executable workflow patch-binding function")
        namespace = {"hashlib": hashlib, "re": re}
        exec(compile(ast.Module(body=functions, type_ignores=[]), "<workflow-patch-check>", "exec"), namespace)
        cls.check = staticmethod(namespace["reviewed_renderer_resolution"])
        cls.workspace = (ROOT / "pnpm-workspace.yaml").read_text()
        cls.lock = (ROOT / "pnpm-lock.yaml").read_text()
        cls.patch = (ROOT / PATCH_PATH).read_bytes()

    def reject(self, **changes) -> None:
        inputs = {
            "selected_version": "6.9.0",
            "workspace_text": self.workspace,
            "lock_text": self.lock,
            "patch_bytes": self.patch,
        }
        with self.assertRaisesRegex(SystemExit, "MapLibre patch"):
            self.check(**(inputs | changes))

    def test_accepts_exact_patch_closure(self) -> None:
        self.assertEqual(
            self.check("6.9.0", self.workspace, self.lock, self.patch),
            f"6.9.0(patch_hash={PATCH_HASH})",
        )

    def test_rejects_other_renderer_version(self) -> None:
        self.reject(selected_version="6.10.0")

    def test_rejects_changed_patch_bytes(self) -> None:
        self.reject(patch_bytes=self.patch + b"\n")

    def test_rejects_mismatched_workspace_path(self) -> None:
        self.reject(workspace_text=self.workspace.replace(PATCH_PATH, "configs/unreviewed.patch"))

    def test_rejects_mapping_outside_patch_section(self) -> None:
        self.reject(workspace_text=self.workspace.replace("patchedDependencies:", "unrelated:"))

    def test_rejects_missing_lock_registration(self) -> None:
        self.reject(lock_text=self.lock.replace(f"  maplibre-gl@6.9.0: {PATCH_HASH}\n", ""))

    def test_rejects_mismatched_lock_registration(self) -> None:
        self.reject(lock_text=self.lock.replace(f": {PATCH_HASH}\n", f": {'0' * 64}\n", 1))

    def test_rejects_missing_patched_snapshot(self) -> None:
        self.reject(lock_text=self.lock.replace(
            f"  maplibre-gl@6.9.0(patch_hash={PATCH_HASH}):\n", "  maplibre-gl@6.9.0:\n"
        ))

    def test_rejects_duplicate_workspace_mapping(self) -> None:
        entry = f"  maplibre-gl@6.9.0: {PATCH_PATH}\n"
        self.reject(workspace_text=self.workspace.replace(entry, entry + entry))

    def test_rejects_duplicate_lock_registration(self) -> None:
        entry = f"  maplibre-gl@6.9.0: {PATCH_HASH}\n"
        self.reject(lock_text=self.lock.replace(entry, entry + entry))


if __name__ == "__main__":
    unittest.main()
