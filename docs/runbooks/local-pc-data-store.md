<!-- [KFM_META_BLOCK_V2]
doc_id: kfm://doc/runbooks/local-pc-data-store
title: Prepare a local PC and maintain its data store
type: runbook
version: v0.6
status: repository-integrated; private offline quarantine only
owners: ["@bartytime4life"]
created: 2026-09-17
updated: 2026-12-19
policy_label: public-documentation
owning_root: docs/
responsibility: Guide private local setup, offline quarantine capture, verification, backup, and update without granting downstream authority.
truth_posture: CONFIRMED main@bb08d3e9b9 source and exact-schema policy receipt; independent implementation and native-host acceptance need verification.
notes: ["Directory Rules ADR-0029 and the bounded owner decision in issue #4613 apply. No source admission, release, deployment, or publication authority."]
[/KFM_META_BLOCK_V2] -->

<!-- kfm-showcase:start -->
<p align="center">
  <a href="../../README.md#see-it-in-action"><picture><source media="(prefers-color-scheme: dark)" srcset="../brand/readme/kfm-banner-local-data-store-dark.svg" /><img src="../brand/readme/kfm-banner-local-data-store.svg" alt="Runbook banner: your files, kept private and verifiable." width="100%" /></picture></a>
</p>
<!-- kfm-showcase:end -->

# Prepare a local PC and maintain its data store

