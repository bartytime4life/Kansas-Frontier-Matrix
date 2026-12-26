<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/tests-local-data-readme
title: Local PC readiness and data capture tests
type: readme
version: v1
status: implementation-candidate
owners: ["@bartytime4life"]
created: 2026-09-17
updated: 2026-09-17
policy_label: public
owning_root: tests/
responsibility: Record the local readiness and quarantine capture test boundary.
truth_posture: Branch-local deterministic tests; production and native-host acceptance are not established.
[/KFM_META_BLOCK_V2] -->

# Local PC readiness and data capture tests

This existing `tests/` responsibility root owns executable regressions for
`tools/local_data/`, including its bounded local-byte capture helper
`file_io.py`. Tests use temporary external stores and synthetic
opaque payloads; nothing is downloaded or promoted.

```bash
python3 -m pytest -q tests/local_data
```

Coverage includes manifest shape, explicit-file selection, checksums, resource
limits, path/symlink rejection, storage corruption, interruption and retry,
no-overwrite commit, immutable capture revisions, multi-source backup restore,
read-only doctor output and independent boundary regressions. Manifest-operation
tests cover bounded batch combination, conflicts, deterministic update reports,
ambiguous-version denial, omitted-history preservation and metadata-only reads.
Tests do not prove
network acquisition, source admission, map rendering integration or native
Windows ACL/crash behavior. The operator tools use the Python standard library;
these tests additionally use the repository's declared test dependencies.

## County comparison rehearsal regressions

`test_county_comparison_rehearsal.py` covers the synthetic-only comparison tool:
exact context matching, missing versus zero, distinct uncertainty types,
conflicting values, shared origins, revocation, unresolved declarations,
order invariance, non-mutation and a deterministic no-input demo CLI. All
results remain held. No assertion proves real source independence, scientific
agreement, evidence resolution, permissions or public fitness.

```bash
python3 -m unittest discover -s tests/local_data -p test_county_comparison_rehearsal.py -v
```

## Photo/PDF studio regressions

`test_intake_studio.py` uses synthetic extraction for portable core checks. Set
`KFM_INTAKE_NATIVE_TESTS=1` with the Linux sandbox, Pillow, Poppler and private OCR
runtime installed to exercise actual extraction. See the [studio runbook](../../docs/runbooks/local-intake-studio.md#validation-and-rollback).
Skipped native cases are not successful OCR evidence; camera and public-site
acceptance remain separate.

`test_intake_studio_integrity.py` covers original-byte corruption at reuse,
download and export, plus safe refusal to reuse older running code. Its loopback
case runs separately from the strict no-network target.
