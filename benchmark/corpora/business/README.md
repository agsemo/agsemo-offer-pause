# Enron Intent negative control

This adapter uses the manually verified `intent_neg` slice from `vseledkin/enron_intent_dataset_verified`, pinned to commit `766ea1bdd9d54875eff4b3ed229fc39ae4dc3c39`. The upstream repository includes an MIT license. Its README says these sentences derive from the Enron email corpus and were labeled as generally not requiring an action or response. That label is not gold for OfferPause's three hiring-request categories.

The adapter downloads the pinned artifact and verifies SHA-256. It excludes likely email addresses, URLs, telephone numbers, street addresses, email headers, and sentences with likely named entities, then draws a deterministic hash sample. Selection does not depend on OfferPause vocabulary or model output. The checked-in `sample-manifest.json` contains only source line IDs and provisional AI-reviewed labels, so the exact local fixture can be regenerated without committing message text. These labels are not independent human gold. The source's generic negative-intent label is not sufficient gold for OfferPause.

Run locally:

```sh
python3 benchmark/corpora/business/prepare_enron_intent_negatives.py
```

This writes unlabeled candidates to `/tmp/offerpause-enron-intent-negatives.json` for review. Regenerate the frozen sample with provisional labels using:

```sh
python3 benchmark/corpora/business/prepare_enron_intent_negatives.py \
  --reviewed-manifest benchmark/corpora/business/sample-manifest.json
```

The reviewed fixture defaults to `/tmp/offerpause-enron-intent-reviewed.json`. Generated source sentences must remain local and must never be committed, uploaded, or sent to cloud inference. A qualified human reviewer should confirm the labels before treating scores as human-labeled measurements. This small slice is a negative-control sample only. Report its source label separately and do not combine it with hiring-domain positive cases or describe it as an external hiring benchmark.
