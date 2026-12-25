import type { OpenAPI } from "@orpc/contract";

/** Describe errors emitted by the existing native Response adapters. */
export function responseError(
  description: string,
  contentType = "application/json",
): OpenAPI.ResponseObject {
  const schema: OpenAPI.SchemaObject =
    contentType === "application/json"
      ? { type: "object", properties: { error: { type: "string" } }, required: ["error"] }
      : { type: "string" };
  return { description, content: { [contentType]: { schema } } };
}
