from __future__ import annotations

import importlib.util
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock


REPO_ROOT = Path(__file__).resolve().parents[2]
MODULE_PATH = REPO_ROOT / "tools/ci/install_python_ci.py"
SPEC = importlib.util.spec_from_file_location("kfm_install_python_ci", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
module = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = module
SPEC.loader.exec_module(module)


class InstallPythonCiTests(unittest.TestCase):
    def _input_fixture(self, root: Path, *, crop: bool) -> module.InstallProfile:
        profile = module.PROFILES["crop-casma-tiles" if crop else "test-dependencies"]
        lock = root / profile.lockfile
        lock.parent.mkdir(parents=True, exist_ok=True)
        lock.write_text("numpy==2.5.5 \\\n    --hash=sha256:" + "a" * 64 + "\nPillow==13.0.0 \\\n    --hash=sha256:" + "b" * 64 + "\nhatchling==1.33.0 \\\n    --hash=sha256:" + "c" * 64 + "\n")
        source = root / module.LOCK_INPUTS[profile.lockfile][0]
        source.parent.mkdir(parents=True, exist_ok=True)
        source.write_text("# direct inputs\nnumpy==2.5.5\npillow==13.0.0\n" if crop else
                          '[build-system]\nrequires = ["hatchling==1.33.0"]\n')
        return profile

    def test_committed_profile_inputs_match_consumed_locks(self) -> None:
        for name in ("crop-casma-tiles", "test-dependencies"):
            with self.subTest(profile=name):
                module.build_commands(name, executable="python")

    def test_direct_input_drift_fails_before_any_install(self) -> None:
        for crop in (True, False):
            with self.subTest(crop=crop), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                profile = self._input_fixture(root, crop=crop)
                lock = root / profile.lockfile
                lock.write_text(lock.read_text().replace("2.5.5", "2.5.4") if crop else
                                lock.read_text().replace("1.33.0", "1.32.0"))
                with mock.patch.object(module, "REPO_ROOT", root), \
                     mock.patch.object(module.subprocess, "run") as run, \
                     self.assertRaisesRegex(module.InstallConfigurationError, "LOCK_INPUT_PIN_MISMATCH"):
                    module.install("crop-casma-tiles" if crop else "test-dependencies")
                run.assert_not_called()

    def test_matching_inputs_preserve_hash_and_binary_install(self) -> None:
        for crop in (True, False):
            with self.subTest(crop=crop), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                self._input_fixture(root, crop=crop)
                with mock.patch.object(module, "REPO_ROOT", root):
                    command, = module.build_commands("crop-casma-tiles" if crop else "test-dependencies")
                self.assertIn("--require-hashes", command)
                self.assertIn("--only-binary=:all:", command)

    def test_profile_inputs_reject_missing_unpinned_and_duplicate_requirements(self) -> None:
        cases = [("numpy==2.5.6\n", "PIN_MISMATCH"),
                 ("missing==1.0\n", "PIN_MISMATCH"),
                 ("numpy>=2.5.5\n", "REQUIREMENT_UNPINNED"),
                 ("numpy @ https://example.invalid/package.whl\n", "REQUIREMENT_UNPINNED"),
                 ("Pillow==13.0.0\npillow==13.0.0\n", "DUPLICATE_PIN"),
                 ("# no pins\n", "INVALID")]
        for text, code in cases:
            with self.subTest(text=text), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                profile = self._input_fixture(root, crop=True)
                (root / module.CROP_CASMA_INPUT).write_text(text)
                with mock.patch.object(module, "REPO_ROOT", root), \
                     self.assertRaisesRegex(module.InstallConfigurationError, "LOCK_INPUT_" + code):
                    module.build_commands("crop-casma-tiles")

    def test_build_input_metadata_must_be_present_and_well_formed(self) -> None:
        for text in (None, "not toml", "[build-system]\nrequires = []\n",
                     '[build-system]\nrequires = [1]\n', '[build-system]\nrequires = ["hatchling"]\n'):
            with self.subTest(text=text), tempfile.TemporaryDirectory() as temporary:
                root = Path(temporary)
                profile = self._input_fixture(root, crop=False)
                source = root / module.LOCK_INPUTS[profile.lockfile][0]
                if text is None:
                    source.unlink()
                else:
                    source.write_text(text)
                with mock.patch.object(module, "REPO_ROOT", root), \
                     self.assertRaises(module.InstallConfigurationError):
                    module.build_commands("test-dependencies")

    def test_other_profiles_do_not_inherit_unrelated_declarations(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            lock = root / module.PROFILES["audit-tool"].lockfile
            lock.parent.mkdir(parents=True)
            lock.write_text("pip-audit==2.10.1 \\\n    --hash=sha256:" + "a" * 64 + "\n")
            with mock.patch.object(module, "REPO_ROOT", root):
                command, = module.build_commands("audit-tool")
            self.assertIn("--require-hashes", command)
            self.assertNotIn("--only-binary=:all:", command)

    def test_all_profiles_use_hashes_and_disable_local_resolution(self) -> None:
        self.assertEqual(
            {
                "all-local-test",
                "audit-tool",
                "connectors-core",
                "crop-casma-tiles",
                "geo-transforms",
                "intake-browser",
                "nwm-netcdf",
                "geoparquet-pyarrow-25",
                "project-runtime",
                "project-test",
                "project-test-hashing",
                "project-test-hashing-test",
                "project-test-schema-registry-test",
                "project-test-wheel",
                "test-dependencies",
                "water-pilot",
            },
            set(module.PROFILES),
        )
        for name, profile in module.PROFILES.items():
            with self.subTest(profile=name):
                commands = module.build_commands(name, executable="python")
                self.assertIn("--require-hashes", commands[0])
                self.assertIn("--requirement", commands[0])
                self.assertNotIn("--no-build-isolation", commands[0])
                if profile.local_specs:
                    self.assertEqual(2, len(commands))
                    self.assertIn("--no-deps", commands[1])
                    self.assertIn("--no-build-isolation", commands[1])
                else:
                    self.assertEqual(1, len(commands))

    def test_test_lock_profiles_require_wheels(self) -> None:
        for name, profile in module.PROFILES.items():
            with self.subTest(profile=name):
                dependency, *_ = module.build_commands(name, executable="python")
                self.assertEqual(
                    profile.only_binary or profile.lockfile == "tools/ci/python-test.lock",
                    "--only-binary=:all:" in dependency,
                )
                self.assertIn("--require-hashes", dependency)
                index = dependency.index("--requirement")
                self.assertEqual(str(REPO_ROOT / profile.lockfile), dependency[index + 1])

    def test_committed_locks_pin_direct_dependencies(self) -> None:
        test_lock = (REPO_ROOT / "tools/ci/python-test.lock").read_text(
            encoding="utf-8"
        )
        for name in (
            "editables",
            "hatchling",
            "hypothesis",
            "jsonschema",
            "pyyaml",
            "pytest",
            "referencing",
            "rfc3339-validator",
            "rfc8785",
        ):
            self.assertIn(f"{name}==", test_lock.lower())
        audit_lock = (REPO_ROOT / "tools/ci/python-audit.lock").read_text(
            encoding="utf-8"
        )
        self.assertIn("pip-audit==2.10.1", audit_lock.lower())
        geoparquet_lock = (
            REPO_ROOT / "tools/ci/geoparquet-pyarrow-25.lock"
        ).read_text(encoding="utf-8")
        self.assertIn("pyarrow==25.0.0", geoparquet_lock.lower())

    def test_crop_casma_profile_preserves_its_exact_lock_and_binary_only_install(self) -> None:
        profile = module.PROFILES["crop-casma-tiles"]
        self.assertEqual(
            "pipelines/domains/soil/crop_casma_tiles/requirements-tiles.lock",
            profile.lockfile,
        )
        commands = module.build_commands("crop-casma-tiles", executable="python")
        self.assertEqual(1, len(commands))
        self.assertIn("--only-binary=:all:", commands[0])
        self.assertIn("--require-hashes", commands[0])
        self.assertEqual(str(REPO_ROOT / profile.lockfile), commands[0][commands[0].index("--requirement") + 1])
        self.assertFalse(profile.local_specs)
        workflow = REPO_ROOT / ".github/workflows/crop-casma-tile-compatibility.yml"
        # The imagery lane also verifies closed NLCD candidates using the existing
        # locked schema/test and capture primitives; keep the allowlist exact.
        self.assertEqual(frozenset({"crop-casma-tiles", "project-test", "connectors-core"}),
                         module.profiles_for_workflow(workflow))

    def test_geo_profile_matches_declared_optional_transform_dependency(self) -> None:
        import tomllib

        metadata = tomllib.loads((REPO_ROOT / "packages/geo/pyproject.toml").read_text())
        lock = (REPO_ROOT / "tools/ci/python-geo.lock").read_text()
        for requirement in metadata["project"]["optional-dependencies"]["transforms"]:
            self.assertIn(requirement + " \\", lock)
        self.assertIn("certifi==", lock)
        # No implicit project installation or dependency resolution is needed.
        self.assertEqual(1, len(module.build_commands("geo-transforms")))

    def test_migration_manifest_is_finite_and_exact(self) -> None:
        manifest, entries = module.load_workflow_migration_manifest(REPO_ROOT)
        self.assertEqual(module.MIGRATION_SCHEMA, manifest["schema_version"])
        self.assertEqual(module.MIGRATION_ID, manifest["migration_id"])
        self.assertEqual(module.MIGRATION_ENTRY_COUNT, len(entries))
        self.assertEqual(sorted(entries), list(entries))

    def test_historical_replay_loads_ledger_from_the_same_exact_revision(self) -> None:
        raw = (REPO_ROOT / module.MIGRATION_MANIFEST).read_bytes()
        with mock.patch.object(module, "_read_commit_workflows", return_value={module.MIGRATION_MANIFEST: raw}) as read:
            manifest, _entries = module.load_workflow_migration_manifest(commit_sha="1" * 40)
        read.assert_called_once_with("1" * 40, (module.MIGRATION_MANIFEST,))
        self.assertEqual(module.MIGRATION_ID, manifest["migration_id"])
        with self.assertRaises(module.InstallConfigurationError):
            module.load_workflow_migration_manifest(commit_sha="main")

    def test_migration_hash_failure_reports_every_mismatched_workflow(self) -> None:
        manifest, entries = module.load_workflow_migration_manifest(REPO_ROOT)
        migration_head = module.subprocess.run(
            ("git", "rev-parse", "HEAD"),
            check=True,
            cwd=REPO_ROOT,
            stdout=module.subprocess.PIPE,
            text=True,
        ).stdout.strip()
        paths = tuple(entries)[:2]
        mismatched_entries = {
            path: {**entries[path], "current_sha256": "sha256:" + "0" * 64}
            for path in paths
        }

        with (
            mock.patch.object(
                module,
                "load_workflow_migration_manifest",
                return_value=(manifest, mismatched_entries),
            ),
            mock.patch.dict(
                module.os.environ,
                {
                    "KFM_MIGRATION_HEAD": migration_head,
                    "GIT_DIR": str(REPO_ROOT / ".missing-git-dir"),
                },
            ),
            self.assertRaises(module.InstallConfigurationError) as raised,
        ):
            module.verify_workflow_receipts()

        self.assertEqual(
            "MIGRATION_CURRENT_HASH_MISMATCH:" + ",".join(paths),
            str(raised.exception),
        )

    def test_migration_validation_checks_each_reused_profile_once(self) -> None:
        manifest, entries = module.load_workflow_migration_manifest(REPO_ROOT)
        migration_head = module.subprocess.run(
            ("git", "rev-parse", "HEAD"),
            check=True,
            cwd=REPO_ROOT,
            stdout=module.subprocess.PIPE,
            text=True,
        ).stdout.strip()
        paths = tuple(
            path
            for path, entry in entries.items()
            if entry["profiles"] == ["project-test"]
        )[:2]
        self.assertEqual(2, len(paths))
        repeated_profile_entries = {
            path: {
                **entries[path],
                "current_sha256": module._sha256_bytes(
                    (REPO_ROOT / path).read_bytes()
                ),
            }
            for path in paths
        }

        with (
            mock.patch.object(
                module,
                "load_workflow_migration_manifest",
                return_value=(manifest, repeated_profile_entries),
            ),
            mock.patch.dict(
                module.os.environ,
                {"KFM_MIGRATION_HEAD": migration_head},
            ),
            mock.patch.object(module, "validate_lockfile") as validate_lockfile,
            mock.patch.object(module, "_validate_local_specs") as validate_local_specs,
        ):
            module.verify_workflow_receipts()

        validate_lockfile.assert_called_once()
        validate_local_specs.assert_called_once_with(module.PROFILES["project-test"])

    def test_migration_validation_reads_exact_commits_in_two_batches(self) -> None:
        manifest, entries = module.load_workflow_migration_manifest(REPO_ROOT)
        migration_head = module.subprocess.run(
            ("git", "rev-parse", "HEAD"),
            check=True,
            cwd=REPO_ROOT,
            stdout=module.subprocess.PIPE,
            text=True,
        ).stdout.strip()
        paths = tuple(entries)[:2]
        selected_entries = {path: entries[path] for path in paths}
        base_workflows = {
            path: module.subprocess.run(
                ("git", "show", f'{manifest["base_commit"]}:{path}'),
                check=True,
                cwd=REPO_ROOT,
                stdout=module.subprocess.PIPE,
            ).stdout
            for path in paths
        }
        head_workflows = {path: (REPO_ROOT / path).read_bytes() for path in paths}
        selected_entries = {
            path: {
                **selected_entries[path],
                "current_sha256": module._sha256_bytes(head_workflows[path]),
            }
            for path in paths
        }
        ambient_git_context = {
            variable: f"unsafe-{variable.lower()}"
            for variable in module.GIT_REPOSITORY_CONTEXT_VARIABLES
        }

        with (
            mock.patch.object(
                module,
                "load_workflow_migration_manifest",
                return_value=(manifest, selected_entries),
            ),
            mock.patch.dict(
                module.os.environ,
                {"KFM_MIGRATION_HEAD": migration_head, **ambient_git_context},
            ),
            mock.patch.object(
                module.subprocess,
                "run",
                return_value=module.subprocess.CompletedProcess(
                    args=("git", "merge-base"), returncode=0
                ),
            ) as git_run,
            mock.patch.object(
                module,
                "_read_commit_workflows",
                side_effect=(base_workflows, head_workflows),
            ) as read_commit_workflows,
            mock.patch.object(module, "profiles_for_workflow") as path_parser,
        ):
            module.verify_workflow_receipts()

        self.assertEqual(
            [
                mock.call(manifest["base_commit"], paths),
                mock.call(migration_head, paths),
            ],
            read_commit_workflows.call_args_list,
        )
        path_parser.assert_not_called()
        self.assertEqual(
            (
                "git",
                "merge-base",
                "--is-ancestor",
                manifest["base_commit"],
                migration_head,
            ),
            git_run.call_args.args[0],
        )
        self.assertTrue(
            set(module.GIT_REPOSITORY_CONTEXT_VARIABLES).isdisjoint(
                git_run.call_args.kwargs["env"]
            )
        )
        self.assertEqual(
            "1", git_run.call_args.kwargs["env"]["GIT_NO_REPLACE_OBJECTS"]
        )
        self.assertEqual(
            module.GIT_OPERATION_TIMEOUT_SECONDS,
            git_run.call_args.kwargs["timeout"],
        )

    def test_migration_ancestry_failures_are_stable_and_bounded(self) -> None:
        cases = (
            (
                module.subprocess.CalledProcessError(1, ("git", "merge-base")),
                "MIGRATION_ANCESTRY_INVALID",
            ),
            (
                module.subprocess.TimeoutExpired(("git", "merge-base"), 30),
                "MIGRATION_GIT_READ_FAILED",
            ),
            (OSError("git unavailable"), "MIGRATION_GIT_READ_FAILED"),
        )
        for error, expected in cases:
            with (
                self.subTest(error=type(error).__name__),
                mock.patch.object(module.subprocess, "run", side_effect=error) as run,
                self.assertRaisesRegex(module.InstallConfigurationError, expected),
            ):
                module._require_migration_ancestry("1" * 40, "2" * 40)
            self.assertEqual(
                module.GIT_OPERATION_TIMEOUT_SECONDS,
                run.call_args.kwargs["timeout"],
            )

    def test_commit_workflow_batch_reader_preserves_blob_boundaries(self) -> None:
        paths = (".github/workflows/a.yml", ".github/workflows/b.yaml")
        blobs = (b"name: a\n\n", b"name: b\nrun: value")
        output = b"".join(
            b"0" * 40
            + b" blob "
            + str(len(blob)).encode("ascii")
            + b"\n"
            + blob
            + b"\n"
            for blob in blobs
        )
        completed = module.subprocess.CompletedProcess(
            args=("git", "cat-file", "--batch"), returncode=0, stdout=output
        )

        ambient_git_context = {
            variable: f"unsafe-{variable.lower()}"
            for variable in module.GIT_REPOSITORY_CONTEXT_VARIABLES
        }
        with (
            mock.patch.dict(os.environ, ambient_git_context),
            mock.patch.object(
                module.subprocess, "run", return_value=completed
            ) as run,
        ):
            self.assertEqual(
                dict(zip(paths, blobs, strict=True)),
                module._read_commit_workflows("1" * 40, paths),
            )

        self.assertEqual(
            (
                "1" * 40
                + ":"
                + paths[0]
                + "\n"
                + "1" * 40
                + ":"
                + paths[1]
                + "\n"
            ).encode("ascii"),
            run.call_args.kwargs["input"],
        )
        self.assertEqual(
            module.GIT_OPERATION_TIMEOUT_SECONDS,
            run.call_args.kwargs["timeout"],
        )
        self.assertTrue(
            set(module.GIT_REPOSITORY_CONTEXT_VARIABLES).isdisjoint(
                run.call_args.kwargs["env"]
            )
        )
        self.assertEqual(
            "1", run.call_args.kwargs["env"]["GIT_NO_REPLACE_OBJECTS"]
        )

    def test_commit_workflow_batch_reader_rejects_missing_blob(self) -> None:
        completed = module.subprocess.CompletedProcess(
            args=("git", "cat-file", "--batch"),
            returncode=0,
            stdout=b"1" * 40 + b":.github/workflows/missing.yml missing\n",
        )
        with (
            mock.patch.object(module.subprocess, "run", return_value=completed),
            self.assertRaisesRegex(
                module.InstallConfigurationError,
                "MIGRATION_GIT_OUTPUT_INVALID",
            ),
        ):
            module._read_commit_workflows(
                "1" * 40, (".github/workflows/missing.yml",)
            )

    def test_lock_validation_rejects_unhashed_and_remote_sources(self) -> None:
        remote = (
            "thing @ https://example.invalid/thing.whl "
            + "\\\n    --hash=sha256:"
            + "a" * 64
            + "\n"
        )
        for content in ("pytest==9.1.1\n", remote):
            with (
                self.subTest(content=content),
                tempfile.TemporaryDirectory() as temp,
            ):
                path = Path(temp) / "unsafe.lock"
                path.write_text(content, encoding="utf-8")
                with self.assertRaises(module.InstallConfigurationError):
                    module.validate_lockfile(path)

    def test_install_executes_argument_vectors_without_a_shell(self) -> None:
        with mock.patch.object(module.subprocess, "run") as run:
            module.install("project-test")
        self.assertEqual(2, run.call_count)
        for call in run.call_args_list:
            self.assertIsInstance(call.args[0], tuple)
            self.assertIs(call.kwargs["shell"], False)
            self.assertIs(call.kwargs["check"], True)
            self.assertEqual(REPO_ROOT, call.kwargs["cwd"])

    def test_workflows_do_not_install_python_dependencies_directly(self) -> None:
        workflows = sorted(
            path
            for pattern in ("*.yml", "*.yaml")
            for path in (REPO_ROOT / ".github/workflows").glob(pattern)
        )
        offenders = [
            workflow.relative_to(REPO_ROOT).as_posix()
            for workflow in workflows
            if "python -m pip install" in workflow.read_text(encoding="utf-8")
        ]
        self.assertEqual([], offenders)

    def test_each_migrated_workflow_selects_one_known_profile(self) -> None:
        counts: dict[str, int] = {}
        geoparquet_workflows: set[str] = set()
        for workflow in sorted((REPO_ROOT / ".github/workflows").glob("*.yml")):
            for profile in module.profiles_for_workflow(workflow):
                counts[profile] = counts.get(profile, 0) + 1
                if profile == "geoparquet-pyarrow-25":
                    geoparquet_workflows.add(workflow.name)
        self.assertGreaterEqual(sum(counts.values()), 388)
        self.assertEqual(1, counts["audit-tool"])
        self.assertEqual(1, counts["all-local-test"])
        self.assertEqual(
            {
                "geoparquet-2-rc-pyarrow-carrier-probe.yml",
                "geoparquet-2-rc-gdal-consumer-probe.yml",
                "geoparquet-gdal-producer-probe.yml",
            },
            geoparquet_workflows,
        )

    def test_workflow_profile_parser_accepts_logging_pipeline(self) -> None:
        with tempfile.TemporaryDirectory(
            prefix=".install-python-profile-",
            dir=REPO_ROOT / ".github/workflows",
        ) as directory:
            workflow = Path(directory) / "profile.yml"
            workflow.write_text(
                "python tools/ci/install_python_ci.py project-test "
                '2>&1 | tee "$RUNNER_TEMP/python-bootstrap.log"\n',
                encoding="utf-8",
            )

            self.assertEqual(
                frozenset({"project-test"}),
                module.profiles_for_workflow(workflow),
            )

    def test_workflow_profile_parser_requires_executable_command_position(self) -> None:
        with tempfile.TemporaryDirectory(
            prefix=".install-python-profile-",
            dir=REPO_ROOT / ".github/workflows",
        ) as directory:
            workflow = Path(directory) / "profile.yml"
            for prefix in ("", "run: ", "- run: "):
                with self.subTest(prefix=prefix):
                    workflow.write_text(
                        f"{prefix}python tools/ci/install_python_ci.py project-test\n",
                        encoding="utf-8",
                    )
                    self.assertEqual(
                        frozenset({"project-test"}),
                        module.profiles_for_workflow(workflow),
                    )

            workflow.write_text(
                "# python tools/ci/install_python_ci.py project-test\n",
                encoding="utf-8",
            )
            self.assertEqual(frozenset(), module.profiles_for_workflow(workflow))

            for prefix in ('run: echo "', "timeout 30 "):
                with self.subTest(rejected_prefix=prefix):
                    workflow.write_text(
                        f"{prefix}python tools/ci/install_python_ci.py project-test\n",
                        encoding="utf-8",
                    )
                    with self.assertRaisesRegex(
                        module.InstallConfigurationError,
                        "WORKFLOW_PROFILE_INVOCATION_INVALID",
                    ):
                        module.profiles_for_workflow(workflow)

    def test_workflow_profile_parser_rejects_unsupported_trailing_tokens(self) -> None:
        with tempfile.TemporaryDirectory(
            prefix=".install-python-profile-",
            dir=REPO_ROOT / ".github/workflows",
        ) as directory:
            workflow = Path(directory) / "profile.yml"
            for invocation in (
                "project-test typo",
                "project-test audit-tool",
                "project-test 2>&1",
                'project-test 2>&1 | tee "$RUNNER_TEMP/python-bootstrap.log" trailing',
                'project-test | tee "$RUNNER_TEMP/python-bootstrap.log"',
            ):
                with self.subTest(invocation=invocation):
                    workflow.write_text(
                        f"python tools/ci/install_python_ci.py {invocation}\n",
                        encoding="utf-8",
                    )
                    with self.assertRaisesRegex(
                        module.InstallConfigurationError,
                        "PROFILE_UNKNOWN",
                    ):
                        module.profiles_for_workflow(workflow)

    def test_workflow_profile_parser_rejects_noncanonical_logging_paths(self) -> None:
        with tempfile.TemporaryDirectory(
            prefix=".install-python-profile-",
            dir=REPO_ROOT / ".github/workflows",
        ) as directory:
            workflow = Path(directory) / "profile.yml"
            for log_path in (
                "../workspace-file",
                "nested/../../workspace-file",
                "./python-bootstrap.log",
                "nested/./python-bootstrap.log",
                "/absolute-looking.log",
                "nested//python-bootstrap.log",
                "nested/",
            ):
                with self.subTest(log_path=log_path):
                    workflow.write_text(
                        "python tools/ci/install_python_ci.py project-test "
                        f'2>&1 | tee "$RUNNER_TEMP/{log_path}"\n',
                        encoding="utf-8",
                    )
                    with self.assertRaisesRegex(
                        module.InstallConfigurationError,
                        "PROFILE_UNKNOWN",
                    ):
                        module.profiles_for_workflow(workflow)

    def test_workflow_profile_parser_rejects_unknown_pipelined_profile(self) -> None:
        with tempfile.TemporaryDirectory(
            prefix=".install-python-profile-",
            dir=REPO_ROOT / ".github/workflows",
        ) as directory:
            workflow = Path(directory) / "profile.yml"
            workflow.write_text(
                "python tools/ci/install_python_ci.py project-tests "
                '2>&1 | tee "$RUNNER_TEMP/python-bootstrap.log"\n',
                encoding="utf-8",
            )

            with self.assertRaisesRegex(
                module.InstallConfigurationError,
                "PROFILE_UNKNOWN",
            ):
                module.profiles_for_workflow(workflow)


if __name__ == "__main__":
    unittest.main()
