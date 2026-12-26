---

title: Agent answer evaluation
description: Run the versioned Agent fixtures and review the evidence behind the answers.
---

The answer dataset covers supported facts, follow-ups, questions outside scope, and responses that need to handle untrusted instructions. The same fixture set runs through the existing evaluation script and the optional Promptfoo adapter.

From `apps/`, start the local Agent Worker with its documented Turnstile test keys and run `pnpm --filter personal-agent eval:promptfoo` with Node.js 24.15 or later on the 24 release line. Set `AGENT_EVAL_CASE=identity` to run one fixture. The default endpoint is `http://127.0.0.1:3002`. Use `AGENT_EVAL_URL` for a different loopback endpoint. Live local runs consume the configured Workers AI quota. The adapter was verified with a synthetic local response.

Mechanical checks verify that required evidence was retrieved, citations refer to the evidence returned by Agent, and selected passages appear when expected. Unsupported fixtures must return an ungrounded response without citations. Review each answer manually for factual accuracy, citation support, scope, and unsupported assumptions before reporting accuracy. Keep raw prompts and answers in local evaluation reports. [Promptfoo JavaScript providers](https://www.promptfoo.dev/docs/providers/custom-api/)

## December 25, 2026 evaluation

The 19-case run used an isolated local Worker and live Workers AI. Eighteen cases passed the mechanical checks on the first attempt. One request was interrupted by a local Worker reload during a build and passed when retried. Review of the answers identified a degree start date worded as a future event. A targeted repeat with the UTC date included in the model context described the study period as ongoing.

The 18 completed first-attempt cases reported a median Worker answer duration of 9.54 s and a maximum of 22.97 s. The interval starts after request admission and ends at the completed answer or refusal.

In a separate three-request AG-UI lab sample, the first run event arrived in 23–80 ms. The structured catalogue answer arrived in 84 ms. The two generated answers arrived in 17.94 s and 19.57 s, beyond the provisional three-second target. The usable answer is the first validated answer snapshot, after citation checks.

## Parallel retrieval check

The work-history, salary, and prompt-injection fixtures used live Workers AI and Vectorize through a local harness. Median retrieval fell from 1.38 s to 1.22 s when the question embedding and index freshness check ran concurrently. Both builds passed all three mechanical checks. Manual review confirmed that the work-history answer cited the resume and that the other two responses refused unsupported requests. Generation time varied across the runs, and the sample is too small to establish an end-to-end speedup.

## Shorter generated answers

A local before-and-after sample used the same live Workers AI model, static corpus, and Vectorize index. Each build answered the identity, internship, education, PromptPlay contributions, and Malay education fixtures once. Median response time fell from 9.49 s to 4.53 s. Median model generation time fell from 7.84 s to 3.35 s. All five answers passed the citation checks in both builds. Individual response times in the optimized sample ranged from 2.63 s to 7.58 s. The optimized build also declined the salary question and rejected the unsupported premise in the conversation-history fixture.

The optimized Worker asks for references to numbered evidence passages and builds the interface itself. The sample used synthetic request admission and did not include calls to the Diary service. A separate Worker test verifies that Diary retrieval can start before the static index check finishes.

All 19 live fixtures met their mechanical checks after a targeted fix and rerun of the projects fixture. That fixture cited more than eight valid passages, so the Worker now validates every reference and accepts multiple references to a source. Two successful reruns of that fixture took 9.67 s and 10.68 s.

## Broad projects lookup

Agent answers standalone questions such as “What projects has Ryan built?” directly from the approved résumé. The answer uses the résumé’s wording for the contributions and cites its project experience and awards sections. The fixture checks passages for APU-ASC, PromptPlay, Nexus Net, and GammaShield across both citations. Qualified questions still use retrieval and model citation validation.

In a local Worker harness with simulated request admission, 20 requests to each of the JSON and AG-UI endpoints passed the citation and contribution checks. Complete responses took at most 13 ms on the JSON endpoint and 6 ms on AG-UI. These timings cover the Worker and response serialization. Production network and Turnstile timings were outside the measurement.

## Full evaluation after expanding approved-source lookups

A baseline run passed all 19 fixtures, with nine responses above five seconds and a median of 4.89 s. The slow fixtures covered the profile summary, work history and internship follow-up, education in Chinese and Malay, résumé language membership, guestbook safeguards, and PromptPlay contributions. Those answers now use the approved résumé or setup documentation directly. All nine took at most 18 ms across two repeat runs.

Both repeat runs passed all 19 fixtures. Their median response times were 3 ms and 1 ms, and their slowest responses took 4.16 s and 3.34 s. An additional run exposed a long model delay on the observability answer, which now quotes the APU-ASC résumé passage directly. In the final full run, all 19 fixtures passed and the observability answer took 1 ms. Eighteen responses finished within five seconds. The refusal of an unsupported premise took 5.22 s, including 4.10 s in live model generation.

The baseline and repeats used an isolated local harness with live Workers AI and Vectorize, simulated admission, and no Diary service calls. Response timings use a monotonic clock. Model citation validation and Diary source revalidation still apply to generated answers.
