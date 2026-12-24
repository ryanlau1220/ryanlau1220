---

title: Retain native Agent orchestration
description: Decision record for evidence retrieval, runtime orchestration, and browser protocols.
---

**Status:** Accepted for the current public Agent.

## Context

Visitors ask about Ryan’s published work. The Worker must admit requests safely, retrieve only approved evidence, and recheck revocable Diary revisions before releasing the answer. The browser needs progress, cancellation, and verified citations.

## Decision

Use deterministic Portfolio lookup when it can resolve the question. The native Workers AI path handles other supported questions. Keep retrieval and authorization separate from inference. Stream AG-UI events while work is in progress, then send the answer and validated A2UI messages together.

## Alternatives considered

- **Pi Agent Core** supports typed tools and lifecycle events. Its two-fixture proof made two model calls per answer against one for native and was slower on both fixtures.
- **Provider abstraction** could simplify future model changes. It adds a compatibility layer to an established single-provider workflow.
- **Browser inference** can move generation to capable visitor devices. The local capability probe returned no usable WebGPU adapter, and the visitor model download and citation quality still need measurement.

## Consequences

Native orchestration needs explicit logic for each new workflow. The approved-knowledge tools and protocol adapters can be reused if a wider orchestration comparison later meets the accuracy, latency, and resource budgets. Use the same labelled workload when making that decision. [Pi measurements](/architecture/pi-proof/) · [Browser inference investigation](/architecture/browser-inference/)
