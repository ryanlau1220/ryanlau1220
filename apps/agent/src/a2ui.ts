/** A2UI 1.0 messages emitted by this agent's approved response catalog. */
export type A2uiMessage =
  | { version: "1.0"; createSurface: { surfaceId: string; catalogId: string } }
  | {
      version: "1.0";
      updateDataModel: { surfaceId: string; path: string; value: { answer: string } };
    }
  | {
      version: "1.0";
      updateComponents: { surfaceId: string; components: Record<string, unknown>[] };
    };

/** The 1.0 client-to-agent action envelope supported by this app. */
export type A2uiAction = {
  version: "1.0";
  action: {
    name: "ask";
    surfaceId: "answer";
    sourceComponentId: string;
    timestamp: string;
    context: { question: string };
  };
};

export function isAskAction(value: unknown, question: string): value is A2uiAction {
  if (!value || typeof value !== "object") return false;
  const input = value as Partial<A2uiAction>;
  const action = input.action;
  return (
    input.version === "1.0" &&
    !!action &&
    action.name === "ask" &&
    action.surfaceId === "answer" &&
    typeof action.sourceComponentId === "string" &&
    /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(action.sourceComponentId) &&
    typeof action.timestamp === "string" &&
    Number.isFinite(Date.parse(action.timestamp)) &&
    !!action.context &&
    action.context.question === question &&
    question.length <= 160
  );
}

const CATALOG = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

/** Accept a bounded component graph whose text and actions refer only to approved data. */
function validComponents(value: unknown, questions: string[]): value is Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length < 2 || value.length > 20) return false;
  const nodes = new Map<string, { edges: string[]; answer: boolean }>();
  const texts = new Map<string, string>();
  const buttons: { child: string; question: string }[] = [];
  const keys = (item: Record<string, unknown>, allowed: string[]) =>
    Object.keys(item).every((key) => allowed.includes(key));
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const node = item as Record<string, unknown>;
    if (
      typeof node.id !== "string" ||
      !/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(node.id) ||
      nodes.has(node.id)
    )
      return false;
    let edges: string[] = [];
    let answer = false;
    if (node.component === "Column" || node.component === "Row") {
      if (
        !keys(node, ["id", "component", "children"]) ||
        !Array.isArray(node.children) ||
        node.children.length > 20 ||
        !node.children.every((child) => typeof child === "string")
      )
        return false;
      edges = node.children;
    } else if (node.component === "Card") {
      if (!keys(node, ["id", "component", "child"]) || typeof node.child !== "string") return false;
      edges = [node.child];
    } else if (node.component === "Text") {
      if (
        !keys(node, ["id", "component", "text"]) ||
        !(
          questions.includes(node.text as string) ||
          JSON.stringify(node.text) === '{"@path":"/answer"}'
        )
      )
        return false;
      answer = typeof node.text !== "string";
      if (typeof node.text === "string") texts.set(node.id, node.text);
    } else if (node.component === "Button") {
      if (!keys(node, ["id", "component", "child", "action"]) || typeof node.child !== "string")
        return false;
      const action = node.action as
        | { event?: { name?: unknown; context?: { question?: unknown } } }
        | undefined;
      const question = action?.event?.context?.question;
      if (
        typeof question !== "string" ||
        !questions.includes(question) ||
        JSON.stringify(action) !== JSON.stringify({ event: { name: "ask", context: { question } } })
      )
        return false;
      buttons.push({ child: node.child, question });
      edges = [node.child];
    } else return false;
    nodes.set(node.id, { edges, answer });
  }
  if (!nodes.has("root")) return false;
  const visiting = new Set<string>();
  const visited = new Set<string>();
  let answerSeen = false;
  const visit = (id: string): boolean => {
    if (visiting.has(id)) return false;
    if (visited.has(id)) return false;
    const node = nodes.get(id);
    if (!node) return false;
    visiting.add(id);
    answerSeen ||= node.answer;
    for (const child of node.edges) if (!visit(child)) return false;
    visiting.delete(id);
    visited.add(id);
    return true;
  };
  return (
    visit("root") &&
    answerSeen &&
    visited.size === nodes.size &&
    buttons.length <= 3 &&
    new Set(buttons.map((button) => button.question)).size === buttons.length &&
    questions.every((question) => buttons.some((button) => button.question === question)) &&
    buttons.every((button) => texts.get(button.child) === button.question)
  );
}

