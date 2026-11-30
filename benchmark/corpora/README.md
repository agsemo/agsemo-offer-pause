# Prepare external application inputs

The adapters verify exact artifacts and reconstruct reviewed inputs locally. The two slices contain only negative labels for the three OfferPause actions. A job posting originally labeled fraudulent can still contain no request for any of the three actions. Results from business email and job ads have separate denominators.

For EMSCAD, obtain the CSV from the pinned mirror and run the adapter from the repository root:

```sh
curl -fL 'https://huggingface.co/datasets/victor/real-or-fake-fake-jobposting-prediction/resolve/a751f55136a26da3c36e26aa207a9e187ca24b45/fake_job_postings.csv' -o /tmp/emscad.csv
python3 benchmark/corpora/prepare_emscad.py /tmp/emscad.csv --output /tmp/offer-emscad-fixture.json
```

The [manifest](../fixtures/external.json) records the source hash, row IDs, selection and provisional labels. The 24 inputs generated for the pilot had SHA-256 `43aa3773f7043526bd896724f1a4f02b6a87a167d5cc67433715e4fb01225b30`. A single AI reviewer labeled the descriptions with knowledge of the source strata. The mirror declares CC0; a separate license for the original ad text was not established. The pilot used local processing and publishes only aggregates.

For Enron Intent, use the [reviewed-manifest procedure](business/README.md). With either fixture, set `fixture` to the generated JSON path and follow the private-run and scorer commands in the [runner guide](../README.md). The evidence-anchor command in that guide applies only to the authored CheckList fixture.
