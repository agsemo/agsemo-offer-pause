# OfferPause evaluation on external datasets

We ran the released application on two published datasets from the source register – EMSCAD job ads and Enron Intent business correspondence

The reviewed samples contain 32 texts and zero requests to advance personal funds, run supplied software or send an ID in chat, so they measure false warnings and leave detection of genuine requests in external correspondence unmeasured

## What the application returned

| Dataset and input | OfferPause on device | Keyword baseline | Evidence |
| --- | --- | --- | --- |
| [EMSCAD](https://doi.org/10.3390/fi9010006) – 24 complete descriptions from 17,880 ads, 12 from each original fraud stratum | 16 empty results, 7 requests for clarification, 1 analysis error, zero warnings | 2 false payment warnings, 22 correct empty sets | [Selected job IDs](../fixtures/external.json) · [Device counts](emscad-device.json) · [Baseline](emscad-baseline.json) |
| [Enron Intent](https://github.com/vseledkin/enron_intent_dataset_verified/tree/766ea1bdd9d54875eff4b3ed229fc39ae4dc3c39) – 8 privacy-screened sentences from the 2,403-line negative-intent file | 4 empty results, 3 requests for clarification, 1 false local-execution warning | 8 correct empty sets | [Selected line IDs](../corpora/business/sample-manifest.json) · [Device counts](enron-device.json) · [Baseline](enron-baseline.json) |

An AI reviewer assigned the expected OfferPause actions before the final device pass, the original fraud and intent labels describe different tasks, and independent human review remains open

For action-set scoring a clarification with zero findings matches an empty reference, while a technical error earns no credit – this gives EMSCAD 23/24 exact sets and Enron 7/8

## Reproduce either dataset

Start in the root of this PR checkout with Node 24, Python 3, curl, the public Firebase settings from the example environment file and a dedicated desktop Chrome profile with its English local model installed and the browser closed [Setup](../README.md)

```sh
npm ci
export OFFER_TEST_PROFILE=/absolute/path/to/prepared-chrome-profile
bash benchmark/reproduce-corpus.sh emscad
bash benchmark/reproduce-corpus.sh enron
```

Each command fetches a pinned source, reconstructs the reviewed sample, checks its SHA-256 against the published run and sends each conversation through the application's private Firebase AI Logic path with external page requests blocked

The last line gives the path to the new local JSON report with the input digest, exact action sets, per-class errors, SDK source and lexical comparison – the inputs and expected labels are reproducible, model outputs can vary between runs [Runner](../reproduce-corpus.sh)

The published pilot used [OfferPause v0.1.0](https://github.com/agsemo/agsemo-offer-pause/tree/477c9ade135b7779020ab2a9c25a1d922da1b7d4), Chrome 158.0.8127.88 on Linux x86-64 and v3Nano `2025.06.30.1229` on November 30, 2026 UTC

We reran both commands against the pinned inputs and obtained 24/24 exact sets on EMSCAD with no errors and 7/8 on Enron with one analysis error and zero false warnings, the keyword baseline reproduced 22/24 and 8/8 respectively [EMSCAD replay](emscad-device-replay.json) · [Enron replay](enron-device-replay.json)

## Other sources in the register

| Source | Check it supports | What was actually measured or missing |
| --- | --- | --- |
| [ScamBench](https://huggingface.co/datasets/Shouninger/ScamBench) | Extract requests from English employment messages | Gated data, access was unavailable for this run |
| [ICFD-31k](https://huggingface.co/datasets/rishia2220/icfd-31k) | Detect a hiring request using only the dialogue up to that turn | Gated source conversations, access was unavailable |
| [PreScam](https://arxiv.org/html/2605.12243v1) | Check what the candidate could know before later turns | The paper describes reconstructed reports, we could not verify an accessible sample with attributed turns and permission to use them |
| [PsyScam](https://github.com/KiteFlyKid/PsyScam) | Distinguish an attributed request from a victim's retelling | The public material has personal data, an eligible attributed sample and usage terms remain unverified |
| [FraudRecon](https://huggingface.co/datasets/jensenlx/FraudRecon) | Test the English application's refusal on Chinese input | Gated Chinese-language release, no refusal run |
| [BBB Scam Tracker](https://www.bbb.org/terms-of-use) | Test reported incidents with the hindsight details removed | Aggregation permission was unavailable |
| [ScoNe-NLI](https://github.com/selenashe/ScoNe/tree/b02532a2f4185c6118a57a148455e0750592d8c8) | Classify entailment under negation using the native Chrome model | 6/16 correct, including 1/8 neutral cases · [Reproduce](../nli/README.md) · [Counts](scone-nli.json) |
| [NaN-NLI](https://huggingface.co/datasets/joey234/nan-nli/tree/bb4424259da93902b3ec2ece55a744f23d0793d0) | Classify premise and hypothesis pairs across negative constructions | 21/32 correct, including 1/7 neutral cases and one unparseable answer overall · [Reproduce](../nli/nan-README.md) · [Counts](nan-nli.json) |
| [CheckList](https://github.com/marcotcr/checklist) | Change one detail of a request and check whether the application changes its answer | We wrote 12 pairs for OfferPause using this method · [Inputs](../fixtures/checklist.json) · [Reproduce](../README.md) |

The two NLI datasets exercise Chrome's language model directly with an entailment prompt, so their scores describe model behaviour on a different task

Microsoft's Contagious Interview report supplied the local-software interview scenario, with no labeled dataset or separate score [Microsoft report](https://www.microsoft.com/en-us/security/blog/2026/03/11/contagious-interview-malware-delivered-through-fake-developer-job-interviews/)

## What happened when the request changed

On the authored CheckList pairs the device detected all 12 positive requests, then produced 10 false warnings and 2 errors on the 12 counterparts – both sides were correct in 1/12 pairs for the device and 4/12 for the keyword baseline [Device results](checklist-device.json) · [Baseline](checklist-baseline.json)

On a second pass the device matched 13/24 action sets versus 12/24 on the first pass, and on 4/12 positive cases its quote contained the entire literal anchor selected by a second AI reader – shorter equivalent wording can fail this measure [Repeat](checklist-device-repeat.json) · [Quote check](checklist-evidence.json)

An exploratory run on the same authored inputs returned 19 correct cloud answers and 5 analysis errors, using the existing Firebase project before the dedicated-project restriction was added [Cloud results](checklist-exploratory-cloud.json)

The next test that answers the open product question needs external hiring conversations with actual payment, local-execution and ID requests, labeled before inference, with misses counted separately for each action [Study protocol](../../docs/evaluation/external-benchmark.spec.md) · [Source revisions and access decisions](../../docs/evaluation/external-sources.plan.json)
