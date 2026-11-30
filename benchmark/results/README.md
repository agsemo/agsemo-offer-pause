# Frozen-release pilot · November 30, 2026 (UTC)

We evaluated the product at `477c9ade135b7779020ab2a9c25a1d922da1b7d4`. Chrome 158.0.8127.88 on Linux x86-64 used the installed v3Nano base model `2025.06.30.1229` (component `2025.8.8.1141`). These are single-machine measurements. A model's answer passed the real application's evidence validator before it was counted as a successful response. Exact action-set accuracy includes every selected input in the denominator; a technical failure cannot earn credit. An exact empty set with unclear scope can earn action-set credit even though the UI requests clarification.

| Application slice | Exact action sets | Successful SDK results | Lexical reference exact | Both sides of a contrast correct |
| --- | ---: | ---: | ---: | ---: |
| 12 authored CheckList pairs, private | 12/24 | 22 ON_DEVICE | 16/24 | 1/12 (reference 4/12) |
| 24 EMSCAD job ads, private | 23/24 | 23 ON_DEVICE | 22/24 | — |
| 8 Enron Intent business sentences, private | 7/8 | 8 ON_DEVICE | 8/8 | — |
| Same CheckList pairs, exploratory approved route | 19/24 | 19 IN_CLOUD | 16/24 | 8/12 |

**The main device failure was warning after the requested action had been removed.** On the first CheckList pass, the device flagged all twelve positive cases (four per class). On the twelve contrasts it produced ten false action findings: three payments, four local executions and three ID disclosures. Two other negatives failed analysis. All thirteen responses with unclear scope still contained findings. The app returned zero successful “nothing found” dispositions on the twelve positives. This small authored sample does not establish a population miss rate.

The reference outscored the device on four additional cases overall. The two routes disagreed on action sets in 7/17 CheckList cases where both returned a validated answer; the remaining seven cases lacked at least one result. In the exploratory cloud run, 19 inputs returned the expected action set and five returned an unattributed analysis error, including two true ID requests. This run used the existing project before the dedicated-project guard was added. It is reported separately from the planned cloud benchmark. All external-corpus inputs stayed local.

**An extra device pass checked evidence spans.** The repeat produced 13/24 exact sets and one fully correct pair. On 11/12 positive cases the finding named the expected action and message. On 4/12 the quoted span contained the entire literal anchor selected by a second AI reader. Containment is stricter than semantic equivalence. The reader saw only messages and case IDs; its action labels agreed with the original AI-authored labels on all 24 cases. Neither pass is a human-validated holdout.

**The two external application slices test false alarms.** All retained ads and business sentences were provisionally labeled as having no covered action before inference. EMSCAD yielded sixteen understood empty responses, seven clarification responses and one error. On Enron the device returned four understood empty responses, three clarifications without findings, and one spurious local-execution finding with unclear scope. An earlier nine-row Enron selection was superseded after additional privacy review. The table uses only the fresh run on the eight-row final manifest. Neither slice contained a positive example, so recall is undefined. Job-ad fraud labels were used solely to select strata. Neither email nor ad text is included in these results.

## Native-model diagnostics

| Original task and sample | Correct / selected | Breakdown |
| --- | ---: | --- |
| ScoNe-NLI, single scoped negation | 6/16 | Entailment 5/8; neutral 1/8 |
| NaN-NLI, by construction and label | 21/32 | Entailment 10/13; contradiction 10/12; neutral 1/7; one unparseable response |

These runs called Chrome's native Prompt API, not OfferPause's action extractor. Each item started a new session. The model found the neutral relation least often on both selections. The samples have different class mixtures and are reported separately.

## Scope and artifacts

The JSON reports in this directory contain aggregate counts, denominators, class confusion counts and pairing results. The [runner instructions](../README.md) describe how to generate fresh predictions, and the [source inventory](../../docs/evaluation/external-sources.plan.json) records source-specific access and use decisions. The new lexical reference makes no model calls. It reproduced the historical detector's action sets on 24 development examples; those examples are excluded from the pilot metrics above.

The 300-item study, independent human labels, real multi-turn hiring excerpts, job-seeker study and Nano 4 verification remain outstanding. ScamBench, ICFD-31k, PreScam, PsyScam, FraudRecon and BBB provided no eligible inputs for this run. Microsoft's report is a scenario reference. Observed application errors before a validated response have no SDK-reported source.
