# Private evidence integrity workbench — candidate contract

**Implementation checkpoint, December 8.** The [acceptance desk](local-acceptance-evidence.md) documents the available handoff projection. The contract below describes the intended byte checks. At main `d0192637`, the native capture module fails to compile. Follow the [checkout and verification record](../reports/documentation-review-20261208.md) before evaluating a replacement. Real Dev byte verification remains unqualified.

Status: **HOLD**. This candidate follows PR #6411; metadata agreement is not original byte integrity. A byte match is a point-in-time observation, not authenticity, scientific acceptance, source admission, sensitivity clearance, promotion, AI execution, deployment, or publication. Existing signed gates are untouched.

## Scope and reuse

Explicit administrator selection only: original file ID, recorded SHA-256, saved current revision and (for a historical capture) exact captured review SHA-256, native receipt digest, source ID, item ID and run ID. Original-only is permitted without Working Data. A complete-chain request must match both copies and all native metadata. No scan, browser path, download, extraction, repair, inference, or public route. A historical review is never reconstructed from a newer review.

Reuse manage.validate_manifest, run_id, payload_path, verify_capture, inspect_objects and check_snapshots. verify_capture is the read-only shared implementation of the existing CLI verify operation; plan is also read-only but hashes files and must not be invoked by page navigation. A separate metadata-only preflight presents a bounded explicit scope. In-process read/hash adapters are trusted code, not browser input; they must enforce aggregate budgets without weakening native digest/receipt checks.

Proposed limits: one selection, one worker, 512 MiB default payload budget, 2 GiB per file, 4 GiB separately enabled aggregate payload maximum, 64 MiB metadata budget, 1 MiB chunks, 120 s default deadline (300 s hard maximum), 32 KiB receipt. No implicit retries. Refuse unsafe path, stale selection, unsupported scope, missing evidence, mismatched digest, contention, exceeded budget and incomplete execution; never convert an incomplete operation to success.

## Receipts and gates

Separate local integrity receipt kind, canonical SHA-256 envelope, immutable no-overwrite storage outside Git. Server-derived identity, verifier revision, scope, expected/observed checks, times, resource consumption and typed outcome. A checksum is not a signature. No payload/OCR/model output, paths, tokens or sensitive source descriptions in public artifacts. Actual receipts stay local. Existing software acceptance and signed public gates remain independent; no promotion, deployment, or publication. No active routes or activation in this draft.

## Review and rollback

Synthetic generated fixtures only; no private data or host execution. Compare native CLI and reusable entry point; exercise tampered payload, missing metadata and adapter refusal. Existing CLI output and default limits remain unchanged. Revert the companion through normal review; no migration or deletion of native evidence.
