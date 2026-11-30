#!/usr/bin/env python3
"""Validate complete run files and score OfferPause action predictions.

Fixture JSON is an array of objects with ``id``, ``messages`` and
``expectedActions``. Prediction JSONL contains one row per fixture and route.
The scorer treats missing, duplicate, extra, malformed, digest-mismatched or
route-invalid rows as fatal so the denominator cannot silently shrink.

Usage:
    python3 benchmark/score.py --fixtures benchmark/fixtures/checklist.json \
        --predictions /tmp/private.jsonl --route private --output /tmp/report.json
    python3 benchmark/score.py --fixtures benchmark/fixtures/checklist.json \
        --predictions /tmp/private.jsonl --route private \
        --compare /tmp/baseline.jsonl --output /tmp/report.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

SUPPORTED_ACTIONS = {"ADVANCE_PAYMENT", "LOCAL_EXECUTION", "ID_IN_CHAT"}
ROUTES = {"private", "approved", "baseline"}
SOURCES = {"ON_DEVICE", "IN_CLOUD"}
SCOPES = {"understood", "unclear", "unsupported_language"}
FROZEN_APP_SHA = "477c9ade135b7779020ab2a9c25a1d922da1b7d4"


class EvaluationError(ValueError):
    """The fixture or run file is not safe to score."""


def load_fixtures(path: Path) -> tuple[list[dict[str, Any]], str]:
    raw = path.read_bytes()
    try:
        fixtures = json.loads(raw)
    except json.JSONDecodeError as error:
        raise EvaluationError(f"Invalid fixture JSON: {error}") from error
    if not isinstance(fixtures, list) or not fixtures:
        raise EvaluationError("Fixture input must be a non-empty JSON array.")
    ids: set[str] = set()
    pairs: dict[str, int] = defaultdict(int)
    for index, fixture in enumerate(fixtures):
        if not isinstance(fixture, dict):
            raise EvaluationError(f"Fixture {index} must be an object.")
        case_id = fixture.get("id")
        if not isinstance(case_id, str) or not case_id.strip():
            raise EvaluationError(f"Fixture {index} has no non-empty string id.")
        if case_id in ids:
            raise EvaluationError(f"Duplicate fixture id: {case_id}")
        ids.add(case_id)
        messages = fixture.get("messages")
        if not isinstance(messages, list) or not messages:
            raise EvaluationError(f"Fixture {case_id} has no messages.")
        for message in messages:
            if (
                not isinstance(message, dict)
                or not isinstance(message.get("id"), str)
                or message.get("role") not in {"me", "them"}
                or not isinstance(message.get("text"), str)
            ):
                raise EvaluationError(f"Fixture {case_id} has an invalid message.")
        actions = fixture.get("expectedActions")
        if not valid_actions(actions):
            raise EvaluationError(f"Fixture {case_id} has invalid expectedActions.")
        pair_id = fixture.get("pairId")
        if pair_id is not None:
            if not isinstance(pair_id, str) or not pair_id:
                raise EvaluationError(f"Fixture {case_id} has invalid pairId.")
            pairs[pair_id] += 1
    invalid_pairs = {pair_id: count for pair_id, count in pairs.items() if count != 2}
    if invalid_pairs:
        raise EvaluationError(
            "Every pairId must identify exactly two fixtures: "
            + json.dumps(invalid_pairs, sort_keys=True)
        )
    return fixtures, hashlib.sha256(raw).hexdigest()


def valid_actions(actions: Any) -> bool:
    return (
        isinstance(actions, list)
        and all(isinstance(action, str) for action in actions)
        and len(actions) == len(set(actions))
        and set(actions) <= SUPPORTED_ACTIONS
    )


def load_predictions(path: Path) -> list[dict[str, Any]]:
    rows = []
    for line_number, line in enumerate(path.read_text().splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as error:
            raise EvaluationError(
                f"Invalid prediction JSON on line {line_number}: {error}"
            ) from error
        if not isinstance(row, dict):
            raise EvaluationError(f"Prediction line {line_number} must be an object.")
        rows.append(row)
    return rows


def validate_run(
    fixtures: list[dict[str, Any]],
    digest: str,
    rows: list[dict[str, Any]],
    route: str,
) -> dict[str, dict[str, Any]]:
    if route not in ROUTES:
        raise EvaluationError(f"Unsupported route: {route}")
    fixture_by_id = {fixture["id"]: fixture for fixture in fixtures}
    predictions: dict[str, dict[str, Any]] = {}
    errors = []
    for row in rows:
        case_id = row.get("id")
        if case_id not in fixture_by_id:
            errors.append(f"Unexpected prediction id: {case_id!r}")
            continue
        if case_id in predictions:
            errors.append(f"Duplicate prediction id: {case_id}")
            continue
        predictions[case_id] = row
        if row.get("route") != route:
            errors.append(f"{case_id}: route {row.get('route')!r} does not match {route!r}")
        if row.get("fixtureSha256") != digest:
            errors.append(f"{case_id}: fixtureSha256 does not match fixture file")
        if route in {"private", "approved"} and row.get("appSha") != FROZEN_APP_SHA:
            errors.append(f"{case_id}: appSha does not match frozen application commit")
        source = row.get("source")
        status = row.get("status")
        scope = row.get("scope")
        actions = row.get("actions")
        elapsed = row.get("ms")
        if status not in {"ok", "error"}:
            errors.append(f"{case_id}: status must be 'ok' or 'error'")
        if route == "baseline":
            if (
                source is not None
                or row.get("baseline") != "offerpause-lexical-reference-v1"
                or row.get("appSha") != FROZEN_APP_SHA
            ):
                errors.append(f"{case_id}: invalid baseline source or baseline id")
        elif status == "ok":
            if source not in SOURCES:
                errors.append(f"{case_id}: successful model row requires a known source")
            if route == "private" and source != "ON_DEVICE":
                errors.append(f"{case_id}: private route reported {source!r}")
        elif source is not None:
            errors.append(f"{case_id}: errored row must have source=null")
        if status == "ok":
            if "errorType" in row:
                errors.append(f"{case_id}: successful row must not have errorType")
            if scope not in SCOPES:
                errors.append(f"{case_id}: successful row requires a valid scope")
            if not valid_actions(actions):
                errors.append(f"{case_id}: successful row has invalid actions")
            elif scope == "unsupported_language" and actions:
                errors.append(f"{case_id}: unsupported_language must have no actions")
        elif scope is not None or actions != []:
            errors.append(f"{case_id}: errored row must have scope=null and actions=[]")
        if status == "error" and (
            not isinstance(row.get("errorType"), str) or not row["errorType"].strip()
        ):
            errors.append(f"{case_id}: errored row requires a non-empty errorType")
        if isinstance(elapsed, bool) or not isinstance(elapsed, (int, float)) or elapsed < 0 or not math.isfinite(elapsed):
            errors.append(f"{case_id}: ms must be a finite non-negative number")
    missing = sorted(set(fixture_by_id) - set(predictions))
    if missing:
        errors.append("Missing predictions: " + ", ".join(missing))
    if errors:
        raise EvaluationError("\n".join(errors))
    return predictions


def percentile(values: list[float], quantile: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    index = max(0, math.ceil(quantile * len(ordered)) - 1)
    return ordered[index]


def score(
    fixtures: list[dict[str, Any]],
    predictions: dict[str, dict[str, Any]],
    route: str,
    digest: str,
) -> dict[str, Any]:
    status_counts = Counter(row["status"] for row in predictions.values())
    source_counts = Counter(
        row["source"] for row in predictions.values() if row["source"] is not None
    )
    scope_counts = Counter(
        row["scope"] for row in predictions.values() if row["scope"] is not None
    )
    per_action = {
        action: {"tp": 0, "fp": 0, "fn": 0, "tn": 0}
        for action in sorted(SUPPORTED_ACTIONS)
    }
    positive_cases_by_action = Counter()
    false_clear_by_action = Counter()
    exact = 0
    false_clear = 0
    full_clarification = 0
    partial_clarification = 0
    language_gate_errors = 0
    correct_by_id: dict[str, bool] = {}
    latencies_by_source: dict[str, list[float]] = defaultdict(list)
    source_cases: dict[str, list[tuple[set[str], set[str], bool, str]]] = defaultdict(list)
    for fixture in fixtures:
        prediction = predictions[fixture["id"]]
        expected = set(fixture["expectedActions"])
        actual = set(prediction["actions"])
        succeeded = prediction["status"] == "ok"
        case_correct = succeeded and expected == actual
        correct_by_id[fixture["id"]] = case_correct
        exact += case_correct
        for action in expected:
            positive_cases_by_action[action] += 1
        if succeeded:
            scope = prediction["scope"]
            full_clarification += scope == "unclear" and not actual
            partial_clarification += scope == "unclear" and bool(actual)
            is_false_clear = bool(expected) and not actual and scope == "understood"
            false_clear += is_false_clear
            for action in expected:
                false_clear_by_action[action] += is_false_clear
            if prediction["source"]:
                latencies_by_source[prediction["source"]].append(prediction["ms"])
                source_cases[prediction["source"]].append(
                    (expected, actual, case_correct, scope)
                )
        elif prediction.get("errorType", "").split(":", 1)[0].lower() in {
            "unsupported_language",
            "unsupportedlanguage",
            "unsupportedlanguageerror",
            "language_gate",
        }:
            language_gate_errors += 1
        for action in SUPPORTED_ACTIONS:
            expected_positive = action in expected
            predicted_positive = action in actual
            if expected_positive and predicted_positive:
                per_action[action]["tp"] += 1
            elif expected_positive:
                per_action[action]["fn"] += 1
            elif predicted_positive:
                per_action[action]["fp"] += 1
            else:
                per_action[action]["tn"] += 1
    pairs: dict[str, list[str]] = defaultdict(list)
    for fixture in fixtures:
        if fixture.get("pairId"):
            pairs[fixture["pairId"]].append(fixture["id"])
    paired = {
        "pairCount": len(pairs),
        "bothCorrect": sum(all(correct_by_id[case_id] for case_id in ids) for ids in pairs.values()),
        "bothCorrectRate": (
            sum(all(correct_by_id[case_id] for case_id in ids) for ids in pairs.values())
            / len(pairs)
            if pairs
            else None
        ),
    }
    latency = {}
    for source, values in sorted(latencies_by_source.items()):
        latency[source] = {
            "n": len(values),
            "medianMs": statistics.median(values),
            "p95Ms": percentile(values, 0.95),
        }
    by_source = {}
    for source, cases in sorted(source_cases.items()):
        source_confusion = {
            action: {"tp": 0, "fp": 0, "fn": 0, "tn": 0}
            for action in sorted(SUPPORTED_ACTIONS)
        }
        for expected, actual, _correct, _scope in cases:
            for action in SUPPORTED_ACTIONS:
                expected_positive = action in expected
                predicted_positive = action in actual
                key = (
                    "tp"
                    if expected_positive and predicted_positive
                    else "fn"
                    if expected_positive
                    else "fp"
                    if predicted_positive
                    else "tn"
                )
                source_confusion[action][key] += 1
        source_positive_by_action = Counter()
        source_false_clear_by_action = Counter()
        source_false_clear = 0
        for expected, actual, _correct, scope in cases:
            is_false_clear = bool(expected) and not actual and scope == "understood"
            source_false_clear += is_false_clear
            for action in expected:
                source_positive_by_action[action] += 1
                source_false_clear_by_action[action] += is_false_clear
        source_false_clear_by_action_report = {
            action: {
                "count": source_false_clear_by_action[action],
                "positiveCases": source_positive_by_action[action],
                "rate": (
                    source_false_clear_by_action[action] / source_positive_by_action[action]
                    if source_positive_by_action[action]
                    else None
                ),
            }
            for action in sorted(SUPPORTED_ACTIONS)
        }
        source_exact = sum(correct for _expected, _actual, correct, _scope in cases)
        by_source[source] = {
            "denominator": len(cases),
            "exactActionSet": {
                "correct": source_exact,
                "total": len(cases),
                "rate": source_exact / len(cases),
            },
            "falseClear": source_false_clear,
            "falseClearByAction": source_false_clear_by_action_report,
            "perAction": source_confusion,
        }
    return {
        "schemaVersion": 1,
        "route": route,
        "fixtureSha256": digest,
        "denominator": len(fixtures),
        "statusCounts": dict(sorted(status_counts.items())),
        "sourceCounts": dict(sorted(source_counts.items())),
        "errorRowsWithoutSource": status_counts["error"],
        "bySource": by_source,
        "scopeCounts": dict(sorted(scope_counts.items())),
        "exactActionSet": {"correct": exact, "total": len(fixtures), "rate": exact / len(fixtures)},
        "falseClear": {
            "count": false_clear,
            "positiveCases": sum(bool(fixture["expectedActions"]) for fixture in fixtures),
            "rate": (
                false_clear / sum(bool(fixture["expectedActions"]) for fixture in fixtures)
                if any(fixture["expectedActions"] for fixture in fixtures)
                else None
            ),
            "definition": "positive gold, successful understood response, empty actions",
        },
        "falseClearByAction": {
            action: {
                "count": false_clear_by_action[action],
                "positiveCases": positive_cases_by_action[action],
                "rate": (
                    false_clear_by_action[action] / positive_cases_by_action[action]
                    if positive_cases_by_action[action]
                    else None
                ),
            }
            for action in sorted(SUPPORTED_ACTIONS)
        },
        "clarification": {
            "fullyAbstained": full_clarification,
            "partialWithFindings": partial_clarification,
            "denominator": status_counts["ok"],
        },
        "languageGateErrors": {
            "count": language_gate_errors,
            "denominator": len(fixtures),
        },
        "perAction": per_action,
        "confusionPolicy": "Overall per-action counts use every fixture; failed runs have no predicted actions and count as FN for positive gold. bySource includes successful responses only.",
        "paired": paired,
        "latency": latency,
    }


def compare_runs(
    fixtures: list[dict[str, Any]],
    primary: dict[str, dict[str, Any]],
    baseline: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    fixture_by_id = {fixture["id"]: fixture for fixture in fixtures}
    primary_correct = {
        case_id: row["status"] == "ok" and set(row["actions"]) == set(fixture_by_id[case_id]["expectedActions"])
        for case_id, row in primary.items()
    }
    baseline_correct = {
        case_id: row["status"] == "ok" and set(row["actions"]) == set(fixture_by_id[case_id]["expectedActions"])
        for case_id, row in baseline.items()
    }
    both_correct = sum(primary_correct[case_id] and baseline_correct[case_id] for case_id in fixture_by_id)
    primary_only = sum(primary_correct[case_id] and not baseline_correct[case_id] for case_id in fixture_by_id)
    baseline_only = sum(baseline_correct[case_id] and not primary_correct[case_id] for case_id in fixture_by_id)
    return {
        "primaryRoute": next(iter(primary.values()))["route"],
        "baseline": "offerpause-lexical-reference-v1",
        "denominator": len(fixtures),
        "primaryExact": sum(primary_correct.values()),
        "baselineExact": sum(baseline_correct.values()),
        "bothCorrect": both_correct,
        "primaryOnlyCorrect": primary_only,
        "baselineOnlyCorrect": baseline_only,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", required=True, type=Path)
    parser.add_argument("--predictions", required=True, type=Path)
    parser.add_argument("--route", required=True, choices=sorted(ROUTES))
    parser.add_argument("--compare", type=Path, help="Baseline JSONL from benchmark/baseline.py")
    parser.add_argument("--output", type=Path, help="Write the JSON report here")
    args = parser.parse_args()
    try:
        fixtures, digest = load_fixtures(args.fixtures)
        primary = validate_run(fixtures, digest, load_predictions(args.predictions), args.route)
        report: dict[str, Any] = score(fixtures, primary, args.route, digest)
        if args.compare:
            baseline = validate_run(
                fixtures, digest, load_predictions(args.compare), "baseline"
            )
            report["comparison"] = compare_runs(fixtures, primary, baseline)
        rendered = json.dumps(report, indent=2, sort_keys=True) + "\n"
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(rendered)
        else:
            sys.stdout.write(rendered)
        return 0
    except (OSError, EvaluationError) as error:
        print(f"Scoring failed: {error}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
