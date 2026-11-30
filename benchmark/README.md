# Evaluate the released OfferPause pipeline

This pilot measures whether the released application identifies three kinds of requests in hiring conversations. An empty action set, a request for clarification and an unavailable model have different implications. The report keeps their counts separate. The [study protocol](../docs/evaluation/external-benchmark.spec.md) defines the larger study. [Pilot results](results/README.md) describe the measured subset.

## Run a published dataset

With the prerequisites below and `OFFER_TEST_PROFILE` set, run either command from the repository root

```sh
bash benchmark/reproduce-corpus.sh emscad
bash benchmark/reproduce-corpus.sh enron
```

The [dataset report](results/README.md) lists the measured slices and the access decision for each remaining source

## Reproduce an application run

Use Node 24, Python 3, desktop Chrome and the dependencies installed by `npm ci`. Start in the repository root on the benchmark branch. The driver checks the tracked application sources, lockfile, package manifest and Vite configuration against release commit `477c9ade135b7779020ab2a9c25a1d922da1b7d4`. It compiles a separate browser entry with Vite and calls the released Firebase, language-gate and evidence-validation code. It does not modify or deploy the hosted application.

Configure the four public Firebase Web settings from `.env.example`. For private inference, supply a **dedicated test Chrome profile** with the English Prompt API model installed. Close other Chrome instances using that profile. The driver uses a loopback origin, blocks service workers and intercepts all page network requests. Only its in-memory HTML and JS routes are fulfilled. Chrome itself may contact its component updater. The SDK-reported source must be `ON_DEVICE` for a successful private result. Record the model identity and component version from the prepared profile separately.

```sh
mkdir -p benchmark/local
export OFFER_TEST_PROFILE=/absolute/path/to/dedicated-chrome-profile
fixture=benchmark/fixtures/checklist.json
out=benchmark/local
node benchmark/run.mjs private "$fixture" "$out/device.jsonl"
python3 benchmark/baseline.py --fixtures "$fixture" --output "$out/lexical.jsonl"
python3 benchmark/score.py --fixtures "$fixture" --predictions "$out/device.jsonl" \
  --route private --compare "$out/lexical.jsonl" --output "$out/score.json"
node benchmark/evidence.mjs "$out/device.jsonl"
```

Choose a new output path for each run. Each row records a case ID, actions, scope, source or error, latency in milliseconds, and the fixture digest. New runs also record message IDs and UTF-16 quote offsets. A sidecar records the browser and file revisions. Gold labels remain in the driver. A timeout ends the run to avoid overlapping requests: retain the partial artifact to diagnose it and use a new file for a fresh attempt. The scorer rejects incomplete runs. Review outcomes and error counts before comparing any accuracy figures.

The optional `approved` route accepts only the 24 checksum-pinned, author-written conversations. Use a separate Firebase project with App Check configured for its Hosting domain and explicitly set `OFFER_BENCH_PROJECT` to that project ID. The harness injects its benchmark page locally at the project origin so reCAPTCHA can perform normal attestation. It disables the browser's local model API for this route and allows the real SDK to make network requests. This can consume quota. Corpus inputs are ineligible.

## External inputs and diagnostics

- `benchmark/corpora/` contains pinned adapters. Prepare restricted text outside the repository or under the ignored `benchmark/local/`, review the permitted use, and run it only on the private route. Never substitute a dataset's scam label for the three OfferPause actions.
- `benchmark/nli/` evaluates native language-model inference separately. NLI correctness measures a different task from action extraction.
- `python3 -m unittest discover -s benchmark -p 'test_*.py'` checks the scorer and baseline. `npm run test:e2e -- --workers=2` covers the editor, consent, privacy and rendering against controlled browser responses.
