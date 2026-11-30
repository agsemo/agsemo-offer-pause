# NaN-NLI local model diagnostic

This lane evaluates the browser's native Prompt API model on the original NaN-NLI premise–hypothesis task. It diagnoses NLI and negation handling by the model. It does not measure OfferPause's hiring-request detection, Firebase AI Logic routing, or the user's full product experience.

## Pinned source and data terms

- Dataset: [joey234/nan-nli on Hugging Face](https://huggingface.co/datasets/joey234/nan-nli), file `nan.csv`
- Immutable repository revision: `bb4424259da93902b3ec2ece55a744f23d0793d0`
- CSV SHA-256: `533cd0a169662834a5bcbb6c064472e52b549424f43164cd7eabc087bfd6e89c`
- Paper: Truong et al., [Not another Negation Benchmark: The NaN-NLI Test Suite for Sub-clausal Negation](https://aclanthology.org/2022.aacl-main.65/), AACL-IJCNLP 2022
- The Hugging Face dataset metadata declares CC BY-SA 4.0. Its dataset card's detailed licensing section is unfilled, and the paper says the authors collected premise sentences from Pullum and Huddleston (2002), a Cambridge University Press book. This repository therefore does not redistribute the premise or hypothesis text. The preparation script downloads the pinned source for a local run and checks its SHA-256 before selection.

## Deterministic selection

Run from the product repository root:

```sh
python3 benchmark/nli/nan-prepare.py
```

The script writes `/tmp/nan-nli-selection.json`. It selects the first source row, in upstream CSV order, for each available `Construction` × `label` stratum. At the pinned revision this produces 32 examples across all 13 constructions and the labels available for each. Each item retains the original NLI label, source row ordinal, construction annotations, premise and hypothesis feature annotations. The input is hash-pinned, so the selection can be reproduced without copying source text into this repository.

## Run and interpret

With a compatible desktop Chrome profile whose Prompt API model is already available:

```sh
OFFER_NLI_PROFILE=/path/to/chrome-profile \
  node benchmark/nli/run.mjs /tmp/nan-nli-selection.json /tmp/nan-nli-results.json
```

The runner uses the browser's native Prompt API and asks for the original three-way NLI label: `entailment`, `contradiction`, or `neutral`. Inspect `modelAvailability`, evaluated count, exact accuracy by label, errors, and individual outputs in the local result file. Record Chrome version, channel, model component and run date alongside any aggregate result. A successful native Prompt API call does not identify a Gemini Nano generation unless browser component diagnostics establish it.

Keep the downloaded source and per-example results in the local evaluation environment. Publish aggregate counts and the source revision/hash, not the source sentences or model response file. Do not send this dataset to cloud inference. Do not combine this diagnostic score with OfferPause task metrics.
