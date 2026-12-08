# Private Acceptance integrity preview (draft C)

This is a deliberately disabled design preview in the existing admin-only
Intake evidence panel. It consumes the existing metadata response; it introduces
no API route, filesystem access, receipt, request or worker execution. The
existing metadata navigation and historical links remain authoritative.
File-ID-only/current-pointer or historical deep links without the exact current
revision may explicitly bind the exact saved revision via the existing metadata
GET. Capture scopes require an explicitly selected matching historical digest.
The estimate uses recorded bytes only, not measured I/O. No byte-match is shown.

The future supervisor must supply a metadata-only server-side preflight and a
short-lived one-use session-bound token. Confirming a scope requires a separate
same-origin POST and revalidation; an ordinary GET or page navigation must never
start a job. Show progress with explicit cancellation, no stale response
attribution, and a persistence failure state separate from the check outcome.
The start control remains disabled until separate owner authorization, safety
review and exact-head tests. Preserve signed gates and HOLD.

Review desktop and 390x844 existing synthetic browser journey, keyboard focus,
scope changes, stale-selection removal, no extra execution requests and no
network. Revert the presentation changes without migrating or deleting evidence.
