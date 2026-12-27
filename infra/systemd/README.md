# Bounded local water service templates

These user-service templates are repository delivery candidates, not installed
services. Host adoption remains HOLD. Directory Rules / ADR-0029 place deployment
configuration under infra; application code remains in apps/packages/tools.

`kfm-governed-api.service` uses an explicit working directory and virtualenv,
loopback-only application listener, read-only filesystem and private serving
store. `/healthz` is process/configuration status; it does not grant evidence
readiness. `kfm-water-candidate.service` is a bounded oneshot with a writable
external candidate store and no serving-store write access. Its timer proposes
hourly capture without missed-run catch-up; failed captures preserve earlier
candidates. Both declare resource limits, private temporary storage, safe umask
and finite shutdown. The API restarts on failure; acquisition does not retry
unboundedly at the service-manager layer.

Paths under `%h/Projects/Kansas-Frontier-Matrix`, `%h/KFM-data` and
`%h/KFM-release-serving` are template configuration. Review and render them for
an isolated adopted checkout before installation. Ensure the Python environment,
private stores and user namespace/hardening support exist. Do not copy these
units over current host configuration or enable duplicate acquisition jobs.

`ollama-loopback.conf.example` proposes loopback containment. The inspected host
has an explicit wildcard override. Active local connections do not prove there
are no remote consumers. Inventory consumers and obtain the appropriate host
change approval before installing the drop-in or restarting the shared service.

Static validation: `systemd-analyze verify` on rendered units; command, denial and
rollback tests are described in [the water runbook](../../docs/runbooks/water-pilot.md).
Static verification cannot prove a host's installed/enabled/active state.
Rollback before adoption is removal of the candidate units; after authorized
adoption, stop/disable only the specifically installed units and restore the
reviewed prior configuration. Preserve all source bytes and receipts.

## Private crime and justice

The [runbook](../../docs/runbooks/crime-justice.md) describes source coverage, database verification, and rollback. The templates expect the reviewed checkout at `%h/.local/share/kfm/source` and operator configuration in `%h/.config/kfm/crime-justice.env`. Adjust the checkout location in a unit override if needed.

The refresh service uses `KFM_CRIME_JUSTICE_VOLUME` for the data mount point, `KFM_CRIME_JUSTICE_STORE` for the private snapshot directory, and `KFM_CRIME_JUSTICE_SCRATCH` for a staging directory on the same volume. Set absolute paths on the adopted host. Verify disk identity before adopting the units and use `systemd-analyze --user verify` on the rendered configuration.

The optional backup hook assumes `kfm-files-backup.service` already copies the store after coordinating writers with an on-volume lock. Configure the mount point, copied store, and shared lock with `KFM_CRIME_JUSTICE_BACKUP_VOLUME`, `KFM_CRIME_JUSTICE_BACKUP_STORE`, and `KFM_CRIME_JUSTICE_BACKUP_LOCK`. The verifier shares that lock, checks the database and archived source files, and reports whether the verified copy matches the current live snapshot.

The access template uses `KFM_CRIME_JUSTICE_STORE` to locate the sealed database and serves it read-only on `127.0.0.1:8786`. Run the refresh and verify the store before enabling browser access.

## Website summaries

`kfm-site-products.timer` rebuilds the [public website's summary file](../../docs/runbooks/site-products.md) each hour from local data. The service reads `KFM_DOMAIN_STORE`, `KFM_CRIME_JUSTICE_STORE` and `KFM_SITE_PRODUCTS_DB` from `%h/.config/kfm/site-products.env`. Set absolute paths on the adopted host, check that the data volume is mounted before the job runs, and use `systemd-analyze --user verify` on the rendered units.

## Private SQL feed monitor

The [user service](kfm-feed-monitor.service) and [timer](kfm-feed-monitor.timer)
run the [snapshot writer](../../tools/local_data/feed_snapshot.sh) after user manager
startup and 30 minutes after each run finishes. The operator runs separately from
the ingestion jobs. It never starts a provider job or grants release authority.

Use the [feed runbook](../../docs/runbooks/sql-feeds.md#scheduled-private-monitor)
for installation, failure checks and rollback. Keep the output outside any site tree.
