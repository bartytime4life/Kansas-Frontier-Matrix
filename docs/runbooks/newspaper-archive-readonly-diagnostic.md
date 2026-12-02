<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/runbooks/newspaper-archive-readonly-diagnostic
title: Bounded read-only newspaper archive diagnostic
type: runbook
version: v0.1
status: draft; synthetic-rehearsal-only
owners:
  - "@bartytime4life — repository review route; operational review pending"
created: 2026-12-02
updated: 2026-12-02
policy_label: repository-facing
current_path: docs/runbooks/newspaper-archive-readonly-diagnostic.md
owning_root: docs/
responsibility: Explain bounded metadata inspection of one explicitly selected local newspaper archive without admission or publication.
truth_posture: CONFIRMED pinned repository schemas and synthetic checks; UNKNOWN owner-machine archive and operational acceptance.
related:
  - tools/local_data/diagnose_newspaper_archive.py
  - tests/local_data/test_newspaper_archive_readonly_diagnostic.py
  - docs/doctrine/directory-rules.md
  - docs/adr/ADR-0029-adopt-directory-governance-standard-v2.md
notes:
  - "A diagnostic result is not source admission, rights clearance, factual proof or release authority."
[/KFM_META_BLOCK_V2] -->

# Bounded read-only newspaper archive diagnostic

`tools/local_data/diagnose_newspaper_archive.py` inspects one explicitly named existing SQLite database. It uses only Python's standard library. It does not fetch data, run feed/rebuild/admission functions, alter schemas, checkpoint WAL, start services, or follow file paths embedded in receipts.

The implementation follows the KFM schemas at `main@491577d0c7a00ddd7db13593ccd8418ba7c3c80b` in [`sql_feeds.py`](../../tools/local_data/sql_feeds.py), [`sql_feed_bulk.py`](../../tools/local_data/sql_feed_bulk.py), [`sql_feed_texts.py`](../../tools/local_data/sql_feed_texts.py), [`sql_feed_heritage.py`](../../tools/local_data/sql_feed_heritage.py) and [`sql_feed_metadata.py`](../../tools/local_data/sql_feed_metadata.py). It has not been run on the owner's archive.

This procedure is for the archive operator who already controls the selected file and its parent directories. It requires Python 3.11 or newer and the existing database, with readable WAL sidecars when applicable. No network access or additional Python packages are required. Review rights and sensitivity before sharing a diagnostic report; counts, dates and recorded digests can still describe an internal collection.

## Run after identifying the existing database path

From the repository root, the default read inspects known table schemas, exact row counts when a query finishes within its budget, recorded source-version counts and up to 100 completed-source receipt summaries:

```bash
python3 -B tools/local_data/diagnose_newspaper_archive.py /absolute/path/to/existing/bulk.sqlite
```

For the optional page-metadata scan:

```bash
python3 -B tools/local_data/diagnose_newspaper_archive.py /absolute/path/to/existing/bulk.sqlite \
  --scan-pages --row-limit 5000 --seconds 10 --query-seconds 2
```

The database path is an explicit operator choice; these examples do not discover it. Repeat separately for an existing observations database if LOC metadata/directory tables are stored there. Do not create or initialize a database to satisfy the diagnostic.

JSON is written only to standard output. If saving the result, redirect it to an explicitly selected file outside the source archive. Exit status `0` means requested checks completed within the declared scope; exit status `2` means HOLD, unavailable archive schema or partial diagnostics. A missing source table or an unavailable requested page scan returns a partial result when another archive table is available. `COMPLETE_WITHIN_DECLARED_SCOPE` can include a deliberately capped sample; examine its `truncated` flag. No result means source admission or scientific acceptance.

## Bounds and source protection

- Opens an existing regular file with SQLite URI `mode=ro`; also sets `query_only=ON`, denies mutation/attach operations through the SQLite authorizer, and uses one read transaction.
- Does not use `immutable=1`, which could hide live WAL content. A database with a WAL header must already have regular `-wal` and `-shm` files. Otherwise it returns HOLD before SQLite opens it, avoiding ordinary sidecar creation. Do not bypass the HOLD by deleting sidecars, changing journal mode or copying only the main database.
- SQLite may maintain coordination locks/read marks in an existing `-shm` file. The diagnostic does not write SQL data, checkpoint the WAL or modify source/receipt files. Avoid running while another process is replacing the database or removing sidecars; preflight is not a lock against external filesystem replacement.
- Stops on a rollback journal rather than attempting recovery.
- Defaults to a 10-second query-work budget, 2 seconds per query and a 250-ms lock wait. Bounds can increase only to 60 seconds overall, 10 seconds per query and 50,000 scanned page rows. Progress handlers interrupt expensive SQLite work; partial results remain explicitly partial.
- Uses memory for SQLite temporary work. No extension loading, directory walks, raw source hashing, external reads or network requests occur.
- Never returns OCR, source paths, URLs with possible credentials, receipt bodies or unrecognized free-text metadata. Source digests are recorded identities, not new verification of retained bytes.

## Interpretation

The default reads metadata only. `--scan-pages` adds the first bounded group of `page_rowid` values and reports canonical page identities, title/issue/date distributions, duplicate identities, nonpositive stored character counts and gaps between observed sequence numbers. It never selects the OCR column. Dates must be real calendar dates written as `YYYY-MM-DD`; compact and week-date forms count as invalid metadata instead of being silently normalized.

The page sample is an operational diagnostic, not a representative historical cohort. All sample metrics identify their limited scope and whether the entire page table was examined. A sequence gap can reflect the sample boundary, supplements, missing digitization, missing OCR or a metadata problem. A long interval between issue dates does not establish nonpublication. True missing-issue assessment needs complete, versioned issue inventories and publishing schedules.

Receipt checks compare bounded JSON identity fields already inside SQLite. They do not read receipt files or raw artifacts. `complete` is a recorded load state; `RECORDED_IDENTITY_FIELDS_CONSISTENT` is an internal metadata check. Neither proves a retained file exists, its hash still matches, a source is admitted, a rights decision is valid, or public release is allowed. These remain `UNKNOWN` or `NOT_RUN`.

The installed repository revision, public deployment, source freshness and full retained-evidence chain remain separate checks. No current owner-machine result is claimed.

## Synthetic acceptance

Run from the repository root:

```bash
python3 -B -m unittest discover -s tests/local_data -p 'test_newspaper_archive_readonly_diagnostic.py' -v
```

Tests create their own temporary fixtures only. They cover unchanged source bytes/rows, no new source-directory files, live WAL visibility with unchanged main/WAL bytes, missing-sidecar HOLD, missing-file no-create behavior, absent or incomplete schemas, canonical date validation, capped page scans, content/path redaction, mutation denial and a progress-budget interruption. Physical owner-machine I/O, large-archive runtime and concurrent live ingestion remain unverified.

## Correction and review

On HOLD or partial results, stop and preserve the report; ask the archive operator to resolve the stated input or schema condition. Do not repair, migrate, recover or re-ingest through this diagnostic. Removing the diagnostic code or reverting its repository commit restores the prior tooling; there are no diagnostic-created database changes to roll back. A saved report is a derived diagnostic and can be withdrawn if its schema assumptions become stale.

Review this procedure when the five schema owners, SQLite behavior, source IDs, receipt format or read-only guarantees change. The [`tools/local_data` boundary](../../tools/local_data/README.md), [`tests/local_data` boundary](../../tests/local_data/README.md), [runbook contract](README.md) and accepted [Directory Rules](../doctrine/directory-rules.md) govern placement. Human review remains pending; synthetic results do not establish production suitability or authorize source admission or publication.
