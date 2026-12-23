"""Transport-status and response-header semantics for the governed API scaffold.

Kept separate from the reviewed boundary-guard inventory: these tests pin how
finite outcomes map to HTTP transport, not trust-boundary structure.
"""

import asyncio
import importlib
import json
import logging
from pathlib import Path
import re
from wsgiref.util import setup_testing_defaults

import jsonschema
import pytest

from governed_api import main as api
from governed_api.main import app
from governed_api.routes.registry import ROUTES
from governed_api.stub import make_fixture_failure_envelope
from hashing import compute_spec_hash
from release.local_admin import initialize
from release.local_store import LocalReleaseStore
from schema_assert import assert_jsonschema_subset

SCHEMA_PATH = (
    Path(__file__).resolve().parents[3]
    / "schemas"
    / "contracts"
    / "v1"
    / "runtime"
    / "runtime_response_envelope.schema.json"
)


def _call_app_with_headers(path: str, method: str = "GET", query: str = ""):
    environ = {}
    setup_testing_defaults(environ)
    environ["REQUEST_METHOD"] = method
    environ["PATH_INFO"] = path
    environ["QUERY_STRING"] = query
    environ["kfm.correlation_id"] = "untrusted-correlation/private"
    response = {}

    def start_response(status, headers):
        response["status"] = status
        response["headers"] = headers

    body = b"".join(app(environ, start_response))
    assert int(dict(response["headers"])["Content-Length"]) == len(body)
    return response["status"], response["headers"], json.loads(body.decode("utf-8"))


def test_expected_negative_failures_are_not_generic_server_errors(monkeypatch) -> None:
    def times_out() -> dict:
        raise TimeoutError("upstream /private/store timed out")

    def cancelled() -> dict:
        raise asyncio.CancelledError()

    monkeypatch.setitem(ROUTES, "/evidence", times_out)
    status, _headers, payload = _call_app_with_headers("/evidence")
    assert status == "504 Gateway Timeout"
    assert payload["outcome"] == "ERROR"
    assert payload["reason_code"] == "REQUEST_TIMEOUT"
    assert "/private/store" not in json.dumps(payload)
    assert_jsonschema_subset(payload, json.loads(SCHEMA_PATH.read_text(encoding="utf-8")))

    monkeypatch.setitem(ROUTES, "/evidence", cancelled)
    status, _headers, payload = _call_app_with_headers("/evidence")
    assert status == "503 Service Unavailable"
    assert payload["outcome"] == "ABSTAIN"
    assert payload["reason_code"] == "REQUEST_CANCELLED"
    assert_jsonschema_subset(payload, json.loads(SCHEMA_PATH.read_text(encoding="utf-8")))


def test_intentional_deny_is_not_transported_as_server_error(monkeypatch) -> None:
    monkeypatch.setitem(
        ROUTES,
        "/evidence",
        lambda: make_fixture_failure_envelope("policy_denial", "fixture-deny-wsgi-001"),
    )
    status, _headers, payload = _call_app_with_headers("/evidence")
    assert status == "200 OK"
    assert payload["outcome"] == "DENY"
    assert payload["reason_code"] == "POLICY_DENIED"


def test_every_response_is_uncacheable_and_nosniff() -> None:
    for path, method in (
        ("/evidence", "GET"),
        ("/evidence", "POST"),
        ("/not-a-route", "GET"),
    ):
        _status, headers, _payload = _call_app_with_headers(path, method)
        header_map = dict(headers)
        assert header_map["Cache-Control"] == "no-store"
        assert header_map["X-Content-Type-Options"] == "nosniff"
        assert header_map["Content-Type"] == "application/json"


def test_method_not_allowed_advertises_get_only() -> None:
    for route in ROUTES:
        status, headers, _payload = _call_app_with_headers(route, "POST")
        assert status == "405 Method Not Allowed"
        assert dict(headers)["Allow"] == "GET"

    status, headers, _payload = _call_app_with_headers("/not-a-route", "POST")
    assert status == "404 Not Found"
    assert "Allow" not in dict(headers)


DOMAIN_ROUTES = [
    (family, f"{prefix}/{view}")
    for family, prefix in (
        ("water", "/v1"), ("weather", "/v1/weather"), ("soil", "/v1/soil"),
        ("storm_events", "/v1/storm-events"), ("earthquakes", "/v1/earthquakes"),
    )
    for view in ("bootstrap", "layers", "evidence")
]
DOMAIN_SCHEMA = jsonschema.Draft202012Validator(
    json.loads(SCHEMA_PATH.read_text(encoding="utf-8")), format_checker=jsonschema.FormatChecker()
)
PRIVATE_DETAIL = "synthetic-secret /private/release/store {protected_geometry}"


