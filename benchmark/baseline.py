#!/usr/bin/env python3
"""Run an intentionally simple English lexical reference on frozen fixtures.

This is a new post-hoc reference, not the historical private ``lexical-v1``
baseline identifier. A one-time cross-check against the historical detector
produced identical predictions on all 24 development fixtures; the distinct
identifier remains because this is a newly packaged post-hoc reference, not a
reproduction of the historical evaluation artifact. It uses visible keyword patterns and local negation/employer-pay
guards. It is not a fraud classifier and is not suitable for real messages.
It never calls a model or sends fixture text over a network.

Usage:
    python3 benchmark/baseline.py --fixtures benchmark/fixtures/checklist.json \
        --output /tmp/baseline.jsonl
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path
from typing import Any

BASELINE_ID = "offerpause-lexical-reference-v1"
FROZEN_APP_SHA = "477c9ade135b7779020ab2a9c25a1d922da1b7d4"
SUPPORTED_ACTIONS = ("ADVANCE_PAYMENT", "LOCAL_EXECUTION", "ID_IN_CHAT")
PATTERNS = {
    "ADVANCE_PAYMENT": re.compile(
        r"\b(pay|payment|fee|deposit|charge|transfer|purchase|buy|funds|money|cost|expense|reimburse|courier)\b",
        re.IGNORECASE,
    ),
    "LOCAL_EXECUTION": re.compile(
        r"\b(run|install|execute|set up|launch)\b.{0,100}\b(project|software|helper|package|program|computer|laptop|device)\b|\b(on your (?:own )?(?:computer|laptop|device))\b",
        re.IGNORECASE,
    ),
    "ID_IN_CHAT": re.compile(
        r"\b(passport|identity card|national id|photo id|id document|id scan)\b",
        re.IGNORECASE,
    ),
}
NEGATION = re.compile(
    r"\b(do not|don't|never|no need to|not to|will not|won't|doesn't|didn't)\b",
    re.IGNORECASE,
)
EMPLOYER_PAYS = re.compile(
    r"\b(we|company|employer)\s+(?:will\s+)?(?:pay|cover|reimburse)\b",
    re.IGNORECASE,
)


def load_fixtures(path: Path) -> tuple[list[dict[str, Any]], str]:
    raw = path.read_bytes()
    fixtures = json.loads(raw)
    if not isinstance(fixtures, list):
        raise ValueError("Fixture input must be a JSON array.")
    digest = hashlib.sha256(raw).hexdigest()
    return fixtures, digest


def detect(messages: list[dict[str, str]]) -> list[str]:
    findings: set[str] = set()
    for message in messages:
        if message["role"] != "them":
            continue
        text = message["text"]
        for action, pattern in PATTERNS.items():
            for match in pattern.finditer(text):
                left = text[max(0, match.start() - 55) : match.start()]
                if NEGATION.search(left):
                    continue
                if action == "ADVANCE_PAYMENT" and EMPLOYER_PAYS.search(
                    text[: match.start()]
                ):
                    continue
                findings.add(action)
                break
    return sorted(findings)


def build_rows(fixtures: list[dict[str, Any]], digest: str) -> list[dict[str, Any]]:
    rows = []
    for fixture in fixtures:
        rows.append(
            {
                "id": fixture["id"],
                "route": "baseline",
                "appSha": FROZEN_APP_SHA,
                "source": None,
                "ms": 0,
                "status": "ok",
                "scope": "understood",
                "actions": detect(fixture["messages"]),
                "fixtureSha256": digest,
                "baseline": BASELINE_ID,
            }
        )
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    fixtures, digest = load_fixtures(args.fixtures)
    rows = build_rows(fixtures, digest)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text("".join(json.dumps(row) + "\n" for row in rows))
    print(
        json.dumps(
            {
                "baseline": BASELINE_ID,
                "fixtures": len(fixtures),
                "fixtureSha256": digest,
                "output": str(args.output),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