/** Normalize the compact nested form models commonly emit into A2UI's flat graph. */
function normalizeComponents(value: unknown): Record<string, unknown>[] | undefined {
  if (!Array.isArray(value) || value.length > 20) return undefined;
  const result: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  const visit = (input: unknown): string | undefined => {
    if (typeof input === "string") return input;
    if (!input || typeof input !== "object" || Array.isArray(input) || result.length >= 20)
      return undefined;
    const node = input as Record<string, unknown>;
    const id = node.id;
    const component = node.component ?? node.type;
    if (typeof id !== "string" || typeof component !== "string" || seen.has(id)) return undefined;
    seen.add(id);
    const output: Record<string, unknown> = { id, component };
    result.push(output);
    if (component === "Row" || component === "Column") {
      if (!Array.isArray(node.children) || node.children.length > 20) return undefined;
      const children = node.children.map(visit);
      if (children.some((child) => !child)) return undefined;
      output.children = children;
    } else if (component === "Card" || component === "Button") {
      let child = node.child;
      if (component === "Button" && child === undefined && typeof node.text === "string") {
        child = { id: `${id}_label`, component: "Text", text: node.text };
      }
      const childId = visit(child);
      if (!childId) return undefined;
      output.child = childId;
      if (component === "Button") output.action = node.action;
    } else if (component === "Text") {
      output.text = node.text === "@path:/answer" ? { "@path": "/answer" } : node.text;
    } else return undefined;
    return id;
  };
  for (const node of value) if (!visit(node)) return undefined;
  return result;
}

/** Build a surface from a validated answer and bounded, model-suggested questions. */
export function createAnswerSurface(
  answer: string,
  suggestions: unknown,
  layout: unknown = "text",
  candidate: unknown = undefined,
): A2uiMessage[] {
  const followups = Array.isArray(suggestions)
    ? [
        ...new Set(
          suggestions
            .filter((value): value is string => typeof value === "string")
            .map((value) => value.trim())
            .filter((value) => value.length >= 3 && value.length <= 160),
        ),
      ].slice(0, 3)
    : [];
  const card = layout === "card";
  const children = [
    card ? "answer_card" : "answer",
    ...followups.map((_, index) => `question_${index}`),
  ];
  const components: Record<string, unknown>[] = [
    { id: "root", component: "Column", children },
    { id: "answer", component: "Text", text: { "@path": "/answer" } },
  ];
  if (card) components.push({ id: "answer_card", component: "Card", child: "answer" });
  followups.forEach((question, index) => {
    components.push(
      {
        id: `question_${index}`,
        component: "Button",
        child: `label_${index}`,
        action: { event: { name: "ask", context: { question } } },
      },
      { id: `label_${index}`, component: "Text", text: question },
    );
  });
  const normalized = validComponents(candidate, followups)
    ? candidate
    : normalizeComponents(candidate);
  const selectedComponents = validComponents(normalized, followups) ? normalized : components;
  return [
    { version: "1.0", createSurface: { surfaceId: "answer", catalogId: CATALOG } },
    { version: "1.0", updateDataModel: { surfaceId: "answer", path: "/", value: { answer } } },
    { version: "1.0", updateComponents: { surfaceId: "answer", components: selectedComponents } },
  ];
}

/** Accept only the response surface our server is allowed to produce. */
export function isAnswerSurface(value: unknown, answer: string): value is A2uiMessage[] {
  if (!Array.isArray(value) || value.length !== 3) return false;
  const update = value[2]?.updateComponents;
  if (
    !update ||
    !Array.isArray(update.components) ||
    update.components.length < 2 ||
    update.components.length > 20
  )
    return false;
  const suggestions: string[] = [];
  for (const component of update.components) {
    if (!component || typeof component !== "object" || Array.isArray(component)) return false;
    if (component.component === "Button") {
      const question = component.action?.event?.context?.question;
      if (typeof question !== "string") return false;
      suggestions.push(question);
      if (suggestions.length > 3) return false;
    }
  }
  const card = update.components.some(
    (component: Record<string, unknown>) => component.component === "Card",
  );
  return (
    JSON.stringify(value) ===
    JSON.stringify(
      createAnswerSurface(answer, suggestions, card ? "card" : "text", update.components),
    )
  );
}
