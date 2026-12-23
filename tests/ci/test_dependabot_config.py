"""Keep .github/dependabot.yml aligned with the repository's manifests and review lanes."""
from __future__ import annotations

from pathlib import Path, PurePosixPath
import subprocess
import unittest

import yaml


ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / ".github/dependabot.yml"
OWNER = "bartytime4life"

# Files Dependabot reads per ecosystem, matched on the file name.
PIP_MANIFESTS = ("pyproject.toml", "setup.py", "setup.cfg", "Pipfile")
NPM_LOCKFILES = ("package-lock.json", "pnpm-lock.yaml", "yarn.lock")
# Workspace members resolved through the root pnpm lockfile.
PNPM_WORKSPACE_GLOBS = ("/apps/*", "/packages/*")


def tracked_files() -> list[PurePosixPath]:
    result = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True)
    return [PurePosixPath(name) for name in result.stdout.decode().split("\0") if name]


def directory_key(path: PurePosixPath) -> str:
    parent = str(path.parent)
    return "/" if parent == "." else "/" + parent


def glob_matches(pattern: str, directory: str) -> bool:
    """Segment-wise match: `*` never crosses a `/`, as in Dependabot's directories globs."""
    if pattern == "/":
        return directory == "/"
    if directory == "/":
        return False
    return PurePosixPath(directory).match(pattern) and pattern.count("/") == directory.count("/")


def entry_directories(entry: dict) -> list[str]:
    return list(entry.get("directories") or [entry["directory"]])


class DependabotConfigTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = yaml.safe_load(CONFIG.read_text(encoding="utf-8"))
        cls.updates = cls.config["updates"]
        cls.files = tracked_files()

    def entries(self, ecosystem: str) -> list[dict]:
        return [entry for entry in self.updates if entry["package-ecosystem"] == ecosystem]

    def covered(self, ecosystem: str, directory: str) -> bool:
        return any(glob_matches(pattern, directory)
                   for entry in self.entries(ecosystem) for pattern in entry_directories(entry))

    def test_every_python_manifest_directory_is_in_a_lane(self):
        directories = {directory_key(path) for path in self.files
                       if path.name in PIP_MANIFESTS
                       or (path.suffix == ".txt" and "requirements" in path.name)}
        directories = {d for d in directories if not d.startswith(("/data/", "/tests/"))}
        self.assertTrue(directories)
        missing = sorted(d for d in directories if not self.covered("pip", d))
        self.assertEqual(missing, [], "pip manifests outside every Dependabot lane")

    def test_every_npm_lockfile_directory_is_in_a_lane(self):
        lock_dirs = {directory_key(path) for path in self.files if path.name in NPM_LOCKFILES}
        self.assertIn("/", lock_dirs)
        missing = sorted(d for d in lock_dirs if not self.covered("npm", d))
        self.assertEqual(missing, [], "npm lockfiles outside every Dependabot lane")

        # package.json files without their own lockfile must be pnpm workspace members.
        for path in self.files:
            if path.name != "package.json" or "node_modules" in path.parts:
                continue
            directory = directory_key(path)
            if directory in lock_dirs:
                continue
            with self.subTest(directory=directory):
                self.assertTrue(any(glob_matches(g, directory) for g in PNPM_WORKSPACE_GLOBS))

    def test_literal_directories_exist_and_globs_match_something(self):
        all_dirs = {"/"} | {"/" + str(parent) for path in self.files for parent in path.parents
                            if str(parent) != "."}
        for entry in self.updates:
            for pattern in entry_directories(entry):
                with self.subTest(ecosystem=entry["package-ecosystem"], directory=pattern):
                    self.assertTrue(any(glob_matches(pattern, d) for d in all_dirs))

    def test_every_entry_routes_review_and_names_its_commits(self):
        groups = self.config.get("multi-ecosystem-groups", {})
        for entry in self.updates:
            group = groups.get(entry.get("multi-ecosystem-group"), {})
            labels = set(entry.get("labels", [])) | set(group.get("labels", []))
            assignees = set(entry.get("assignees", [])) | set(group.get("assignees", []))
            commit = entry.get("commit-message") or group.get("commit-message")
            with self.subTest(ecosystem=entry["package-ecosystem"], dirs=entry_directories(entry)):
                self.assertLessEqual({"dependencies", "needs-review"}, labels)
                self.assertIn(OWNER, assignees)
                self.assertTrue(commit and commit.get("prefix"))
                self.assertEqual(commit.get("include"), "scope")
                self.assertNotIn("target-branch", entry, "security updates must stay on the default branch")

    def test_version_update_lanes_have_cooldowns(self):
        for entry in self.updates:
            if entry.get("open-pull-requests-limit") == 0:
                continue
            with self.subTest(ecosystem=entry["package-ecosystem"]):
                self.assertIn("cooldown", entry)

    def test_security_only_lanes_group_their_advisories(self):
        security_only = [entry for entry in self.updates if entry.get("open-pull-requests-limit") == 0]
        self.assertEqual(len(security_only), 3)
        for entry in security_only:
            with self.subTest(dirs=entry_directories(entry)):
                applies = [g.get("applies-to") for g in entry.get("groups", {}).values()]
                self.assertEqual(applies, ["security-updates"])
                self.assertIn("security", entry["labels"])

    def test_receipt_bound_pins_share_one_multi_ecosystem_pull_request(self):
        groups = self.config["multi-ecosystem-groups"]
        self.assertEqual(set(groups), {"ci-pins"})
        self.assertIn("schedule", groups["ci-pins"])
        members = {entry["package-ecosystem"]: entry for entry in self.updates
                   if entry.get("multi-ecosystem-group") == "ci-pins"}
        self.assertEqual(set(members), {"github-actions", "docker", "pre-commit"})
        for ecosystem, entry in members.items():
            with self.subTest(ecosystem=ecosystem):
                self.assertEqual(entry["patterns"], ["*"])
                self.assertNotIn("schedule", entry)
                self.assertNotIn("groups", entry)

    def test_manual_pins_stay_out_of_version_updates(self):
        root_npm = next(e for e in self.entries("npm") if entry_directories(e) == ["/"])
        maplibre = next(rule for rule in root_npm["ignore"] if rule["dependency-name"] == "maplibre-gl")
        self.assertEqual(set(maplibre["update-types"]), {
            "version-update:semver-major", "version-update:semver-minor", "version-update:semver-patch"})

        docker = self.entries("docker")[0]
        python = next(rule for rule in docker["ignore"] if rule["dependency-name"] == "python")
        self.assertEqual(set(python["update-types"]),
                         {"version-update:semver-major", "version-update:semver-minor"})


if __name__ == "__main__":
    unittest.main()
