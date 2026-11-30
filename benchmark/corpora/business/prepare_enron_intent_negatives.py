#!/usr/bin/env python3
"""Create a local, privacy-filtered Enron Intent negative-control fixture.

This utility downloads one pinned upstream file and writes only to the caller's
chosen local path. It never uploads conversations. Do not commit generated text.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import urllib.request
from pathlib import Path


UPSTREAM_COMMIT = "766ea1bdd9d54875eff4b3ed229fc39ae4dc3c39"
UPSTREAM_URL = (
    "https://raw.githubusercontent.com/vseledkin/"
    f"enron_intent_dataset_verified/{UPSTREAM_COMMIT}/intent_neg"
)
UPSTREAM_SHA256 = "12918292940900c6b8b802dcb32062ee5d83242750c0dad6f8231de6bf87aacb"

CONTACT_OR_PERSONAL = re.compile(
    r"(?:\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b|https?://|www\.|"
    r"\b(?:\+?\d[\d ()-]{7,}\d)\b|"
    r"\b\d{1,5}\s+[A-Z][a-z]+\s+(?:Street|St|Road|Rd|Avenue|Ave|Lane|Ln)\b|"
    r"\b(?:ssn|social security number)\b)",
    re.IGNORECASE,
)
COMMON_CAPITALIZED = {
    "A", "An", "And", "As", "At", "But", "For", "From", "He", "I",
    "Before", "If", "In", "It", "My", "No", "Not", "Of", "On", "Or", "Please", "She",
    "So", "That", "The", "Their", "They", "This", "To", "We", "What",
    "When", "Where", "Which", "Who", "Why", "You", "Your",
}
PROPER_WORD = re.compile(r"\b[A-Z][A-Za-z'-]*\b")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def privacy_safe_record(line: str) -> bool:
    text = line.strip()
    if not 35 <= len(text) <= 350 or not text.isascii():
        return False
    if CONTACT_OR_PERSONAL.search(text) or "@" in text:
        return False
    # Exclude signatures, headers, and likely named people/entities rather than
    # attempting to anonymize them with a weak name recognizer.
    if re.search(r"\b(?:from|to|cc|subject):", text, re.IGNORECASE):
        return False
    capitalized = PROPER_WORD.findall(text)
    if capitalized and capitalized[0] not in COMMON_CAPITALIZED:
        return False
    if any(word not in COMMON_CAPITALIZED for word in capitalized[1:]):
        return False
    return True


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Local output path. Keep the generated fixture out of Git.",
    )
    parser.add_argument("--limit", type=int, default=12)
    parser.add_argument(
        "--reviewed-manifest",
        type=Path,
        help="Regenerate a manually reviewed sample from IDs and labels.",
    )
    args = parser.parse_args()
    if not 1 <= args.limit <= 30:
        parser.error("--limit must be between 1 and 30")

    request = urllib.request.Request(
        UPSTREAM_URL, headers={"User-Agent": "OfferPause-local-benchmark/1.0"}
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        artifact = response.read()
    actual_sha = sha256(artifact)
    if actual_sha != UPSTREAM_SHA256:
        raise SystemExit(f"Pinned source hash mismatch: {actual_sha}")

    lines = artifact.decode("utf-8").splitlines()
    candidates = None
    manifest = None
    if args.reviewed_manifest:
        manifest = json.loads(args.reviewed_manifest.read_text())
        if (
            manifest.get("sourceCommit") != UPSTREAM_COMMIT
            or manifest.get("sourceSha256") != actual_sha
            or not isinstance(manifest.get("cases"), list)
        ):
            raise SystemExit("Reviewed manifest does not match the pinned source.")
        cases = []
        for item in manifest["cases"]:
            line_number = item.get("sourceLine")
            labels = item.get("expectedActions")
            if (
                not isinstance(line_number, int)
                or not 1 <= line_number <= len(lines)
                or not isinstance(labels, list)
                or any(label not in {"ADVANCE_PAYMENT", "LOCAL_EXECUTION", "ID_IN_CHAT"} for label in labels)
            ):
                raise SystemExit("Reviewed manifest has an invalid case or label.")
            text = lines[line_number - 1].strip()
            if not privacy_safe_record(text):
                raise SystemExit(f"Source line {line_number} no longer passes privacy screening.")
            cases.append(
                {
                    "id": item["id"],
                    "messages": [{"id": "m1", "role": "them", "text": text}],
                    "expectedActions": labels,
                    "source": "enron_intent_negative_control",
                }
            )
        output_path = args.output or Path("/tmp/offerpause-enron-intent-reviewed.json")
    else:
        if not 1 <= args.limit <= 30:
            parser.error("--limit must be between 1 and 30")
        candidates = [
            (number, line.strip())
            for number, line in enumerate(lines, start=1)
            if privacy_safe_record(line)
        ]
        # Select only by stable line-id hash after privacy filtering. The sample
        # is not selected on OfferPause vocabulary or model output.
        candidates.sort(
            key=lambda item: hashlib.sha256(
                f"offerpause-enron-intent-neg-v1:{item[0]}".encode()
            ).hexdigest()
        )
        selected = candidates[: args.limit]
        cases = [
            {
                "id": f"enron_intent_neg_{number:04d}",
                "messages": [{"id": "m1", "role": "them", "text": text}],
                "expectedActions": None,
                "source": "enron_intent_negative_control",
                "sourceLine": source_line,
            }
            for number, (source_line, text) in enumerate(selected, start=1)
        ]
        output_path = args.output or Path("/tmp/offerpause-enron-intent-negatives.json")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(cases, ensure_ascii=False, indent=2) + "\n")
    print(
        json.dumps(
            {
                "sourceCommit": UPSTREAM_COMMIT,
                "sourceSha256": actual_sha,
                "sourceLines": len(lines),
                "privacyFilteredCandidates": len(candidates) if candidates is not None else None,
                "selected": len(cases),
                "labelingRequired": manifest is None,
                "reviewerType": manifest.get("reviewerType") if manifest else None,
                "output": str(output_path),
                "outputSha256": sha256(output_path.read_bytes()),
                "messagesPrinted": False,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
