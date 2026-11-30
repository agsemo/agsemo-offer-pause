# Behavioral checklist fixture

`checklist.json` contains 12 author-written English contrast pairs (24 one-message conversations) covering requests to pay upfront, execute supplied software locally, and send identity documents in chat. Each pair changes one decision-relevant factor such as negation, speaker, payer, execution environment, timing, or disclosure channel.

The cases and expected action labels were authored and frozen before any model run. They are synthetic test material, not quotations from a corpus, independently authored holdout examples, or evidence of user-study validation. `source` is `checklist` for every row. An empty `expectedActions` array means no supported action is requested by the other speaker at the end of the conversation. These labels concern the requested action only, not whether an employer or request is fraudulent.

Report per-class results on all 24 cases and paired consistency separately. A pair counts as correct only when both sides have the exact expected action set. Do not merge this suite with external corpora or historical development fixtures.

A second AI reader independently reviewed the messages without access to the first labels or predictions. Its separate labels and literal anchors are in `checklist-label-review.json`. The supplementary device run tests whether a validated quote contains the full anchor; shorter equivalent wording can fail this strict check.
