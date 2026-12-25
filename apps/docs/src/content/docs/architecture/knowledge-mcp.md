---

title: Local knowledge MCP
description: Read-only access to approved Diary revisions from a local MCP client.
---

The local MCP Worker provides two tools. `search_approved_diary` returns up to three excerpts for a short keyword query. `read_approved_diary` accepts the ID and revision from a search result and returns that revision while Agent access remains active.

Both tools use the same read-only Diary binding and typed operations as Agent. Diary checks the active approval at read time. Unpublished drafts, Diary-only content, Portfolio-only content, superseded revisions, and photos are outside this tool surface. An unavailable revision returns a null source.

The MCP Worker lives in `apps/mcp/`. From `apps/`, start the Diary dev Worker, then run `pnpm --filter mcp dev:mcp` and connect a local Streamable HTTP client to `http://127.0.0.1:3314/mcp`. The separate Worker has a loopback-only endpoint, rejects other browser origins, and has no deployment route. The built-Worker test uses synthetic notes to verify tool discovery, scoped reads, and revocation. Run `pnpm run check` followed by `pnpm --filter diary-app test:knowledge`.

A public connector would require client authorization, a separate exposure decision, and an external client workflow that benefits from a hosted endpoint. Consider an MCP App once that workflow needs an interactive surface. [MCP tools specification](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)
