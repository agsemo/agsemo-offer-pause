# Native model negation diagnostic

This experiment measures the browser's Prompt API model on natural language inference pairs. It does not measure OfferPause's request extraction, quote grounding, recommendations, or user outcomes.

## ScoNe-NLI sample

The source is the `one_scoped` test split at commit `b02532a2f4185c6118a57a148455e0750592d8c8` of [ScoNe](https://github.com/selenashe/ScoNe). The repository identifies its license as CC0-1.0. The source CSV SHA-256 is `58d18c16f62c693c450e817aa5d291e83f92527e1aab823c466132a4f7ac22f6`. This experiment uses the single `one_scoped.csv` file, which contains 200 rows and two gold labels, entailment and neutral.

No corpus text is committed. Download the file at the pinned revision into `/tmp`, verify its SHA, and select eight rows from each available label with the recorded seed:

```sh
curl -fsSL https://raw.githubusercontent.com/selenashe/ScoNe/b02532a2f4185c6118a57a148455e0750592d8c8/scone_nli/test/one_scoped.csv -o /tmp/scone-one-scoped.csv
python3 benchmark/nli/prepare_scone.py --source-file /tmp/scone-one-scoped.csv
```

The selector writes the private text fixture to `/tmp/offerpause-scone-selection.json` and prints its checksum.

## NaN-NLI sample

An additional diagnostic uses the NaN-NLI construction categories. Its pinned source and licensing limitation are documented in [nan-README.md](./nan-README.md). Because the dataset card does not resolve source-text rights, no premise or hypothesis text is committed. Fetch and prepare its local selection with:

```sh
python3 benchmark/nli/nan-prepare.py
```

## Run

Use a dedicated Chrome profile with a locally installed model. The profile should contain only the model assets and the minimum browser model metadata needed to make the Prompt API available. The runner serves one in-memory HTML page at loopback, blocks page requests to all other origins, creates a fresh model session from a Playwright button click for each item, and applies a 30-second per-item limit. Results, including item IDs and labels, are written locally to `/tmp` and must not be committed.

```sh
OFFER_NLI_PROFILE=/tmp/isolated-model-profile \
  node benchmark/nli/run.mjs /tmp/offerpause-scone-selection.json /tmp/offerpause-scone-results.json
```

Replace the input and output paths with `/tmp/nan-nli-selection.json` and `/tmp/nan-nli-results.json` to run the NaN-NLI selection.

Report selected, attempted, parsed, and correct counts by label. Retain the full selected denominator when timeouts prevent later cases from running. Record the Chrome version, model identity/version from Chrome's on-device diagnostics, source revision, CSV and selection hashes, and exact runner commit with the aggregate. The parser accepts only one complete label and does not extract a label from a longer response.

## Interpretation

An NLI score describes the model's entailment and negation behavior on this sample. It cannot be presented as the app's accuracy. OfferPause additionally classifies a requested action, identifies its speaker, grounds a verbatim quote, selects a fixed recommendation, and decides when to abstain. Evaluate those behaviors separately on an app-level set.
