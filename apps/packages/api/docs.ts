import { oc } from "@orpc/contract";
import { RETRIEVAL_BENCHMARK, retrievalRunSchema } from "@workspace/benchmarks";
import { z } from "zod";
import { responseError } from "#http-errors";

export const benchmarkPath = `/api/benchmarks/${RETRIEVAL_BENCHMARK}` as const;
export const docsPublicContract = {
  listAgentKeywordRetrievalRuns: oc
    .route({
      method: "GET",
      path: benchmarkPath,
      tags: ["Documentation"],
      summary: "List published Agent keyword retrieval measurements",
      successDescription: "Recent sanitized runs, newest first",
      spec: (operation) => ({
        ...operation,
        responses: {
          ...operation.responses,
          503: responseError("Benchmark history is temporarily unavailable."),
        },
      }),
    })
    .errors({ SERVICE_UNAVAILABLE: {} })
    .output(z.array(retrievalRunSchema)),
};
