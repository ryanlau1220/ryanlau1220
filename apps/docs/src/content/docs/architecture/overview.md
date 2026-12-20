---

title: System architecture
description: Application responsibilities and knowledge publication boundaries.
---

The Diary owner records and approves knowledge. Visitors use Portfolio to discover selected work, Diary to read approved entries, and Agent to ask questions about published evidence. Documentation publishes engineering decisions and approved measurement summaries.

| Container        | Responsibility                                                                    | Data                                                                  |
| ---------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Diary Worker     | Owner authentication, draft editing, approval, revocation, and public Diary reads | D1 drafts and approved revisions, R2 photos                           |
| Portfolio Worker | Curated project and experience presentation                                       | Existing registries and Diary-approved notes                          |
| Agent Worker     | Evidence retrieval, inference, citations, and interactive answers                 | Existing source corpus, Vectorize, and Agent-approved Diary revisions |
| Documentation    | Architecture and reproducible engineering measurements                            | Versioned content and sanitized results                               |

## Publication boundary

Each saved Diary draft starts private. An explicit owner action approves a revision for selected destinations. Public requests resolve the approved revision through Diary. Draft edits leave it in place until a replacement is approved or the owner revokes access.

The publication record and its outbox are written in the same D1 transaction. Derived data is eligible for serving only when its revision matches the active approval for that destination. Public Diary content and owner responses use non-cacheable HTTP responses so a new request always checks current permissions.

Portfolio reads a bounded set of approved notes through a Portfolio-specific service binding. Agent searches its own approved Diary revisions through a separate binding. Agent citation URLs identify the source revision and recheck authorization on each request. Before returning an answer, Agent revalidates each Diary source used for that answer.
