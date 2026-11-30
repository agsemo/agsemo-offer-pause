"""Integrity and metric tests using invented, non-user examples."""

from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

import baseline
import score


class ScoreTests(unittest.TestCase):
    def setUp(self) -> None:
        self.fixtures = [
            {
                "id": "pay-yes",
                "pairId": "payment-1",
                "source": "checklist",
                "messages": [{"id": "m1", "role": "them", "text": "Pay the fee."}],
                "expectedActions": ["ADVANCE_PAYMENT"],
            },
            {
                "id": "pay-no",
                "pairId": "payment-1",
                "source": "checklist",
                "messages": [{"id": "m1", "role": "them", "text": "Do not pay the fee."}],
                "expectedActions": [],
            },
            {
                "id": "run-local",
                "source": "checklist",
                "messages": [{"id": "m1", "role": "them", "text": "Run this software locally."}],
                "expectedActions": ["LOCAL_EXECUTION"],
            },
        ]
        self.digest = hashlib.sha256(
            json.dumps(self.fixtures, indent=2).encode()
        ).hexdigest()

    def rows(self, route: str = "private") -> list[dict[str, object]]:
        rows = []
        for fixture in self.fixtures:
            rows.append(
                {
                    "id": fixture["id"],
                    "route": route,
                    "appSha": score.FROZEN_APP_SHA,
                    "source": None if route == "baseline" else "ON_DEVICE",
                    "ms": 100,
                    "status": "ok",
                    "scope": "understood",
                    "actions": fixture["expectedActions"],
                    "fixtureSha256": self.digest,
                    **(
                        {"baseline": baseline.BASELINE_ID}
                        if route == "baseline"
                        else {}
                    ),
                }
            )
        return rows

    def test_exact_metrics_false_clear_pair_and_latency(self) -> None:
        rows = self.rows("approved")
        rows[0]["actions"] = []
        rows[1]["scope"] = "unclear"
        rows[2]["scope"] = "unclear"
        rows[2]["source"] = "IN_CLOUD"
        rows[2]["ms"] = 220
        validated = score.validate_run(self.fixtures, self.digest, rows, "approved")
        report = score.score(self.fixtures, validated, "approved", self.digest)
        self.assertEqual(report["exactActionSet"], {"correct": 2, "total": 3, "rate": 2 / 3})
        self.assertEqual(report["falseClear"]["count"], 1)
        self.assertEqual(report["falseClear"]["positiveCases"], 2)
        self.assertEqual(report["falseClear"]["rate"], 0.5)
        self.assertEqual(report["falseClearByAction"]["ADVANCE_PAYMENT"], {"count": 1, "positiveCases": 1, "rate": 1.0})
        self.assertEqual(report["clarification"]["fullyAbstained"], 1)
        self.assertEqual(report["clarification"]["partialWithFindings"], 1)
        self.assertEqual(report["paired"]["bothCorrect"], 0)
        self.assertEqual(report["sourceCounts"], {"IN_CLOUD": 1, "ON_DEVICE": 2})
        self.assertEqual(report["latency"]["ON_DEVICE"]["medianMs"], 100)
        self.assertEqual(report["perAction"]["ADVANCE_PAYMENT"], {"tp": 0, "fp": 0, "fn": 1, "tn": 2})

    def test_missing_duplicate_extra_hash_and_private_cloud_are_fatal(self) -> None:
        rows = self.rows()
        with self.assertRaisesRegex(score.EvaluationError, "Missing predictions"):
            score.validate_run(self.fixtures, self.digest, rows[:-1], "private")
        with self.assertRaisesRegex(score.EvaluationError, "Duplicate prediction"):
            score.validate_run(self.fixtures, self.digest, rows + [rows[0]], "private")
        with self.assertRaisesRegex(score.EvaluationError, "Unexpected prediction"):
            score.validate_run(self.fixtures, self.digest, rows + [{**rows[0], "id": "extra"}], "private")
        changed_digest = [{**row, "fixtureSha256": "0" * 64} for row in rows]
        with self.assertRaisesRegex(score.EvaluationError, "fixtureSha256"):
            score.validate_run(self.fixtures, self.digest, changed_digest, "private")
        cloud_private = [{**row, "source": "IN_CLOUD"} for row in rows]
        with self.assertRaisesRegex(score.EvaluationError, "private route"):
            score.validate_run(self.fixtures, self.digest, cloud_private, "private")

    def test_error_rows_remain_in_denominator(self) -> None:
        rows = self.rows()
        rows[0].update(status="error", source=None, scope=None, actions=[], errorType="Timeout")
        validated = score.validate_run(self.fixtures, self.digest, rows, "private")
        report = score.score(self.fixtures, validated, "private", self.digest)
        self.assertEqual(report["denominator"], 3)
        self.assertEqual(report["statusCounts"], {"error": 1, "ok": 2})
        self.assertEqual(report["exactActionSet"]["correct"], 2)
        self.assertEqual(report["falseClearByAction"]["ADVANCE_PAYMENT"]["positiveCases"], 1)

    def test_language_gate_errors_are_separate_from_clarification_and_false_clear(self) -> None:
        rows = self.rows()
        rows[0].update(
            status="error",
            source=None,
            scope=None,
            actions=[],
            errorType="language_gate",
        )
        validated = score.validate_run(self.fixtures, self.digest, rows, "private")
        report = score.score(self.fixtures, validated, "private", self.digest)
        self.assertEqual(report["languageGateErrors"], {"count": 1, "denominator": 3})
        self.assertEqual(report["clarification"]["fullyAbstained"], 0)
        self.assertEqual(report["falseClear"]["count"], 0)
        self.assertEqual(report["falseClearByAction"]["ADVANCE_PAYMENT"]["positiveCases"], 1)

    def test_false_clear_rate_is_null_without_positive_gold(self) -> None:
        fixtures = [dict(self.fixtures[1], pairId=None)]
        digest = hashlib.sha256(json.dumps(fixtures, indent=2).encode()).hexdigest()
        rows = self.rows()[:1]
        rows[0].update(
            id=fixtures[0]["id"],
            fixtureSha256=digest,
            actions=[],
        )
        validated = score.validate_run(fixtures, digest, rows, "private")
        report = score.score(fixtures, validated, "private", digest)
        self.assertEqual(report["falseClear"]["positiveCases"], 0)
        self.assertIsNone(report["falseClear"]["rate"])

    def test_baseline_schema_and_comparison(self) -> None:
        baseline_rows = baseline.build_rows(self.fixtures, self.digest)
        validated_baseline = score.validate_run(
            self.fixtures, self.digest, baseline_rows, "baseline"
        )
        primary = score.validate_run(self.fixtures, self.digest, self.rows(), "private")
        comparison = score.compare_runs(self.fixtures, primary, validated_baseline)
        self.assertEqual(comparison["denominator"], 3)
        self.assertEqual(comparison["baseline"], baseline.BASELINE_ID)
        self.assertEqual(baseline.detect(self.fixtures[0]["messages"]), ["ADVANCE_PAYMENT"])
        self.assertEqual(baseline.detect(self.fixtures[1]["messages"]), [])

    def test_fixture_validation_rejects_bad_pairs_and_duplicate_actions(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "fixtures.json"
            path.write_text(json.dumps([self.fixtures[0]]))
            with self.assertRaisesRegex(score.EvaluationError, "exactly two"):
                score.load_fixtures(path)
            invalid = [dict(self.fixtures[0], pairId=None, expectedActions=["ADVANCE_PAYMENT", "ADVANCE_PAYMENT"])]
            path.write_text(json.dumps(invalid))
            with self.assertRaisesRegex(score.EvaluationError, "expectedActions"):
                score.load_fixtures(path)

    def test_model_rows_must_name_frozen_app_and_well_formed_errors(self) -> None:
        rows = self.rows()
        for invalid_app_sha in (None, "0" * 40):
            bad_rows = [dict(row) for row in rows]
            if invalid_app_sha is None:
                del bad_rows[0]["appSha"]
            else:
                bad_rows[0]["appSha"] = invalid_app_sha
            with self.subTest(appSha=invalid_app_sha):
                with self.assertRaisesRegex(score.EvaluationError, "appSha"):
                    score.validate_run(self.fixtures, self.digest, bad_rows, "private")

        bad_error = [dict(row) for row in rows]
        bad_error[0].update(status="error", source=None, scope=None, actions=[])
        with self.assertRaisesRegex(score.EvaluationError, "requires a non-empty errorType"):
            score.validate_run(self.fixtures, self.digest, bad_error, "private")

        valid_error = [dict(row) for row in rows]
        valid_error[0].update(status="error", source=None, scope=None, actions=[], errorType="Timeout")
        score.validate_run(self.fixtures, self.digest, valid_error, "private")

        bad_success = [dict(row) for row in rows]
        bad_success[0]["errorType"] = "Timeout"
        with self.assertRaisesRegex(score.EvaluationError, "must not have errorType"):
            score.validate_run(self.fixtures, self.digest, bad_success, "private")

    def test_unsupported_language_cannot_return_findings(self) -> None:
        rows = self.rows()
        rows[0].update(scope="unsupported_language", actions=["ADVANCE_PAYMENT"])
        with self.assertRaisesRegex(score.EvaluationError, "must have no actions"):
            score.validate_run(self.fixtures, self.digest, rows, "private")

        rows[0]["actions"] = []
        score.validate_run(self.fixtures, self.digest, rows, "private")


if __name__ == "__main__":
    unittest.main()
