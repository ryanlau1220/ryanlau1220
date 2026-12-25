import { ActionMessageSchema, AgentToRendererMessageSchema } from "@a2ui/web_core/v1_0";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createAnswerSurface, isAnswerSurface } from "../src/a2ui";

it("enforces Zod collection size limits before validating members", async () => {
  const validateMember = vi.fn(() => true);
  const member = z.string().refine(validateMember);
  for (const [schema, values] of [
    [z.array(member).max(1), ["first", "second"]],
    [z.array(member).length(1), ["first", "second"]],
    [z.set(member).max(1), new Set(["first", "second"])],
  ] as const) {
    expect(schema.safeParse(values).error?.issues[0]?.code).toBe("too_big");
    expect((await schema.safeParseAsync(values)).error?.issues[0]?.code).toBe("too_big");
  }
  expect(validateMember).not.toHaveBeenCalled();
  expect(z.array(member).max(1).safeParse(["first"]).success).toBe(true);
  expect(validateMember).toHaveBeenCalledOnce();
});

describe("A2UI answer surfaces", () => {
  it("emits a surface, bound data and components for a validated answer", () => {
    const messages = createAnswerSurface("A cited answer", [
      "What next?",
      "What next?",
      "  ",
      "x".repeat(161),
    ]);
    expect(messages.map((message) => Object.keys(message)[1])).toEqual([
      "createSurface",
      "updateDataModel",
      "updateComponents",
    ]);
    expect(isAnswerSurface(messages, "A cited answer")).toBe(true);
    for (const message of messages)
      expect(AgentToRendererMessageSchema.safeParse(message).success).toBe(true);
    const update = messages[2];
    if (!("updateComponents" in update)) throw new Error("Missing components");
    expect(
      update.updateComponents.components.filter((component) => component.component === "Button"),
    ).toHaveLength(1);
  });

  it("rejects changed data, components and action targets", () => {
    const messages = createAnswerSurface("Approved answer", ["What next?"]);
    expect(isAnswerSurface(messages, "Different answer")).toBe(false);
    const unsafe = structuredClone(messages);
    const update = unsafe[2];
    if (!("updateComponents" in update)) throw new Error("Missing components");
    update.updateComponents.components.push({
      id: "remote",
      component: "Image",
      url: "https://example.com",
    });
    expect(isAnswerSurface(unsafe, "Approved answer")).toBe(false);
  });

  it("rejects oversized and malformed component collections", () => {
    const surface = createAnswerSurface("Approved answer", []);
    const update = surface[2];
    if (!("updateComponents" in update)) throw new Error("Missing components");
    update.updateComponents.components = Array.from({ length: 21 }, (_, index) => ({
      id: `text_${index}`,
      component: "Text",
      text: "Unexpected",
    }));
    expect(isAnswerSurface(surface, "Approved answer")).toBe(false);

    const malformed = structuredClone(surface) as unknown as {
      updateComponents?: { components: unknown[] };
    }[];
    malformed[2].updateComponents!.components = [null, null];
    expect(isAnswerSurface(malformed, "Approved answer")).toBe(false);
  });
  it("supports the model-selected card layout and rejects unsupported layouts", () => {
    const card = createAnswerSurface("Approved answer", [], "card");
    expect(isAnswerSurface(card, "Approved answer")).toBe(true);
    const update = card[2];
    if (!("updateComponents" in update)) throw new Error("Missing components");
    expect(
      update.updateComponents.components.some((component) => component.component === "Card"),
    ).toBe(true);
    expect(createAnswerSurface("Approved answer", [], "unsupported")).toEqual(
      createAnswerSurface("Approved answer", []),
    );
  });

  it("accepts a safe model-composed A2UI graph and rejects cyclic graphs", () => {
    const candidate = [
      { id: "root", component: "Row", children: ["card", "button"] },
      { id: "card", component: "Card", child: "answer" },
      { id: "answer", component: "Text", text: { "@path": "/answer" } },
      {
        id: "button",
        component: "Button",
        child: "label",
        action: { event: { name: "ask", context: { question: "What next?" } } },
      },
      { id: "label", component: "Text", text: "What next?" },
    ];
    const messages = createAnswerSurface("Approved answer", ["What next?"], "text", candidate);
    expect(isAnswerSurface(messages, "Approved answer")).toBe(true);
    expect(
      (messages[2] as { updateComponents: { components: unknown[] } }).updateComponents.components,
    ).toEqual(candidate);
    candidate[0].children = ["root"];
    expect(createAnswerSurface("Approved answer", ["What next?"], "text", candidate)).not.toEqual(
      messages,
    );
  });
  it("rejects repeated references that could multiply the rendered tree", () => {
    const shared = [
      { id: "root", component: "Column", children: ["answer", "answer"] },
      { id: "answer", component: "Text", text: { "@path": "/answer" } },
    ];
    const surface = createAnswerSurface("Approved", [], "text", shared);
    expect(isAnswerSurface(surface, "Approved")).toBe(true);
    expect(
      (surface[2] as { updateComponents: { components: unknown[] } }).updateComponents.components,
    ).not.toEqual(shared);
  });
  it("normalizes a model-composed nested layout into standard A2UI components", () => {
    const question = "What did he build?";
    const nested = [
      {
        id: "root",
        type: "Row",
        children: [
          { id: "body", type: "Text", text: "@path:/answer" },
          {
            id: "next",
            type: "Button",
            text: question,
            action: { event: { name: "ask", context: { question } } },
          },
        ],
      },
    ];
    const surface = createAnswerSurface("Approved answer", [question], "text", nested);
    expect(isAnswerSurface(surface, "Approved answer")).toBe(true);
    const update = surface[2];
    if (!("updateComponents" in update)) throw new Error("Missing components");
    expect(update.updateComponents.components[0]).toMatchObject({ component: "Row" });
  });
});

it("produces standard A2UI action envelopes", () => {
  const action = {
    version: "1.0",
    action: {
      name: "ask",
      surfaceId: "answer",
      sourceComponentId: "question_0",
      timestamp: new Date().toISOString(),
      context: { question: "What next?" },
    },
  };
  expect(ActionMessageSchema.safeParse(action).success).toBe(true);
});