**Before changing an installation**, follow the [capture module check](../installation.md#start-the-private-studio-on-linux). Keep the working copy until the replacement passes a disposable capture and receipt check.

## Unpack a disposable Dev kit and reclaim the ZIP space

Use the Linux helper for replaceable KFM software downloads only. Keep provider
originals, source ZIPs, manifests, receipts, backups and registered intake files
outside this inbox. Existing retention policy still applies. This workflow
leaves native review, HOLD and signed release gates unchanged.

From a reviewed checkout on the HDD, as the ordinary Dev account, check the
mount and the Python and Node versions. The helper requires Python 3.10+ with
standard-library ZIP support. The December 16 grain lab uses Node 22+.
Confirm the expected HDD identity and free space before saving a download.

```sh
findmnt --mountpoint /run/media/user/DATA14TB -o SOURCE,TARGET,LABEL,UUID,AVAIL
python3 --version
python3 -B -c 'import zipfile, zlib'
node --version
```

On first use, run the following command with an empty inbox to create the
private directories. On later runs this same command processes the newest
completed matching download by modification time, breaking ties by filename.
The helper checks the mount against the DATA14TB label and rejects the root
device before creating directories. Stop on a mismatch. Never use sudo.

```sh
python3 -IB tools/local_data/dev_kit_zip.py --apply
```

Save the disposable ZIP directly into
`/run/media/user/DATA14TB/KFM-disposable-kits/incoming/` on the HDD.
Finish downloads under a temporary suffix such as .part and rename to
KFM-*.zip only after closing the file. Keep this inbox private and give the
helper exclusive access while processing. Avoid syncing or replacing files
during cleanup. The directory lock serializes cooperating helper runs.

Preview first, then run once per completed download. To automate, the existing
download wrapper can invoke the second command after successful close and
rename. No watcher or timer is installed by this change.

```sh
python3 -IB tools/local_data/dev_kit_zip.py
python3 -IB tools/local_data/dev_kit_zip.py --apply
```

The default trusted SHA-256 is for KFM-Grain-Evidence-Extension.zip from
December 16. For a later disposable kit supply both `--file KFM-example.zip`
and `--sha256 "$trusted_digest"` on both calls using a digest independently
obtained from the approved release. Never approve a ZIP by computing its
own expected value. A newer unknown ZIP blocks automatic selection. Explicit
selection lets you process an older approved kit without touching the newer one.

The plan shows compressed input identity, expanded bytes, file count and
destination. Apply stages on the same HDD, keeps a 2 GiB free-space reserve,
and limits input to 1 GiB, output to 4 GiB, 10,000 entries and 300-fold
expansion per file. It rejects unsafe paths, links and encrypted members.
Every file is rechecked against its ZIP member before unlinking the selected
outer ZIP. Nested archives remain intact. The JSON removedBytes field gives
logical bytes removed. Check actual free space with findmnt. Extracted editions
still occupy space and need separate retention review.

For the grain kit, run these checks from a fresh shell after successful cleanup.
The kit is self-contained and requires no package installation or compile step.
The helper never executes downloaded code.

```sh
(
  set -eu
  root=/run/media/user/DATA14TB/KFM-disposable-kits
  digest=1413c7651e79c1dc3321538f643235b3683d61f61a3ce19a4e2185ee3eb60637
  cd "$root/$digest/KFM-Grain-Evidence-Extension"
  sha256sum --check SHA256SUMS
  node run-tests.mjs
)
```

Expect 11 original outcomes and 32 extension tests. Open
KFM-Grain-Comparison.html locally. These checks exercise fictional inputs.
Application tests occur after archive verification and cleanup. If they fail,
keep HOLD and retain the extracted directory for review. The original kit
can be downloaded again using the same trusted digest.

On a verification failure preserve the ZIP and inspect the error. A retry
rechecks existing files in the digest directory without overwriting them.
Resolve changed output manually. After a hard shutdown inspect any .stage-
directories on the HDD and confirm the worker is idle before manual cleanup.
A failure syncing the inbox after unlink can leave the ZIP already removed.
No automated pruning of earlier editions, shared downloads or intake is provided.


## Build a workstation like Dev

Use this sequence for a second Linux machine or a rebuild. A fresh checkout can
exercise capture and private Studio locally. An unattended SQL host also needs
a verified deployment kit, private storage bindings, service definitions and
site pairing. Keep a replacement offline from the production queue until the
operator has verified it and planned cutover. Two machines polling the same
queue can return different editions.

Before the first test, [bind storage by role](#bind-storage-by-role). For
private collection, scheduling and recovery, see [workstation operations](#7-run-private-history-and-backups-on-a-second-pc).

### 1. Prove a clean checkout

Start with [the checkout instructions](#download-the-code-and-check-the-pc).
Use Git, Bash and Python 3.11 or newer. Run this whole block from the repository
root as the intended service user. It creates a private disposable store under
the system temporary directory. Keep it outside every checkout.

```bash
(
  set -eu
  umask 077
  git rev-parse HEAD
  python3 tools/local_data/doctor.py
  python3 -m py_compile tools/local_data/manage.py
  scratch=$(mktemp -d)
  export KFM_DATA_ROOT="$scratch/store"
  printf 'Fixture store %s\n' "$KFM_DATA_ROOT"
  manifest=configs/examples/local-data-manifest.json
  downloads=fixtures/source/local_data
  python3 tools/local_data/manage.py init
  python3 tools/local_data/manage.py plan --manifest "$manifest" --downloads "$downloads"
  python3 tools/local_data/manage.py sync --manifest "$manifest" --downloads "$downloads"
  python3 tools/local_data/manage.py verify --manifest "$manifest"
  python3 tools/local_data/manage.py sync --manifest "$manifest" --downloads "$downloads"
)
```

Require a successful verification and reuse on the second sync. Inspect the
receipt under the printed root. The subshell leaves the parent environment
unchanged. Remove only this disposable directory after inspection. A failed
check stops commissioning. Preserve the last working installation.

### 2. Prepare storage and recovery

- Keep the checkout, pinned runtime, primary data volume and independent
  backup distinct. Size for retained editions, SQLite journals and temporary
  files, plus space for an actual restore. Dev's disk sizes are examples.
- Mount the data and backup volumes by stable identity. Record their expected
  UUIDs and store markers privately. Run `findmnt --target "$KFM_DATA_ROOT"`
  and `df -h "$KFM_DATA_ROOT"` against the intended existing mount before
  initialization. Stop on a missing volume, unexpected device or root-disk
  fallback. Verify the backup independently.
- Follow [storage initialization](#initialize-storage-outside-git) with your
  own absolute path. Keep working data, Library and Studio state separate.
  Bind each SQL job's temporary directory to a verified writable location
  with sufficient capacity. Check the effective service environment locally.
- Rehearse [SQL backup and restore](sql-feeds.md#backup) into an isolated
  destination. Match the snapshot digest and restore receipt and run the
  prescribed database checks. A stored snapshot alone is insufficient.
  Avoid overlapping bulk validation, file backup and Qwen review.

### 3. Connect private Studio and Qwen

Follow [first-owner setup](private-studio-accounts-recovery.md) and the
[Studio guide](local-intake-studio.md). From the checkout run
`./tools/local_data/intake_studio/start-local.sh` and open
`http://127.0.0.1:8776/studio`. Check workspace bindings with
`./tools/local_data/intake_studio/studio-admin.sh workspace show`. Use a
disposable workspace for the first review. Keep the Library read-only.

For local review, start Ollama on loopback. Check `ollama list`, inspect the
full digest in `curl -fsS http://127.0.0.1:11434/api/tags`, then pin the
qualified model name and digest using [Qwen configuration](local-qwen-acceptance.md#local-model-configuration).
Use `ollama ps` during a small synthetic review to check memory placement.
Dev recorded `qwen3.5:9b-q4_K_M` in a December 14 run. Requalify on the
target hardware. Require a saved review receipt, correct attribution and a
held case that stays held before enabling [bounded automation](local-qwen-intake-automation.md).
Set batch, run-time and concurrency limits. Qwen can draft reviews. Separate
rights, sensitivity, evidence and release checks still apply.

### 4. Commission the scheduled pipeline

The [SQL installation notes](sql-feeds.md#install-and-run) distinguish an
existing pinned deployment from a fresh installation. The original SQL and
relay install scripts named in older notes were absent on the inspected Dev
workspace on December 14. **Stop at private operation if the deployment kit
is unavailable.** Do not treat an update helper as a clean-machine installer.

1. Inventory the source revision, pinned release manifests and file hashes,
   runtime versions, user units and overrides, mount guards, timer calendars,
   SQL bindings and shared lock path. Rebuild or restore these from reviewed
   deployment material. Recreate machine-specific paths and credentials
   privately. Keep timers disabled while validating. A Git pull alone does
   not update a pinned launcher.
2. Check the service account can read the code and write only its intended
   data, run and temporary directories. Verify user services can run after
   logout and reboot. Confirm the clock and timer time zones. Inspect units
   and overrides locally without copying secret-bearing output into issues.
3. Test one approved capture through quarantine, registration, review and
   SQL load. Confirm the input receipt, hash, row count and observation period.
   Verify lock contention defers work without concurrent writers. Then enable
   the reviewed timers in stages and observe an unattended cycle.
4. Check the installed schedule. Dev's December 14 overrides specified intake
   analysis at 00:10, 06:10, 12:10 and 18:10 Central, hourly capture SQL at
   minute 25 with jitter, and bulk backup at 05:15 Central. Inspect the
   target machine before reusing those times.

```bash
timedatectl status
systemctl --user list-timers --all 'kfm-*'
systemctl --user --failed
systemctl --user show kfm-sql-feed@captures.service -p Result -p ExecMainStatus
journalctl --user -u kfm-intake-analyze.service -u kfm-sql-feed@captures.service --since '3 hours ago' --no-pager
```

### 5. Verify the website connection

Use the [hosted pipeline guide](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/a0-hosted-ai-web-20261017/docs/second-pc-pipeline.md)
and [SQL relay settings](https://github.com/bartytime4life/Kansas-Frontier-Matrix/blob/a0-hosted-ai-web-20261017/docs/local-data-relay.md#site-settings)
from the hosted branch. Record the hosted revision separately. Test its
readers with `node --test tests/local-data*.test.mjs` from that checkout
using a qualified Node runtime with SQLite support.

Bind the gateway to the intended observations and bulk SQLite files and
the TIGER and NWM GeoPackages. Configure distinct gateway and worker
credentials on the paired systems. The worker polls the exact approved
HTTPS origin outbound. For the existing site use the apex hostname below.
This arrangement needs no new CNAME or inbound PC ports. Never expose
SQLite, Studio, Ollama, raw stores or private review records to browsers.

```bash
origin=https://kansasfrontiermatrix.com
curl -fsS "$origin/api/local-data"
curl -fsS "$origin/api/local-data/usgs-streamflow-sites?limit=2"
curl -fsS "$origin/api/local-data/usgs-streamflow?site=USGS-06891080&parameter=00060&limit=4"
```

A public response can come from the existing worker or a cache. Correlate
a fresh request with the target gateway's journal. Check dataset identity,
cache state, source ID, file ID and UTC capture bucket. For a station with
data compare the observation ID, time, value and unit with local SQL. For
recovered collections compare each table against its own file receipt.
Record a successful check and a safe failure before switching traffic.

### 6. Recover a missed hour

For `INTAKE_BUSY`, inspect the intake and SQL journals together. Preserve the
quarantine payloads and receipts. Let the writer finish. Never delete the
lock or force two writers. After the next successful import, check **each
missing UTC bucket**. Against the verified observations database, use a
read-only SQLite session and this bounded query for each hourly source.

```sql
SELECT file_id, imported_rows, sha256,
       json_extract(receipt_json, '$.captureBucketAt') AS bucket
FROM kfm_sql_sources
WHERE source_id = 'nws-alerts' AND state = 'complete'
ORDER BY file_id DESC LIMIT 12;
```

Repeat for `usgs-earthquakes` and `usgs-streamflow`. Compare the bucket,
SHA-256 and row count to each retained receipt. Widen the window for longer
gaps. Zero events can be valid. A missing bucket is different. Backfills can
insert an older capture last, so the largest file ID can disagree with the
latest capture time. If the site reports that older edition, flag freshness
even when the HTTP request succeeds. See [feed recovery](sql-feeds.md#diagnose-a-missing-observation).

If acceptance fails, keep the previous worker authoritative, stop the
replacement's timers, restore its last verified launcher and bindings and
retain evidence for diagnosis. Recheck the affected hour and the relay
before cutover. No step here authorizes data promotion or publication.

### 7. Run private history and backups on a second PC

Use the storage checks before step 1 and the operating checks after step 4.
Local acceptance can proceed without website pairing. Keep **HOLD**
and all signed release gates in place. Do not
copy another machine's home directory, volume IDs, credentials or service
environment into Git.

**Evidence boundary, December 19, 2026.** The reference workstation showed
a working private history timer and matching receipt and payload hashes for
all three hourly feeds through the morning check. The bulk restore was still
running. The intake guard, separate restore worker and second hourly retry
were queued changes. Verify each on the target. The names below describe
private deployment components and do not imply that a checkout installs them.

#### Bind storage by role

| Role | Target configuration | Check before enabling timers |
| --- | --- | --- |
| Primary data volume | Bind `KFM_DATA_ROOT` to a private directory on the large data disk. Keep raw captures, quarantine, working databases, archive objects and restore scratch there. | Match the expected mount, filesystem identity and marker. Reject a missing mount, path alias or fallback to the system disk. |
| Independent backup | Use a separate physical device for file backups, SQLite snapshots, bulk chunks, manifests and check receipts. | Verify its identity and free space independently. A second directory or partition on the primary disk cannot protect against device loss. |
| Runtime and scheduler | Pin the reviewed code, dependencies and unit definitions. Use one unprivileged service account, private permissions and a shared pipeline lock path for participating writers. | Check the effective launcher, working directory, temporary paths and drop-ins. Confirm both volumes are mounted before any linked units run. |

For the reference disk policy, bind `TMPDIR` and `SQLITE_TMPDIR` to verified
primary-volume scratch before running the disposable example in step 1 or
starting a worker. Check each service separately. Reserve at least the size
of a reconstructed database plus the configured free-space margin. Keep
independent snapshot staging on the backup device where the native tool
requires it. Stop on an identity mismatch. Never create a missing mount
directory as a workaround.

#### Keep collection independent of SQL and review

The private collector uses `data/work/private-daily-history-v1/` relative to
the data root. Its context snapshots stay in WORK. They do not enter SQL,
the catalog or a release automatically. Configure the reviewed adapter set
and verify the actual runtime versions before scheduling it. The reference
history kit requires Python 3.11+ and Node 22+.

| Schedule | Context feeds | Acceptance |
| --- | --- | --- |
| Hourly | USGS streamflow, NWS alerts, USGS earthquakes | One intact ready or explicitly empty capture per due UTC hour for each feed. |
| Daily | Census counties, NOAA HMS smoke, NASA GIBS fire points, NIFC fire reports, Raspberry Shake stations, FEMA declarations | One intact ready or explicitly empty capture per feed per Central calendar day. Keep incomplete results visible. |

- Schedule the first pass at minute 11 UTC. If the retry upgrade is present,
  minute 41 is another opportunity for a failed or partial hour. Respect
  rate limits and skip completed slots. Inspect the loaded timer calendar.
- Group receipts under `days/<local-date>/<feed>/` using `America/Chicago`.
  Compare hourly slots in UTC so the repeated fall hour stays distinct.
  Expect 23, 24 or 25 hours on a completed local day. Exclude future slots
  and identify gaps that predate installation.
- Check the receipt digest in its filename and the payload SHA-256 under
  `objects/<first-two-hex-digits>/<sha256>`. Compare feed, time, byte size,
  feature count, truncation and state. For the original receipt shape only,
  read a missing truncation flag from the verified payload in memory.
  Preserve both original files.
- Inspect `latest.json`, `history.html` and dated `reports/` locally. Check
  report time and adapter identity. Keep attempt time distinct from source
  date. Preserve partial responses, withheld FEMA rows and earlier satellite
  editions with their limitations. Never substitute a later observation for
  a missed hour. Use [hourly reconciliation](#6-recover-a-missed-hour) to
  prove SQL coverage separately.

#### Diagnose contention before retrying imports

Run these read-only checks as the service user. Inspect the output locally
and redact paths and identifiers before sharing. Optional units may be absent.

```bash
systemctl --user list-timers --all --no-pager 'kfm-*'
systemctl --user show kfm-intake-analyze.service --no-pager \
  -p ActiveState -p MainPID -p Before -p After -p ExecCondition -p TimeoutStartUSec
systemctl --user list-units --state=activating,running --no-pager 'kfm-*'
lslocks -o PID,COMMAND,TYPE,MODE,PATH
journalctl --user --no-pager --since '6 hours ago' -n 60 \
  -u kfm-intake-analyze.service -u kfm-bulk-snapshot.service \
  -u kfm-files-backup.service -u kfm-private-daily-history.service
```

The reference launcher holds `pipeline.lock` around the entire analyzer.
The analyzer also holds `.intake.lock`. It reuses eligible profiles and
commits every 50 discoveries. Those commits do not release the outer lock.
`--max-files` is a safety ceiling. Lowering it can fail discovery before the
final reconciliation of missing items.

1. For `PIPELINE_LOCK_BUSY`, match the owner PID to its unit and compare
   successive progress messages. Distinguish time waiting in a start
   condition from time scanning. Backup locks such as `.jobs.lock` and
   `.snapshot.lock` have different owners and scope. Never remove a live lock.
2. Keep existing SQL ordering and Qwen idle checks. On a replacement host,
   stagger full scans away from backups and imports. If deploying the
   proposed guard, check for busy jobs before and after those conditions.
   Verify both a deferral and a later completed scan. Repeated deferrals
   require a new maintenance window. A start check cannot yield a running scan.
3. After contention clears, reconcile missed buckets and retry only eligible
   imports one at a time through the reviewed launcher. Check for existing
   source identities and digests before writing. Confirm transaction outcome,
   row counts, observation times and receipts. Track provider errors and
   unknown schedules separately. A successful archive does not prove a load.

#### Accept a backup and a restore separately

Follow the [native SQL backup procedure](sql-feeds.md#backup). The reference
schedule starts observations at 02:30, files at 04:00 and bulk at 05:15
Central. These are start times. Measure overlap, lock waits and completion
before adopting them. Include the private history tree in the file backup
scope and recover a sample receipt and object together.

- **Snapshot evidence.** Record the completed job, latest retained manifest,
  snapshot name, bytes and SHA-256. An active timer or an in-progress
  oneshot with `Result=success` is insufficient.
- **Restore evidence.** Rebuild an isolated copy, verify chunks and the whole
  digest, run the prescribed SQLite checks, compare counts and recheck older
  retained chunks. Match the check receipt to the exact manifest, validation
  volume, check level, time and result. An older successful receipt covers
  only its own snapshot. Require the full integrity check before adoption.
- **Optional split worker.** If commissioned, verify the effective snapshot
  command and separate restore timer. Retain the in-flight manifest through
  rotation. Allow overlap only during isolated read-only verification.
  Reacquire the store lock and revalidate identities before issuing a receipt.
  Keep failed checks pending. Size the cache from available RAM and verify
  memory limits locally. Treat elapsed time and I/O as activity, never as
  a completion percentage.

**Cutover and rollback.** Observe a full local day and an unattended backup
and restore cycle. Record gaps, duplicate checks, a held Qwen review and
successful recovery in private evidence. On failure, leave the previous
worker authoritative. Let active writers and backups finish, disable only
the replacement schedules, restore the saved unit bindings and pinned
runtime, then recheck timers, pending checks and receipts. Preserve the
archive and unresolved work. Publication still requires separate approval.

## Recorded Dev workstation, October 23, 2026

This historical inventory describes the October installation. Desktop launchers
and helper commands below require separately installed host components.

The owner’s PC had imported the verified `KFM-data/data` collection from
the test PC. The preserved archive stays on the large HDD; a derived searchable
index runs from the spare SSD. The test PC has no production service or backup
role. New captures and review work use a separate private `KFM-pipeline` store.

Open **KFM Data Library** from the application menu to browse the imported
catalog, filter by domain/format/geography/time, inspect provenance and pending
review holds, and find each file's local path. Catalog-only mode uses an immutable
SQLite snapshot and rejects analysis, apply and preview writes. Exact-hash-bound
prepared water/map packages retain their private review interface.

Open **KFM Working Data** for new bounded USGS/NWS captures and ordinary local
intake analysis. Use `kfm-data status`, `kfm-data refresh` or `kfm-data backup` in a
new terminal. `kfm-data library` and `kfm-data intake` print current private
connection links if a browser needs reconnecting after a service restart.
The command is installed at `~/.local/bin/kfm-data` and also exists at
`/home/user/Documents/ChatGPT/Kansas-Frontier-Matrix/kfm-data` (the PC's host
name is `dev`; its account is `user`, read back on 2026-11-22).

Local user timers check hourly source slots every five minutes, analyze new
captures hourly, back up the working store nightly, and perform a monthly restore
test. Actual acquisition, repeated backup verification and restoration have been
exercised. UUID boot mounts and user lingering are configured. The backup SSD
covers the new working store; a full-size independent backup of the preserved
archive remains outstanding. Existing source copies must be retained.
The working backup runs at 02:30 America/Chicago each night; the restore test
runs at 03:30 on the first day of each month. Boot configuration has been read
back successfully; a reboot has not yet been exercised. A private dated setup
receipt is saved at the workspace's `pc-pipeline-data/setup-state.json`.
GoDaddy SQL/FTP publication remains separately gated and unpaired; local setup
does not approve imported data for public release or factual evidence.

<!-- kfm-showcase:start -->
<p>
  <a href="#prepare-a-local-pc-and-maintain-its-data-store"><img src="https://img.shields.io/badge/runbook-local%20data%20store-8e5a2a?style=flat-square" alt="runbook page" /></a>
  <a href="#prepare-a-local-pc-and-maintain-its-data-store"><img src="https://img.shields.io/badge/read-~12%20min-6b6b6b?style=flat-square" alt="About 12 minutes to read" /></a>
  <a href="../../README.md"><img src="https://img.shields.io/badge/%E2%86%A9-project%20home-0b1f3a?style=flat-square" alt="Back to the project home" /></a>
  <a href="../../README.md#take-the-tour"><img src="https://img.shields.io/badge/tour-10%20workspaces-2f6f4e?style=flat-square" alt="Take the Explorer tour" /></a>
</p>
<!-- kfm-showcase:end -->

This workflow prepares an Ubuntu/Linux checkout and a private external data
store for already downloaded maps, photos, documents, archives, and other files.
The local tools require Python 3.11 or newer and use only its standard library.
They perform offline quarantine capture and integrity checks. This is not a
complete offline Explorer installation or a production source-admission service.

<!-- kfm-showcase:start -->
<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../brand/readme/kfm-local-store-flow-dark.svg" /><img src="../brand/readme/kfm-local-store-flow.svg" alt="Local data workflow: doctor, init, describe, plan, sync and verify move downloaded files into a private quarantine store outside the Git checkout." width="100%" /></picture>
</p>

<sub>Illustration, not a data product — this page's text is authoritative. See <a href="../brand/readme/README.md">README artwork</a>.</sub>
<!-- kfm-showcase:end -->

## Download the code and check the PC

For a new checkout:

```bash
mkdir -p "$HOME/Projects"
git clone --branch main https://github.com/bartytime4life/Kansas-Frontier-Matrix.git \
  "$HOME/Projects/Kansas-Frontier-Matrix"
cd "$HOME/Projects/Kansas-Frontier-Matrix"
python3 tools/local_data/doctor.py
```

The quarantine-capture implementation is integrated into `main` in the repository
snapshot checked at `bb08d3e9b9` (2026-09-24). For an existing checkout, inspect
`git status` before updating and preserve any local changes. A GitHub source ZIP
also works: extract the whole archive and run the same doctor from its root. A Python
wheel alone does not contain the repository tools, apps, or datasets.

The doctor's JSON reports essential interpreter/source checks and optional tool
locations. It does not install software, start services, access the network, or
claim that JavaScript dependencies or your storage are ready. Windows users can
use these Linux commands inside WSL; native Windows and WSL acceptance have not
been established by the Linux tests.

## Keep the Site and reference material separate

The standalone Kansas Frontier Matrix Explorer Site has its own source and
hosting identity. Keep a newly extracted Site source in a separate, empty
directory such as `~/Projects/KFM-Explorer-Site-v74`; do not unpack it over
this KFM checkout. Its `.openai/hosting.json` identifies the existing Site,
but the checkout does not contain hosted D1/R2 content, browser-local
workspaces, or credentials. At the 2026-09-25 readback, owner-private Site
version 74 used source commit `99bf1af2deea0ef343807db96a432dbfeb2ae7a6`.
That is a dated Site checkpoint, not a KFM release or repository source.

The Site source provides `node scripts/prepare-local-pc.mjs --apply` (Node.js
22.13 or newer). Run it **from the separate Site source checkout** to prepare
private `~/Downloads/KFM`, `~/KFM-references`, and
`~/KFM-site-recovery` folders. Inspect with the same command without
`--apply` first. It checks destination symlinks and permissions and does
not scan or move existing files. This KFM checkout's
`tools/local_data/manage.py init` separately owns `~/KFM-data`.

Keep books, research reports, and architecture PDFs under
`~/KFM-references` with original title, edition, publisher, rights, and
acquisition notes. Put actual provider maps, imagery, observations, or scans
in source-first subdirectories under `~/Downloads/KFM` for explicit
manifest review and quarantine capture below. File extension does not decide
whether a PDF is a study reference or source data. Neither folder is a Site
asset or a release decision; never copy either into the Site's public
directory. Preserve source archives and recovery manifests outside both Git
trees.

## Initialize storage outside Git

```bash
export KFM_DATA_ROOT="$HOME/KFM-data"
python3 tools/local_data/manage.py init
```

Choose an operator-controlled disk with enough free space. `--root /absolute/path`
overrides `KFM_DATA_ROOT`. The tools do not automatically load `.env`. Export the
variable again in new terminals or add that export to your own shell setup.
Do not point the root at a web directory, shared writable directory, or the Git
checkout. The tool rejects a root inside the checkout and unsafe path components.

All paths below are relative to `KFM_DATA_ROOT`:

| Physical path | Purpose and write boundary |
|---|---|
| `data/quarantine/<source_id>/objects/sha256/<digest>/payload` | Exact captured bytes; shared by captures from the same source with the same digest. |
| `data/quarantine/<source_id>/runs/<run_id>/manifest.json` | Immutable manifest snapshot for that source and run. |
| `data/quarantine/<source_id>/versions/<dataset_id>/<version>/` | Immutable per-file capture revision bindings; not a source registry. |
| `data/receipts/ingest/local-upload/<run_id>/manifest.json` | Complete canonical multi-source input; use this manifest for backup replay and verification. |
| `data/receipts/ingest/local-upload/<source_id>/<run_id>/ingest-receipt.json` | Local capture process record in the existing IngestReceipt shape. |
| `data/raw/`, `data/work/`, `data/processed/` | Prepared lifecycle destinations; this importer does not promote files into them. |
| `data/catalog/`, `data/triplets/`, `data/proofs/`, `data/registry/`, `data/published/` | Prepared logical destinations for later governed consumers. Empty directories grant no authority. |

Maps, photos, and PDFs use the same source-first capture store. Their original
paths and media types remain in the manifest. Opaque `payload` filenames prevent
file extensions from implying safe execution or parsing. Never serve this whole
store with an HTTP file server or copy it into an app's public assets.

## Try one small synthetic capture

This example deliberately uses a 24-byte test file, not Kansas data. It proves
the local workflow before you point it at real downloads.

```bash
python3 tools/local_data/manage.py plan \
  --manifest configs/examples/local-data-manifest.json \
  --downloads fixtures/source/local_data
python3 tools/local_data/manage.py sync \
  --manifest configs/examples/local-data-manifest.json \
  --downloads fixtures/source/local_data
python3 tools/local_data/manage.py verify \
  --manifest configs/examples/local-data-manifest.json
```

`plan` is read-only. `sync` writes only selected, verified quarantine objects and
their metadata/receipts. `verify` checks those stored objects without needing the
downloads directory. Repeat `sync` with the same input to confirm reuse. A
nonzero exit means the operation failed; inspect its JSON reason before retrying.

## Add downloaded maps, pictures, and documents

For a guided photo/PDF preview and OCR review before capture, use the
[Local Intake Studio](local-intake-studio.md). Its held exports preserve originals
and review history; they are not capture manifests or admitted sources. Continue
with the explicit manifest workflow below after reviewing provenance and rights.


Download only files you are entitled to possess using the provider's reviewed
download method, or copy your existing Drive/archive downloads to a private
directory such as `$HOME/Downloads/KFM`. The importer never signs in to a service,
follows a source URL, downloads a remote file, recursively crawls a folder,
extracts a ZIP, or executes imported content.

Use `python3 tools/local_data/manage.py describe --help` to make a one-file
manifest from an explicitly selected local file. The command computes size and
SHA-256, records the supplied source/dataset/version/reference/media metadata,
and leaves rights and sensitivity unknown. Save its JSON in ignored
`configs/local/` or another private location. Review those assertions before
capture. Select every file explicitly; do not use a directory glob as an
implicit import list.

For example, replace the names below with one real downloaded file and its
provider reference. The output file must be a new private manifest:

```bash
if (
  umask 077
  set -C
  python3 tools/local_data/manage.py describe \
    --downloads "$HOME/Downloads/KFM" --file "maps/county-map.tif" \
    --source-id my-provider --dataset-id county-map --domain geology \
    --version capture-v1 --source-uri "file-ref:provider-download-record" \
    --media-type image/tiff > configs/local/county-map-v1.json
); then
  printf 'Manifest saved; review it before capture.\n'
else
  printf 'Manifest creation failed; do not use the output.\n' >&2
fi
```

Without `--captured-at`, `describe` records its current execution time. Supply
the original download time explicitly when known. Check the command's exit
status; error output is not a usable manifest. The example checks the status,
uses private permissions, and refuses to overwrite an existing output file.
A shell redirection may still leave an empty or incomplete new file on failure;
inspect it and select a new output path before retrying. Keep older manifests intact.

For several explicitly described files, use `combine` with two or more repeated
`--manifest` options. It validates every input and the combined manifest, then
writes canonical JSON to standard output. It does not silently deduplicate
conflicting or repeated item identities. All inputs must describe paths relative
to the same downloads root; separate roots require separate capture batches.
The aggregate input limit is 4 MiB, and the resulting manifest must also fit the
normal item, file-size, and batch-size limits.

After separately creating and reviewing the second manifest in this example:

```bash
if (
  umask 077
  set -C
  python3 tools/local_data/manage.py combine \
    --manifest configs/local/county-map-v1.json \
    --manifest configs/local/site-photo-v1.json \
    > configs/local/my-downloads.json
); then
  printf 'Combined manifest saved; review it before plan and sync.\n'
else
  printf 'Combine failed; do not use the output.\n' >&2
fi
```

Use a new private output path and proceed only after the command succeeds.
`combine` reads manifest metadata; the later `plan` and `sync` check the selected
downloaded bytes against those declarations.

The [manifest contract](../../contracts/source/local_data_manifest.md) explains
every field. Keep stable provider and dataset IDs. Keep license/rights evidence
and original download time; `captured_at` is not the map's historical date or a
sensor observation timestamp. A locally computed digest establishes byte identity
only. Compare against independently obtained provider checksums when available.
Signed URLs, credentials, personal paths, and private identifiers must stay out
of Git. Unknown rights or sensitivity never become public by default.

For a private manifest saved as `configs/local/my-downloads.json`:

```bash
python3 tools/local_data/manage.py plan \
  --manifest configs/local/my-downloads.json --downloads "$HOME/Downloads/KFM"
python3 tools/local_data/manage.py sync \
  --manifest configs/local/my-downloads.json --downloads "$HOME/Downloads/KFM"
python3 tools/local_data/manage.py verify --manifest configs/local/my-downloads.json
```

Default limits are 1,000 items, 8 GiB per file, 64 GiB per batch, a 4 MiB
manifest, and a 256 MiB free-space reserve. The command help exposes explicit
finite limits. Split large acquisitions into manageable manifests; reserve
extra space for normalization, tiles, database imports, and backups. The file
copy streams chunks, so memory use does not scale with the whole raster or ZIP.
The store filesystem must support same-directory hard links for atomic,
no-overwrite commits. Unsupported filesystems fail closed; do not assume a
FAT/exFAT removable drive can be used as the active store.

## Keep updates and historical backfill repeatable

1. Retain each reviewed manifest and its canonical stored snapshot. Record a new
   `version` when bytes or capture metadata change. Reusing a bound version/file
   identity with changed declarations is rejected.
2. Compare the previous and candidate manifests, then preview the candidate.
   Synchronization reuses valid content hashes and
   preserves old versions. An upstream file disappearing never deletes local
   history. Existing corrupt objects are reported and never silently overwritten.
3. Sync, verify, and retain the process receipts. An interrupted batch can leave
   already verified quarantined captures; retry the same manifest to finish
   missing outputs. Never treat partial output as completed source admission.
4. For backfill, make one bounded manifest per provider/dataset/time partition.
   Keep source observation/valid-time coverage in the provider metadata. The
   existing `scripts/plan_backfill_window.py` separately validates time-window
   requests of at most 366 days; it is a no-write planner, not a downloader or
   scheduler. This change does not connect its processed-artifact locator to the
   quarantine store or imply a published version exists.
5. Re-download and compare revised provider artifacts explicitly. There is no
   implicit remote monitoring, deletion, source activation, or scheduling.

Before `plan` or `sync`, inspect the metadata comparison:

```bash
python3 tools/local_data/manage.py compare \
  --previous configs/local/my-downloads.json \
  --manifest configs/local/my-downloads-v2.json
```

`compare` reports added, omitted, changed, and unchanged entries. It compares
declared SHA-256 and size alongside capture metadata; it does not rehash download
or store bytes. Changes to declarations under the same version are flagged as
`version_conflict`; resolve them with a new version and repeat the comparison.
An omitted entry is an inventory difference, never a deletion instruction.
Compare one snapshot from each acquisition: multiple versions of the same
source/dataset/path within either input are ambiguous and rejected. Keep the
full retained version history separately.

Check the comparison's exit status and inspect its report before continuing.
`COMPARED` and exit zero mean the comparison completed, even when its report
contains version conflicts; they do not establish that synchronization is ready.
Then run the earlier `plan`, `sync`, and `verify` commands with
`configs/local/my-downloads-v2.json`. Their byte checks remain necessary even
when the metadata comparison reports no change.

Update code separately from bytes. On a clean checkout of `main`,
`git pull --ff-only` preserves history and refuses divergent source updates.
Inspect the changes, run the doctor and changed-area checks, then verify a saved
manifest. Do not use `git reset --hard` or `git clean` to repair a data problem.
The external data root stays in place through code updates or a replacement ZIP.

## Backup, restore, and recovery

Back up the complete external root, including quarantined bytes, manifest
snapshots, version bindings, and receipts, while capture is idle. Keep another
copy on a separate device. Configure private filesystem access and encryption
appropriate to the source; this tool does not provide encryption, ACL policy,
malware scanning, or multi-user isolation.

Restore into a separate private root and run `verify --root <restored-root>` with
each retained manifest before adopting the restored store. A source deletion or
corrected dataset does not authorize garbage collection: check retention,
rights, and legal holds first. Do not delete a stale lock until you have
established that no writer is active. Prefer local disks; network filesystems
and hostile concurrent modification are outside the accepted operating scope.

Rollback of an unintegrated code change means abandoning its branch. For an
integrated change, revert the focused commit without deleting captured data.
An older program may not understand a newer manifest version; keep exact source
revision and manifest together. Recovery is not a release or publication action.

## What remains before the local map is production-ready

The GitHub source checkout and the hosted Explorer have separate histories.
The earlier v0.2 readback recorded Explorer v44. The Site application guide (retired)
records a later v45 deployment. Neither historical observation establishes the
currently active Site version, source parity, or a browser connection to this PC's
files. Compose remains a placeholder.

The next integration work is source-by-source: registered descriptor and rights
review; admitted RAW capture; normalization and spatial/temporal validation;
catalog/layer entries; evidence/proof and release closure; governed API and
MapLibre loading; correction/rollback verification. PMTiles, COG, GeoParquet,
imagery, and photos require their respective reviewed adapters. Sensitive exact
locations and unclear rights stay held. No store path alone makes a layer visible.

To see what the store holds and where each file belongs, run the
[raw-data intake pipeline](raw-data-intake.md). It profiles stored files and
recommends placements without promoting or publishing anything.

## On the KFM pipeline host

See [Build a workstation like Dev](#build-a-workstation-like-dev) for pinned deployment, current schedule checks and recovery.

## Validation and placement

`make local-data-check` runs the offline `tests/local_data` suite with the
fail-closed network guard in `tools/ci/kfm_no_network`. First install the same
hash-locked dependency profiles as CI, into a virtual environment rather than
the system Python:

```bash
python3 -m venv .venv
. .venv/bin/activate
python tools/ci/install_python_ci.py project-test
python tools/ci/install_python_ci.py connectors-core
python tools/ci/install_python_ci.py nwm-netcdf   # optional NWM binary reader
make local-data-check
```

`.venv/` is ignored by Git. On Ubuntu without the `python3.X-venv` package,
`python3 -m venv` fails because `ensurepip` is missing. Create the environment
with `python3 -m venv --without-pip .venv`, then run
`python3 -m pip --python .venv/bin/python install pip`. The `connectors-core`
profile provides the `connectors_core` package that the historical water tests
import. The NWM profile pins the Python 3.11 wheel hashes that CI uses; on any
other Python its install stops with a hash mismatch and the three NWM
binary-fixture tests skip. Everything else runs on Python 3.11 or newer.

The dedicated `local-data-store` workflow runs these steps on Python 3.11. It
runs on every pull request, with no path filter. Pushes to `main` and to the
historical review branch run it only when a listed path changes, and manual
dispatch is available. Despite the workflow's own comment, `local-data-check`
was not a required status check on `main` at the 2026-10-30 ruleset readback,
so a failing result does not block a merge; check it before merging. The job has a read-only token, uses temporary test directories, and
transfers no provider data. Hosted results and independent acceptance remain
separate from local test output.

Results on the `dev` PC, 2026-10-30, with Python 3.14.4: 447 passed, and the
three NWM binary-fixture tests skipped.

Accepted [ADR-0029](../adr/ADR-0029-adopt-directory-governance-standard-v2.md) and
[Directory Rules](../doctrine/directory-rules.md) §§10.1, 11.4, and 12.3 place
operators in `tools/`, source capture in `connectors/`, examples in `configs/`,
meaning in `contracts/`, shape in `schemas/`, tests/fixtures in their own roots,
and this guide in `docs/runbooks/`. Physical disk separation preserves logical
lifecycle ownership; it creates no new registry or release authority.

## Bounded policy decision and remaining review

The [initial implementation receipt](../../data/receipts/generated/genrec-local-pc-data-store-20260917.json)
records `POLICY_DECISION_REQUIRED` for
`schemas/contracts/v1/source/local_data_manifest.schema.json`. That is an immutable
historical result. A later [owner decision #4613](https://github.com/bartytime4life/Kansas-Frontier-Matrix/issues/4613)
and [append-only successor receipt](../../data/receipts/generated/genrec-local-pc-data-policy-decision-20260917.json)
record policy acceptance for the exact candidate and private, offline,
operator-selected **QUARANTINE** capture only. The current schema SHA-256 is
`0f08e21698ff786b4da1cd110791a79accc6d080d865a21269c08c6b697fcf59`,
matching that receipt at this repository snapshot. A material schema or contract
change needs a new applicable decision.

The successor receipt leaves independent human implementation review and native-PC
acceptance unverified. It grants no provider retrieval, source admission or
activation, lifecycle promotion, map exposure, release, deployment, or publication.
Keep the historical receipt's original result and cite the later decision for its
exact bounded scope; a local test or merged change cannot expand that scope.

See the [generated-receipt contract's validation gates](../doctrine/ai-build-operating-contract.md),
the [PolicyDecision semantics](../../contracts/policy/policy_decision.md), and the
[AI Builder Policy authority boundary](../../policy/ai_builder/README.md).

<!-- kfm-showcase:start -->
<p align="center">
  <img src="../brand/readme/kfm-divider.svg" alt="" width="100%" />
</p>

<p align="center">
  <a href="../../README.md"><b>↩ Project home</b></a> ·
  <a href="../../README.md#see-it-in-action">See it in action</a> ·
  <a href="../../README.md#take-the-tour">Tour</a> ·
  <a href="../../README.md#things-to-try">Things to try</a> ·
  <a href="../../README.md#faq">FAQ</a> ·
  <a href="../brand/readme/README.md">Artwork</a>
</p>
<!-- kfm-showcase:end -->
