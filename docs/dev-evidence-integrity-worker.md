# Bounded verification candidate (draft B)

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
