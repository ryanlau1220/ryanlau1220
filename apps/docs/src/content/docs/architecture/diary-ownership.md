---

title: Diary owns publication
description: Decision record for authoritative storage and public revisions.
---

**Status** Accepted for the initial Diary foundation.

Existing Diary entries were editable rows served directly to visitors. That model couples editing and publishing and gives consumers no revision to authorize.

Store editable drafts and one active publication record per entry in D1. Store the approved revision as a snapshot with its destination permissions. An outbox row records the newest publication revision. Prefer derived Open Knowledge Format documents for portability and retain D1 ownership of both the draft and publishing decision.

A document-first store would let Markdown readers operate directly on the source, but coordinating approval, concurrent edits, and media authorization would require an additional authoritative state mechanism. A table per kind of knowledge would increase the cost of extending the first data model.

Immediate revocation requires a current authorization read. Server-side caches and derived indexes can speed retrieval if they still validate the approval. If a release must roll back, keep the additive schema and roll back to a version that enforces the publication boundary. Earlier builds that served every draft must be kept off public routes once private content exists.
