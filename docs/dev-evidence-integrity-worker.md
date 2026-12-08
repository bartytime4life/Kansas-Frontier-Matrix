# Bounded verification candidate (draft B)

For the status of the native dependency at the December 8 checkpoint, see the [documentation review](reports/documentation-review-20261208.md). The resource limits below describe the candidate worker. Opening the Studio evidence desk does not constitute a worker run or issue a payload-verification receipt.

Native verifier I/O callbacks retain the existing default behavior and permit
a scoped reader with independent actual payload and metadata byte counters.
Defaults: 512 MiB payload, 64 MiB metadata, 120 s cooperative deadline.
Hard ceilings: 4 GiB payload, 64 MiB metadata, 300 s. One selected original
and/or historical capture; no scan, acquisition, network or inference.
Descriptor-relative traversal, same-device and owner checks, no symlinks,
hard links or special files. The worker is deliberately unexposed.

Remaining blockers before any live route: safe interprocess writer exclusion,
strong mount identity/revalidation, single-worker/session admission and a
supervised process deadline (blocked kernel I/O is not cooperatively cancellable),
bounded typed failure receipts including persistence and safe retention. The
receipt builder is a candidate only; no runtime wiring, automatic persistence
or public/ledger export. Verify actual receipt schema and containment before
activation. HOLD and signed gates remain unchanged.
