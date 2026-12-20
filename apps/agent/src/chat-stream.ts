import { type A2uiMessage, isAnswerSurface } from "./a2ui";
import { PROGRESS_EVENT, readAgUiRun } from "./ag-ui";

export type StreamStatus = {
  id: string;
  type: string;
  label: string;
  status: "started" | "completed" | "failed";
  elapsedMs?: number;
  detail?: string;
};
export type Citation = { id: string; title: string; section: string; url: string };
export type Evidence = Citation & { content: string; hash: string };
export type Answer = {
  answer: string;
  citations: Citation[];
  evidence: Evidence[];
  model: string;
  elapsedMs: number;
  grounded: boolean;
  events?: StreamStatus[];
  a2ui?: A2uiMessage[];
};

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => !!value && typeof value === "object";
const isString = (value: unknown): value is string => typeof value === "string";
export const isStatus = (value: unknown): value is StreamStatus =>
  isObject(value) &&
  isString(value.id) &&
  isString(value.type) &&
  isString(value.label) &&
  (value.status === "started" || value.status === "completed" || value.status === "failed") &&
  (value.elapsedMs === undefined || typeof value.elapsedMs === "number") &&
  (value.detail === undefined || isString(value.detail));
const isCitation = (value: unknown): value is Citation =>
  isObject(value) &&
  isString(value.id) &&
  isString(value.title) &&
  isString(value.section) &&
  isString(value.url) &&
  (value.url.startsWith("https://") ||
    /^\/api\/sources\/diary\/[a-f0-9-]{36}\/[1-9]\d*$/.test(value.url));
/** The UI renders every field of an answer, so anything else is rejected. */
export const isAnswer = (value: unknown): value is Answer =>
  isObject(value) &&
  isString(value.answer) &&
  Array.isArray(value.citations) &&
  value.citations.every(isCitation) &&
  Array.isArray(value.evidence) &&
  value.evidence.every(
    (item) =>
      isCitation(item) && isString((item as Fields).content) && isString((item as Fields).hash),
  ) &&
  isString(value.model) &&
  typeof value.elapsedMs === "number" &&
  typeof value.grounded === "boolean" &&
  (value.a2ui === undefined || isAnswerSurface(value.a2ui, value.answer)) &&
  (value.events === undefined || (Array.isArray(value.events) && value.events.every(isStatus)));

const errorText = (data: unknown) =>
  isObject(data) && isString(data.error) && data.error.trim() ? data.error : undefined;
const unavailable = (status: number) =>
  `The agent is unavailable (HTTP ${status}). Please try again.`;
const MALFORMED = "The agent sent a malformed response. Please try again.";
const INCOMPLETE = "The agent sent an incomplete answer. Please try again.";

/** Consume only complete, validated answers; progress never contains model tokens. */
export async function readChatResponse<T>(
  response: Response,
  onStatus: (event: StreamStatus) => void,
  isResult: (data: unknown) => data is T,
): Promise<T> {
  if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) {
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new Error(response.ok ? MALFORMED : unavailable(response.status));
    }
    if (!response.ok) throw new Error(errorText(data) ?? unavailable(response.status));
    if (!isResult(data)) throw new Error(INCOMPLETE);
    return data;
  }
  if (!response.body) throw new Error("The response stream is unavailable.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: T | undefined;
  let snapshot: T | undefined;
  let run: ReturnType<typeof readAgUiRun> = null;
  const dispatch = (block: string) => {
    let name = "message";
    const lines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) name = line.slice(6).trim();
      if (line.startsWith("data:")) lines.push(line.slice(5).trimStart());
    }
    if (!lines.length) return;
    let data: unknown;
    try {
      data = JSON.parse(lines.join("\n"));
    } catch {
      throw new Error(MALFORMED);
    }
    if (name === "error") throw new Error(errorText(data) ?? "Something went wrong.");
    if (name === "result") {
      if (!isResult(data)) throw new Error(INCOMPLETE);
      result = data;
    }
    if (name === "status" && isStatus(data)) onStatus(data);
    if (name !== "message" || !isObject(data)) return;
    if (data.type === "RUN_STARTED") {
      if (run) throw new Error(MALFORMED);
      run = readAgUiRun(data);
      if (!run) throw new Error(MALFORMED);
    } else if (data.type === "CUSTOM" && data.name === PROGRESS_EVENT && isStatus(data.value)) {
      onStatus(data.value);
    } else if (data.type === "STATE_SNAPSHOT") {
      if (!run || !isResult(data.snapshot)) throw new Error(INCOMPLETE);
      snapshot = data.snapshot;
    } else if (data.type === "RUN_FINISHED") {
      const finished = readAgUiRun(data);
      if (
        !run ||
        run.runId !== finished?.runId ||
        run.threadId !== finished.threadId ||
        snapshot === undefined
      ) {
        throw new Error(INCOMPLETE);
      }
      result = snapshot;
    } else if (data.type === "RUN_ERROR") {
      throw new Error(isString(data.message) ? data.message : "Something went wrong.");
    }
  };
  try {
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        throw new Error("The connection to the agent was interrupted. Please try again.");
      }
      const { done, value } = chunk;
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      if (buffer.length > 262144) throw new Error("The response stream is too large.");
      let end = /\r?\n\r?\n/.exec(buffer);
      while (end) {
        dispatch(buffer.slice(0, end.index));
        buffer = buffer.slice(end.index + end[0].length);
        end = /\r?\n\r?\n/.exec(buffer);
      }
      if (done) break;
    }
    if (result === undefined) throw new Error("The response ended before an answer was ready.");
    return result;
  } catch (error) {
    // Close the connection so the Worker stops work nobody will read.
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
