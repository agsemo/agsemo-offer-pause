#!/usr/bin/env python3
"""Select a reproducible local ScoNe-NLI sample without copying corpus text."""

import argparse
import csv
import hashlib
import json
import random
from pathlib import Path

UPSTREAM_COMMIT = "b02532a2f4185c6118a57a148455e0750592d8c8"
SOURCE_PATH = "scone_nli/test/one_scoped.csv"
SOURCE_SHA256 = "58d18c16f62c693c450e817aa5d291e83f92527e1aab823c466132a4f7ac22f6"
SEED = 20261130
PER_LABEL = 8


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-file", required=True, type=Path)
    parser.add_argument("--output", type=Path, default=Path("/tmp/offerpause-scone-selection.json"))
    args = parser.parse_args()

    raw = args.source_file.read_bytes()
    actual_sha = hashlib.sha256(raw).hexdigest()
    if actual_sha != SOURCE_SHA256:
        raise SystemExit(f"Unexpected source SHA-256: {actual_sha}")

    with args.source_file.open(newline="", encoding="utf-8") as source:
        rows = list(csv.DictReader(source))
    groups: dict[str, list[dict[str, str]]] = {}
    for row in rows:
        groups.setdefault(row["gold_label"], []).append(row)

    rng = random.Random(SEED)
    selected = []
    for label in sorted(groups):
        sample = rng.sample(groups[label], min(PER_LABEL, len(groups[label])))
        selected.extend(sample)
    selected.sort(key=lambda row: int(row[""]))

    output = [
        {
            "id": f"one_scoped_test_{row['']}",
            "premise": row["sentence1"],
            "hypothesis": row["sentence2"],
            "gold": row["gold_label"],
        }
        for row in selected
    ]
    args.output.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "upstreamCommit": UPSTREAM_COMMIT,
        "sourcePath": SOURCE_PATH,
        "sourceSha256": SOURCE_SHA256,
        "seed": SEED,
        "selectedPerLabel": PER_LABEL,
        "selected": len(output),
        "counts": {label: sum(item["gold"] == label for item in output) for label in sorted(groups)},
        "selectionSha256": hashlib.sha256(args.output.read_bytes()).hexdigest(),
        "output": str(args.output),
    }))


if __name__ == "__main__":
    main()