def _assert_versioned_negative(response, *, status, outcome, reason):
    actual_status, pairs, payload = response
    assert actual_status == status
    assert set(payload) == {"envelope"}
    envelope = payload["envelope"]
    DOMAIN_SCHEMA.validate(envelope)
    assert (envelope["outcome"], envelope["reason_code"]) == (outcome, reason)
    assert envelope["evidence_refs"] == []
    assert envelope["policy_state"] == "withheld"
    assert envelope["freshness"] == envelope["correction_state"] == "unknown"
    assert envelope["spec_hash"] == compute_spec_hash({k: v for k, v in envelope.items() if k != "spec_hash"})
    headers = dict(pairs)
    assert headers["Content-Type"] == "application/json"
    assert headers["Cache-Control"] == "no-store"
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert headers["Allow"] == "GET"
    correlation = headers["X-KFM-Correlation-ID"]
    assert re.fullmatch(r"[a-f0-9]{32}", correlation)
    for value in ("synthetic-secret", "/private/", "protected_geometry", "untrusted-correlation"):
        assert value not in json.dumps(response)
    return correlation


def _store_bytes(root):
    return {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*") if p.is_file()}


@pytest.mark.parametrize("family,path", DOMAIN_ROUTES)
@pytest.mark.parametrize("failure_site", ["store", "projection"])
@pytest.mark.parametrize("fault,status,outcome,reason", [
    (asyncio.CancelledError, "503 Service Unavailable", "ABSTAIN", "REQUEST_CANCELLED"),
    (TimeoutError, "504 Gateway Timeout", "ERROR", "REQUEST_TIMEOUT"),
    (OSError, "503 Service Unavailable", "ERROR", "RELEASE_STORE_UNAVAILABLE"),
    (ValueError, "503 Service Unavailable", "ERROR", "RELEASE_STORE_UNAVAILABLE"),
    (AssertionError, "503 Service Unavailable", "ERROR", "SAFE_RUNTIME_ERROR"),
])
def test_versioned_dependency_failure_is_finite_and_next_read_recovers(
    monkeypatch, tmp_path, caplog, family, path, failure_site, fault, status, outcome, reason
):
    root = tmp_path / "serving"
    initialize(root)
    store = LocalReleaseStore(str(root))
    before = _store_bytes(root)
    original_active = store.active
    calls = []
    failing = True

    def active(requested_family="water"):
        calls.append(requested_family)
        if failing:
            if failure_site == "store":
                raise fault(PRIVATE_DETAIL)
            # The controlled projection throws before these synthetic arguments can be used.
            return b"synthetic snapshot", {"synthetic": True}
        return original_active(requested_family)

    def project(*args, **kwargs):
        raise fault(PRIVATE_DETAIL)

    monkeypatch.setattr(store, "active", active)
    monkeypatch.setattr(api, "_RELEASE_STORE", store)
    monkeypatch.setattr(importlib.import_module(f"governed_api.{family}"), "project", project)
    caplog.set_level(logging.INFO, logger="kfm.operational")

    first = _call_app_with_headers(path)
    correlation = _assert_versioned_negative(first, status=status, outcome=outcome, reason=reason)
    assert calls == [family]  # A failure does not trigger an implicit retry.

    failing = False
    recovered = _call_app_with_headers(path)
    next_correlation = _assert_versioned_negative(
        recovered, status="200 OK", outcome="ABSTAIN", reason="NO_APPROVED_SNAPSHOT"
    )
    assert next_correlation != correlation
    assert calls == [family, family]
    assert _store_bytes(root) == before

    records = [r for r in caplog.records if r.name == "kfm.operational"]
    assert len(records) == 2
    for record, expected_correlation, expected_outcome, expected_reason in zip(
        records, (correlation, next_correlation), (outcome, "ABSTAIN"), (reason, "NO_APPROVED_SNAPSHOT")
    ):
        event = json.loads(record.message)
        assert set(event) == {"event", "component", "build", "correlation_id", "source_id",
                              "outcome", "reason_code", "duration_ms"}
        assert event["event"] == "governed_read" and event["component"] == "governed-api"
        assert (event["correlation_id"], event["outcome"], event["reason_code"]) == (
            expected_correlation, expected_outcome, expected_reason
        )
        assert isinstance(event["duration_ms"], int) and event["duration_ms"] >= 0
        assert record.exc_info is None
    for value in ("synthetic-secret", "/private/", "protected_geometry", "untrusted-correlation"):
        assert value not in caplog.text

    health_status, _, health = _call_app_with_headers("/healthz")
    assert health_status == "200 OK"
    assert health["process"] == "LIVE"
    assert health["release_store"] == "CONFIGURED"
    assert health["evidence_readiness"] == "NOT_ESTABLISHED"
    assert calls == [family, family]  # Liveness does not read or approve the release store.


@pytest.mark.parametrize("family,path", DOMAIN_ROUTES)
@pytest.mark.parametrize("failure_site", ["store", "projection"])
@pytest.mark.parametrize("signal", [KeyboardInterrupt, SystemExit])
def test_versioned_process_control_is_not_converted_to_a_response(monkeypatch, family, path, failure_site, signal):
    class Store:
        def active(self, *args):
            if failure_site == "store":
                raise signal()
            return b"synthetic snapshot", {}

    def project(*args, **kwargs):
        raise signal()

    monkeypatch.setattr(api, "_RELEASE_STORE", Store())
    monkeypatch.setattr(importlib.import_module(f"governed_api.{family}"), "project", project)
    responses = []
    with pytest.raises(signal):
        app({"REQUEST_METHOD": "GET", "PATH_INFO": path, "QUERY_STRING": ""},
            lambda *args: responses.append(args))
    assert responses == []


@pytest.mark.parametrize("family,path", DOMAIN_ROUTES)
@pytest.mark.parametrize("method,query,status,reason", [
    ("POST", "", "405 Method Not Allowed", "METHOD_NOT_ALLOWED"),
    ("GET", "unknown=synthetic-secret", "400 Bad Request", "INVALID_QUERY"),
    ("GET", "x" * 257, "400 Bad Request", "INVALID_QUERY"),
    ("GET", "&".join(f"x{i}=1" for i in range(17)), "400 Bad Request", "INVALID_QUERY"),
    ("GET", "unknown=1&unknown=2", "400 Bad Request", "INVALID_QUERY"),
])
def test_versioned_invalid_requests_do_not_read_a_failing_store(monkeypatch, family, path, method, query, status, reason):
    calls = []

    class Store:
        def active(self, *args):
            calls.append(args)
            raise asyncio.CancelledError(PRIVATE_DETAIL)

    monkeypatch.setattr(api, "_RELEASE_STORE", Store())
    _assert_versioned_negative(_call_app_with_headers(path, method, query), status=status, outcome="ABSTAIN", reason=reason)
    assert calls == []


@pytest.mark.parametrize("family,path", DOMAIN_ROUTES)
@pytest.mark.parametrize("outcome,reason,status", [
    ("ABSTAIN", "STALE", "200 OK"),
    ("DENY", "POLICY_DENIED", "200 OK"),
    ("ERROR", "EVIDENCE_DIGEST_MISMATCH", "500 Internal Server Error"),
])
def test_versioned_projection_outcomes_keep_existing_transport(monkeypatch, family, path, outcome, reason, status):
    class Store:
        def active(self, *args):
            return b"synthetic snapshot", {}

    module = importlib.import_module(f"governed_api.{family}")
    payload = module.negative(reason, now="2026-12-01T00:00:00Z", outcome=outcome)
    monkeypatch.setattr(api, "_RELEASE_STORE", Store())
    monkeypatch.setattr(module, "project", lambda *args, **kwargs: payload)
    response = _call_app_with_headers(path)
    _assert_versioned_negative(response, status=status, outcome=outcome, reason=reason)
    assert response[2] == payload


INVALID_PROJECTIONS = [
    "none", "missing-envelope", "invalid-envelope", "missing-outcome", "invalid-outcome",
    "unknown-outcome", "missing-reason", "private-reason", "long-reason", "non-string-key",
    "nan", "infinity", "negative-infinity", "unsupported-value", "cycle",
    "encoder-timeout", "encoder-cancelled", "encoder-error",
]


def _invalid_projection(module, kind):
    payload = module.negative("STALE", now="2026-12-02T00:00:00Z")
    payload["data"] = {"private_detail": PRIVATE_DETAIL}
    if kind == "none":
        return None
    if kind == "missing-envelope":
        del payload["envelope"]
    elif kind == "invalid-envelope":
        payload["envelope"] = []
    elif kind == "missing-outcome":
        del payload["envelope"]["outcome"]
    elif kind == "invalid-outcome":
        payload["envelope"]["outcome"] = [PRIVATE_DETAIL]
    elif kind == "unknown-outcome":
        payload["envelope"]["outcome"] = "UNKNOWN"
    elif kind == "missing-reason":
        del payload["envelope"]["reason_code"]
    elif kind == "private-reason":
        payload["envelope"]["reason_code"] = PRIVATE_DETAIL
    elif kind == "long-reason":
        payload["envelope"]["reason_code"] = "A" * 65
    elif kind == "non-string-key":
        payload[1] = PRIVATE_DETAIL
    elif kind in ("nan", "infinity", "negative-infinity"):
        payload["data"]["measurement"] = {
            "nan": float("nan"), "infinity": float("inf"), "negative-infinity": -float("inf"),
        }[kind]
    elif kind == "unsupported-value":
        payload["data"]["measurement"] = {PRIVATE_DETAIL}
    elif kind == "cycle":
        payload["data"]["cycle"] = payload
    else:
        fault = {"encoder-timeout": TimeoutError, "encoder-cancelled": asyncio.CancelledError,
                 "encoder-error": AssertionError}[kind]

        class InvalidData(dict):
            def items(self):
                raise fault(PRIVATE_DETAIL)

        payload["data"] = InvalidData(private_detail=PRIVATE_DETAIL)
    return payload


@pytest.mark.parametrize("family,path", DOMAIN_ROUTES)
@pytest.mark.parametrize("kind", INVALID_PROJECTIONS)
def test_versioned_invalid_projection_is_finite_and_next_read_recovers(monkeypatch, tmp_path, caplog, family, path, kind):
    root = tmp_path / "serving"
    initialize(root)
    store = LocalReleaseStore(str(root))
    before = _store_bytes(root)
    original_active = store.active
    calls = []
    module = importlib.import_module(f"governed_api.{family}")
    payload = _invalid_projection(module, kind)
    projections = []

    def active(requested_family="water"):
        calls.append(requested_family)
        if len(calls) == 1:
            return b"synthetic snapshot", {}
        return original_active(requested_family)

    def project(*args, **kwargs):
        projections.append(kwargs["view"])
        return payload

    monkeypatch.setattr(store, "active", active)
    monkeypatch.setattr(api, "_RELEASE_STORE", store)
    monkeypatch.setattr(module, "project", project)
    caplog.set_level(logging.INFO, logger="kfm.operational")

    correlation = _assert_versioned_negative(
        _call_app_with_headers(path), status="500 Internal Server Error", outcome="ERROR", reason="INVALID_RESPONSE"
    )
    assert calls == [family] and projections == [path.rsplit("/", 1)[1]]
    next_correlation = _assert_versioned_negative(
        _call_app_with_headers(path), status="200 OK", outcome="ABSTAIN", reason="NO_APPROVED_SNAPSHOT"
    )
    assert next_correlation != correlation
    assert calls == [family, family] and len(projections) == 1
    assert _store_bytes(root) == before
    records = [r for r in caplog.records if r.name == "kfm.operational"]
    assert len(records) == 2
    events = [json.loads(r.message) for r in records]
    assert [(e["outcome"], e["reason_code"], e["correlation_id"]) for e in events] == [
        ("ERROR", "INVALID_RESPONSE", correlation), ("ABSTAIN", "NO_APPROVED_SNAPSHOT", next_correlation),
    ]
    for event, record in zip(events, records):
        assert set(event) == {"event", "component", "build", "correlation_id", "source_id",
                              "outcome", "reason_code", "duration_ms"}
        assert record.exc_info is None
    for value in ("synthetic-secret", "/private/", "protected_geometry", "untrusted-correlation"):
        assert value not in caplog.text


@pytest.mark.parametrize("family,path", DOMAIN_ROUTES)
@pytest.mark.parametrize("signal", [KeyboardInterrupt, SystemExit, GeneratorExit])
def test_versioned_encoder_process_control_is_not_converted_to_a_response(monkeypatch, family, path, signal):
    class Store:
        def active(self, *args):
            return b"synthetic snapshot", {}

    class InterruptedData(dict):
        def items(self):
            raise signal()

    module = importlib.import_module(f"governed_api.{family}")
    payload = module.negative("STALE", now="2026-12-02T00:00:00Z")
    payload["data"] = InterruptedData(measurement=1)
    monkeypatch.setattr(api, "_RELEASE_STORE", Store())
    monkeypatch.setattr(module, "project", lambda *args, **kwargs: payload)
    responses = []
    with pytest.raises(signal):
        app({"REQUEST_METHOD": "GET", "PATH_INFO": path, "QUERY_STRING": ""},
            lambda *args: responses.append(args))
    assert responses == []


@pytest.mark.parametrize("family,path", DOMAIN_ROUTES)
def test_versioned_start_response_failure_does_not_attempt_a_second_response(monkeypatch, family, path):
    monkeypatch.setattr(api, "_RELEASE_STORE", None)
    responses = []

    def failed_transport(status, headers):
        responses.append((status, headers))
        raise OSError(PRIVATE_DETAIL)

    with pytest.raises(OSError, match="synthetic-secret"):
        app({"REQUEST_METHOD": "GET", "PATH_INFO": path, "QUERY_STRING": ""}, failed_transport)
    assert len(responses) == 1
    assert responses[0][0] == "200 OK"
