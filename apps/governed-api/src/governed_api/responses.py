"""Finite JSON preparation for the versioned domain routes."""

import asyncio
import json
import re

_OUTCOMES = frozenset({"ANSWER", "ABSTAIN", "DENY", "ERROR"})
_SAFE_REASON = re.compile(r"[A-Z][A-Z0-9_]{0,63}")


def prepare_json_response(payload, status, negative, *, now):
    """Prepare bytes and safe log fields before starting a WSGI response.

    This checks the transport's required metadata and JSON encoding, not the
    full response schema, evidence, policy, release eligibility or size bounds.
    The domain's existing negative builder supplies the fallback envelope.
    """
    try:
        if type(payload) is not dict or any(type(key) is not str for key in payload):
            raise ValueError("INVALID_RESPONSE")
        envelope = payload.get("envelope")
        if type(envelope) is not dict or any(type(key) is not str for key in envelope):
            raise ValueError("INVALID_RESPONSE")
        outcome, reason = envelope.get("outcome"), envelope.get("reason_code")
        if (type(outcome) is not str or outcome not in _OUTCOMES
                or type(reason) is not str or not _SAFE_REASON.fullmatch(reason)):
            raise ValueError("INVALID_RESPONSE")
        body = json.dumps(payload, allow_nan=False).encode("utf-8")
    except (Exception, asyncio.CancelledError):
        # Invalid output remains invalid if its encoder hooks fail as well.
        # Never log its metadata or exception text, and never retry the reader.
        # KeyboardInterrupt, SystemExit and other process control still escape.
        status = "500 Internal Server Error"
        payload = negative("INVALID_RESPONSE", now=now, outcome="ERROR")
        body = json.dumps(payload, allow_nan=False).encode("utf-8")
        outcome, reason = "ERROR", "INVALID_RESPONSE"
    if status == "200 OK" and outcome == "ERROR":
        status = "500 Internal Server Error"
    # Keep the validated log fields independent of mutable projection objects.
    return status, body, outcome, reason
