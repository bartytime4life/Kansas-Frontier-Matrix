"""Synthetic candidate receipt checks; no actual Dev data or runtime activation."""
import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools.local_data import manage
from tools.local_data.intake_studio import integrity_receipts as receipts


class IntegrityReceiptTests(unittest.TestCase):
    def candidate(self, scope="original", outcome="BYTE_MATCHED"):
        checks = {
            "original": {"original": "BYTE_MATCHED"},
            "capture": {"capture": "BYTE_MATCHED", "native_snapshots": "MATCHED"},
            "complete-chain": {"original": "BYTE_MATCHED", "capture": "BYTE_MATCHED",
                               "native_snapshots": "MATCHED"},
        }
        return receipts.envelope(
            "a" * 32, scope, {"synthetic": True}, outcome,
            checks[scope] if outcome == "BYTE_MATCHED" else {},
            {"payload": 9 if outcome == "BYTE_MATCHED" else 0,
             "metadata": 9 if scope != "original" else 0},
            "b" * 40, "2026-12-08T00:00:00Z", "2026-12-08T00:00:01Z",
        )

    def encoded(self, payload):
        return manage.canonical({
            "algorithm": "SHA-256",
            "digest": hashlib.sha256(manage.canonical(payload)).hexdigest(),
            "payload": payload,
        })

    def test_round_trip_all_scopes_and_failure_outcomes(self):
        for scope in ("original", "capture", "complete-chain"):
            for outcome in receipts.OUTCOMES:
                with self.subTest(scope=scope, outcome=outcome):
                    raw = self.candidate(scope, outcome)
                    value = receipts.validate(raw)
                    self.assertEqual(value["payload"]["outcome"], outcome)
                    self.assertEqual(value["payload"]["release"], "HOLD")
                    self.assertFalse(any(value["payload"]["authority"].values()))
                    self.assertEqual(raw, self.encoded(value["payload"]))

    def test_invalid_candidate_never_reaches_writer(self):
        raw = self.candidate("complete-chain")
        mutations = [
            {"outcome": "UNKNOWN"},
            {"scope": "all"},
            {"build": "not-a-commit"},
            {"finished": "2026-12-07T00:00:00Z"},
            {"checks": {"original": "BYTE_MATCHED"}},
            {"consumption": {"payload": True, "metadata": 9}},
            {"consumption": {"payload": 0, "metadata": 9}},
            {"consumption": {"payload": 9, "metadata": 0}},
            {"selection": {}},
            {"release": "READY"},
            {"extra": "unexpected"},
        ]
        with patch.object(receipts, "write_new") as writer:
            for fields in mutations:
                with self.subTest(fields=fields):
                    payload = manage.parse_json(raw)["payload"]
                    payload.update(fields)
                    with self.assertRaises(ValueError):
                        receipts.persist("/unused-synthetic-root", self.encoded(payload))
            writer.assert_not_called()

    def test_noncanonical_malformed_or_mismatched_envelope_refused(self):
        raw = self.candidate()
        value = manage.parse_json(raw)
        value["algorithm"] = "unknown"
        wrong_algorithm = manage.canonical(value)
        value = manage.parse_json(raw)
        value["digest"] = "0" * 64
        wrong_digest = manage.canonical(value)
        for invalid in (raw + b" ", wrong_algorithm, wrong_digest, b"[]",
                        b'{"payload":{},"payload":{}}', b"", b"x" * (receipts.MAX_RECEIPT + 1)):
            with self.subTest(size=len(invalid)):
                with self.assertRaises(ValueError):
                    receipts.validate(invalid)

    def test_builder_rejects_incomplete_success(self):
        with self.assertRaisesRegex(ValueError, "INTEGRITY_RECEIPT_INCOMPLETE"):
            receipts.envelope(
                "a" * 32, "complete-chain", {"synthetic": True}, "BYTE_MATCHED",
                {"original": "BYTE_MATCHED"}, {"payload": 9, "metadata": 9},
                "b" * 40, "2026-12-08T00:00:00Z", "2026-12-08T00:00:01Z",
            )

    def test_persistence_keeps_first_canonical_receipt(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            raw = self.candidate()
            digest = receipts.persist(root, raw)
            path = root / "integrity-receipts" / ("a" * 32 + ".json")
            self.assertEqual(path.read_bytes(), raw)
            self.assertEqual(digest, receipts.validate(raw)["digest"])
            with self.assertRaises(FileExistsError):
                receipts.persist(root, self.candidate(outcome="TIMEOUT"))
            self.assertEqual(path.read_bytes(), raw)
