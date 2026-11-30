#!/usr/bin/env bash
# Run from the repository root with its npm dependencies installed
set -euo pipefail
umask 077

case "${1:-}" in
  emscad|enron) corpus=$1 ;;
  *) echo 'Usage: bash benchmark/reproduce-corpus.sh emscad|enron' >&2; exit 2 ;;
esac
: "${OFFER_TEST_PROFILE:?Set OFFER_TEST_PROFILE to a prepared test Chrome profile}"
out=$(mktemp -d)
fixture="$out/fixture.json"
if [[ $corpus == emscad ]]; then
  curl -fsSL --retry 2 'https://huggingface.co/datasets/victor/real-or-fake-fake-jobposting-prediction/resolve/a751f55136a26da3c36e26aa207a9e187ca24b45/fake_job_postings.csv' -o "$out/source.csv"
  python3 benchmark/corpora/prepare_emscad.py "$out/source.csv" --output "$fixture"
else
  python3 benchmark/corpora/business/prepare_enron_intent_negatives.py --reviewed-manifest benchmark/corpora/business/sample-manifest.json --output "$fixture"
fi

python3 - "$fixture" "benchmark/results/$corpus-device.json" <<'PY'
import hashlib, json, sys
from pathlib import Path
fixture, historical = map(Path, sys.argv[1:])
if hashlib.sha256(fixture.read_bytes()).hexdigest() != json.loads(historical.read_bytes())['fixtureSha256']:
    raise SystemExit('Selected inputs or labels differ from the published run')
PY

node benchmark/run.mjs private "$fixture" "$out/device.jsonl"
python3 benchmark/baseline.py --fixtures "$fixture" --output "$out/baseline.jsonl"
python3 benchmark/score.py --fixtures "$fixture" --route private --predictions "$out/device.jsonl" --compare "$out/baseline.jsonl" --output "$out/result.json"
python3 - "$out/result.json" <<'PY'
import json, sys
report = json.load(open(sys.argv[1]))
n = report['denominator']
print(f"Exact actions: {report['exactActionSet']['correct']}/{n}; lexical: {report['comparison']['baselineExact']}/{n}")
print(f"SDK sources: {report['sourceCounts']}; errors: {report['errorRowsWithoutSource']}")
print('Full local report:', sys.argv[1])
PY
