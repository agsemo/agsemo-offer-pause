#!/usr/bin/env python3
"""Build a local-only OfferPause slice from a pinned EMSCAD CSV."""

from __future__ import annotations

import argparse
import csv
import hashlib
import html
import json
from pathlib import Path
import sys


FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "external.json"
EXPECTED_SHA256 = "59253295129d8b6a27607f9904f7d4ddf4dbb0ee35e079c7eb51b58b5e62bf60"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, help="Locally obtained fake_job_postings.csv")
    parser.add_argument("--output", type=Path, required=True, help="Write local-only input JSON outside the repository")
    args = parser.parse_args()

    digest = hashlib.sha256(args.csv.read_bytes()).hexdigest()
    if digest != EXPECTED_SHA256:
        parser.error(f"CSV SHA-256 mismatch: expected {EXPECTED_SHA256}, got {digest}")

    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    expected = {str(case["rowId"]): case for case in fixture["cases"]}
    found: dict[str, dict[str, str]] = {}
    with args.csv.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            row_id = row.get("job_id", "").strip()
            if row_id in expected:
                found[row_id] = row

    missing = sorted(set(expected) - found.keys(), key=int)
    if missing:
        parser.error(f"Pinned source is missing fixture row IDs: {', '.join(missing)}")

    cases = []
    for row_id, annotation in expected.items():
        row = found[row_id]
        text = " ".join(html.unescape(row.get("description", "")).split())
        if not text or len(text) > 4000:
            parser.error(f"row {row_id} does not fit the fixture's reviewed complete-description slice")
        if row.get("fraudulent", "").strip() != annotation["corpusStratum"]:
            parser.error(f"row {row_id} changed source stratum")
        cases.append(
            {
                "id": annotation["id"],
                "source": "emscad_job_ad",
                "messages": [{"id": "m1", "role": "them", "text": text}],
                "expectedActions": annotation["expectedActions"],
                "expectedDisplay": "NO_COVERED_REQUEST",
                "expectedFindings": [],
            }
        )

    output = args.output.resolve()
    repo = Path(__file__).resolve().parents[2]
    if output == repo or repo in output.parents:
        parser.error("Refusing to write dataset-derived text inside the repository")
    output.write_text(json.dumps(cases, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(cases)} local-only cases to {output}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
