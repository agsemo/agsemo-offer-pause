#!/usr/bin/env python3
"""Fetch a pinned NaN-NLI release and prepare a local, stratified NLI probe."""

import argparse
import csv
import hashlib
import json
import urllib.request
from collections import defaultdict
from pathlib import Path

REVISION = "bb4424259da93902b3ec2ece55a744f23d0793d0"
SOURCE_URL = (
    "https://huggingface.co/datasets/joey234/nan-nli/resolve/"
    f"{REVISION}/nan.csv"
)
SOURCE_SHA256 = "533cd0a169662834a5bcbb6c064472e52b549424f43164cd7eabc087bfd6e89c"
DEFAULT_OUTPUT = Path("/tmp/nan-nli-selection.json")

FEATURE_COLUMNS = [
    "P-Verbal",
    "P-Non-verbal",
    "P-Analytic",
    "P-Synthetic",
    "P-Clausal",
    "P-Sub-clausal",
    "P-Ordinary",
    "P-Meta-linguistic",
    "H-Verbal",
    "H-Non-verbal",
    "H-Analytic",
    "H-Synthetic",
    "H-Clausal",
    "H-Sub-clausal",
    "H-Ordinary",
    "H-Meta-linguistic",
    "Construction",
    "Construction Subtype",
    "Indefinite quantifier change",
    "Negator addition or deletion",
    "Negator position change",
    "Clause or sub-clause deletion",
    "Negator token change",
    "Comparative quantifier change",
    "Focus particle change",
    "Lexical change",
    "Numerical quantifier change",
    "Syntactical changes",
    "Quantification",
]


def fetch_source(path: Path) -> bytes:
    request = urllib.request.Request(
        SOURCE_URL,
        headers={"User-Agent": "OfferPause-NaN-NLI-evaluation/1.0"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        data = response.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != SOURCE_SHA256:
        raise ValueError(f"Pinned CSV digest mismatch: {digest}")
    path.write_bytes(data)
    return data


def feature_value(value: str):
    if not value:
        return None
    if value in {"0", "0.0"}:
        return 0
    if value in {"1", "1.0"}:
        return 1
    return value


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--source-file", type=Path)
    args = parser.parse_args()

    raw = args.source_file.read_bytes() if args.source_file else fetch_source(
        Path("/tmp/nan-nli-source.csv")
    )
    digest = hashlib.sha256(raw).hexdigest()
    if digest != SOURCE_SHA256:
        raise ValueError(f"Pinned CSV digest mismatch: {digest}")

    text = raw.decode("utf-8-sig")
    rows = [row for row in csv.DictReader(text.splitlines()) if row.get("premise")]
    required = {"premise", "hypothesis", "label", *FEATURE_COLUMNS}
    missing = required.difference(rows[0] if rows else {})
    if missing:
        raise ValueError(f"NaN-NLI CSV is missing fields: {sorted(missing)}")
    labels = {"entailment", "contradiction", "neutral"}
    if any(row["label"] not in labels for row in rows):
        raise ValueError("NaN-NLI CSV contains an unexpected NLI label")

    strata = defaultdict(list)
    for source_row, row in enumerate(rows, start=1):
        strata[(row["Construction"], row["label"])].append((source_row, row))

    # Select the first original row in each construction-by-label stratum.
    # This includes every construction and every label available for it.
    selected = []
    for (construction, label), entries in sorted(strata.items()):
        source_row, row = entries[0]
        features = {column: feature_value(row[column]) for column in FEATURE_COLUMNS}
        selected.append(
            {
                "id": f"nan-row-{source_row:03d}",
                "sourceRow": source_row,
                "premise": row["premise"],
                "hypothesis": row["hypothesis"],
                "gold": label,
                "features": features,
                "source": "nan_nli",
            }
        )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(selected, ensure_ascii=False, indent=2) + "\n")
    print(
        json.dumps(
            {
                "output": str(args.output),
                "upstream": SOURCE_URL,
                "revision": REVISION,
                "sha256": digest,
                "upstreamRows": len(rows),
                "selectedRows": len(selected),
                "constructionStrata": len({row["features"]["Construction"] for row in selected}),
                "selection": "first source row per construction-by-gold-label stratum",
                "modelResults": "not run by this preparation script",
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
