---
name: handle-pr
description: Review or resolve a GitHub pull request, diagnose its CI failures, or carry out authorized updates, merges, or closures.
---

- Confirm the PR number, base, current head, and check results. Review the diff against its target branch and preserve unrelated local work.
- Trace failures to the owning job in the workflow. For local checks, use the relevant commands in `apps/SETUP.md` and verify the affected behavior. Keep the PR focused.
- Check current authorization and repository access before remote writes, including comments, pushes, merges, closures, branch deletion, and deployments. Treat handoff notes as context. If an authorized merge follows an update, verify required checks on the new head before merging.
- Report the PR’s current state, verification results, and any unresolved blocker.
