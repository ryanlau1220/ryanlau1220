---

title: Reliability and threat model
description: Trust boundaries, measurement windows, and resource budgets across the applications.
---

## Trust boundaries

- Owner identity and writes cross the browser-to-Diary boundary. The Worker checks the linked GitHub owner and request origin before accepting a write.
- Public access crosses a separate publication boundary. A public request receives only the content and destination authorized by the current D1 approval.
- Vectorize contains derived numerical representations. Search matches identify candidate revisions and must resolve through current authorization before they can inform an answer.
- Owner-requested image extraction sends the validated image to a model. The transcript and interpretation stay in the authenticated review flow. Saving a photo review does not approve an entry.
- Benchmark publication selects a versioned set of scalar measurements. Raw prompts, image reviews, and unpublished entries have no benchmark publication path.

| STRIDE category        | Safeguards and verification                                                                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spoofing               | Owner account verification, authenticated sessions, same-origin writes, and Turnstile for Agent. Test anonymous and non-owner boundaries.                                               |
| Tampering              | Optimistic draft versions, atomic approval and outbox writes, idempotent projections, and stale-revision checks. Test replacing and revoking an active revision.                        |
| Repudiation            | Approved versions, synchronization timestamps, immutable run identifiers, and deploy commit metadata. Review history retention before adding multiple owners.                           |
| Information disclosure | Per-destination approval, no-store content responses, private media, revalidated citations, and restricted benchmark fields. Run local authorization fixtures before public exposure.   |
| Denial of service      | Bounded uploads and tool requests, Agent rate limits, inference deadlines, outbox leases, and limited scheduled batches. Measure cold starts, concurrent load, and failures separately. |
| Elevation of privilege | Consumer bindings expose read-only methods. Browser clients cannot install tools or bypass owner authorization. Keep unreviewed packages outside production.                            |

## Candidate service measurements

Use UTC timestamps and record the environment, deployed SHA, denominator, and missing observations. Treat these as proposed targets until there is sufficient live measurement.

| Indicator                | Measurement                                                                                                                                                                 | Initial candidate                              |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Agent success            | Successful verified answers or valid refusals divided by admitted requests over a rolling 28-day window. Keep verification refusals and provider errors separately visible. | At least 99%                                   |
| Agent responsiveness     | Time from an admitted request to its first usable answer. Report progress-event latency separately.                                                                         | P95 at most 3 seconds                          |
| Publication availability | Time from accepted approval until each selected consumer returns that revision. Sample approval, replacement, and immediate revocation separately.                          | P95 at most 30 seconds                         |
| Diary upload success     | Valid accepted photo writes divided by valid upload attempts in 28 days. Record duration and rejected input separately.                                                     | At least 99%                                   |
| Public site availability | Successful public route checks divided by scheduled checks in 28 days.                                                                                                      | At least 99.9% for Portfolio and Documentation |

Begin with latency, traffic, errors, and saturation from Workers Analytics and model usage from Workers AI. Compare lab accessibility and performance separately from real-user Web Vitals. Report CI deployment outcomes against actual deliveries and recovery events.

The weekly validation run generates a CycloneDX 1.6 dependency inventory from the pnpm lockfile and retains it as a CI artifact with its source commit. It covers workspace resolution, including development dependencies. A shipped Worker inventory and build attestation would require capturing the actual release artifacts. Reproduce the inventory with `bash tools/sbom.sh` from `apps/`. [CycloneDX generator](https://github.com/cdxgen/cdxgen)

## Free-plan feasibility

D1's published free allocations include five million rows read and one hundred thousand rows written per day. The Vectorize free allocations include 30 million queried dimensions and five million stored dimensions monthly. Workers AI allocates 10,000 neurons per day. All are account-level considerations. Query volume, note count, cold starts, image inference, and other projects on the same account affect headroom.

R2 Standard includes a monthly free allocation of 10 GB-month, one million Class A operations, and ten million Class B operations. Track Diary photos and benchmark history together with other buckets on the account. During monthly review, record the window and compare storage, operations, and model usage with the plan allocations. The published allowances establish capacity. Account usage and billing records establish cost. [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

The Worker uses one Diary Cron Trigger, bounded vector jobs, and one vector for the leading passage of each approved revision. Keyword retrieval can still find a later passage when semantic search falls back. Measure rows read and tail latency as the corpus grows. A dedicated search index or richer passage chunking should have a measured justification. Confirm remaining account headroom before making claims about cost or availability.

Sources: [Google SRE](https://sre.google/books/), [STRIDE](https://learn.microsoft.com/en-us/azure/security/develop/threat-modeling-tool-threats), [OWASP ASVS](https://owasp.org/www-project-application-security-verification-standard/), [OWASP GenAI Security](https://genai.owasp.org/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [Vectorize pricing](https://developers.cloudflare.com/vectorize/platform/pricing/), [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/).
