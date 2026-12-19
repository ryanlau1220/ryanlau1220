---

title: Measurement methodology
description: Reproduce baseline measurements and interpret proposed engineering targets.
---

Record the commit, environment, dataset version, model version when applicable, workload, sample size, and units with every measurement. Compare runs with equivalent inputs and resource limits. Mark unavailable measurements explicitly and describe any manual comparator or synthetic workload.

For retrieval, report Recall@1, Recall@3, and Recall@5 over labelled answerable questions. Record how often unanswerable questions reach inference. Evaluate factual accuracy and citation support separately using manually checked answers.

For publication, measure elapsed time from the accepted approval to availability through each authorized consumer. Report P95 with the sample size and distinguish search indexing from authorization. Check draft isolation and revocation against public pages, feeds, metadata, media, and stale search results before public rollout.

## Agent retrieval baseline

On commit `619bad19`, native keyword retrieval was measured locally with the repository's 57 labelled retrieval questions. The run made no inference or Vectorize calls.

| Measurement                                    | Result        |
| ---------------------------------------------- | ------------- |
| Recall@1                                       | 26/49 (53.1%) |
| Recall@3                                       | 32/49 (65.3%) |
| Recall@5                                       | 33/49 (67.3%) |
| Unanswerable questions that retrieved evidence | 3/8           |

From `apps/`, run `pnpm --filter personal-agent eval:retrieval --offline` to reproduce the keyword measurements. The report identifies its dataset by SHA-256. The native hybrid benchmark uses Workers AI and Vectorize and requires independent credentials and quota.
