---

title: System architecture
description: Application responsibilities and knowledge publication boundaries.
---

The Diary owner records and approves knowledge. Visitors use Portfolio to discover selected work, Diary to read approved entries, and Agent to ask questions about published evidence. Documentation publishes engineering decisions and approved measurement summaries.

| Container        | Responsibility                                                                    | Data                                                                                |
| ---------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Diary Worker     | Owner authentication, draft editing, approval, revocation, and public Diary reads | D1 drafts and approved revisions, R2 photos                                         |
| Portfolio Worker | Curated project and experience presentation                                       | Existing registries until the Diary read model is ready                             |
| Agent Worker     | Evidence retrieval, inference, citations, and interactive answers                 | Existing source corpus and Vectorize until authorized Diary retrieval is integrated |
| Documentation    | Architecture and reproducible engineering measurements                            | Versioned content and sanitized results                                             |

## Publication boundary

Each saved Diary draft starts private. An explicit owner action approves a revision for selected destinations. Public requests resolve the approved revision through Diary. Draft edits leave it in place until a replacement is approved or the owner revokes access.

The publication record and its outbox are written in the same D1 transaction. Derived data is eligible for serving only when its revision matches the active approval for that destination. Public Diary content and owner responses use non-cacheable HTTP responses so a new request always checks current permissions.
