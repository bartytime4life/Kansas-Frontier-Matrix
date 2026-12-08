# Private integrity worker candidate (draft B)

Depends on the native verifier-adapter candidate A. Incorporates historical
declaration/binding work from the parallel A candidate so that a single stack
can be reviewed. No HTTP routes or production call site. All tests use temporary
synthetic directories. Original and selected capture checks reuse native
verification semantics. Reader rejects symlinks/hardlinks and uses descriptors;
actual bytes are charged to independent payload/metadata budgets, with cooperative
cancellation and identity rechecks. The local receipt primitive is immutable and
bounded; there is no automatic directory initialization or deletion.

## Blocking conditions before activation
A trusted supervisor must own session authorization and single-use tokens,
one-worker cross-process admission, validated mount identity, native pipeline and
writer coordination, bounded SQLite reads and record/index revalidation, hard
process deadline and cleanup. Cooperative syscalls are not a hard timeout.
Descriptor walking alone cannot prevent an authorized concurrent writer or mount
change. The internal callback is not an authorization mechanism. Receipt schema
must be finalized (identity, build, operator, timestamps, failures), with a
validated allowlist and separately reviewed retention and durability behavior.
No success may be rendered if persistence is uncertain. Do not wire these
primitives to a route until these blockers and exact-head tests are cleared.

No network, inference, extraction, repair, promotion, signed gate change or
release. Public HOLD. Rollback is a source revert; no native schema migration.
