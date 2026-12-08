# Private evidence integrity: contract (draft A)

Follow PR #6411 at f7fc4cc5b1379acb1354120e7881e6a7297e38b3. Metadata agreement is not byte verification.
The native manage verify engine checks quarantine bytes, full/per-source manifests,
version bindings and ingest receipts. Plan also hashes bytes; do not use it as
metadata-only preflight. Extract the existing verify branch without changing CLI
output. Historical captures must bind to the exact saved review, transfer receipt,
manifest run identity and index declaration; never the edited current review.

This PR adds an unexposed binding function, not an HTTP verification endpoint.
No private access, host execution, Qwen, ingestion, repair, promotion or release.
HOLD and signed gates remain independent. Synthetic fixtures only.
Later drafts must add real bounded I/O, session admission, writer coordination,
local receipts and UI. Do not enable live verification before separate approval.
