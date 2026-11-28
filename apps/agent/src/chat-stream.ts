type StreamStatus = {
  id: string;
  type: string;
  label: string;
  status: "started" | "completed" | "failed";
  elapsedMs?: number;
  detail?: string;
};

/** Consume only complete, validated answers; progress never contains model tokens. */
export async function readChatResponse<T>(
  response: Response,
  onStatus: (event: StreamStatus) => void,
): Promise<T> {
  if (!response.ok || !response.headers.get("content-type")?.includes("text/event-stream")) {
    const data = await response.json();
    if (!response.ok) throw new Error(data?.error || "Something went wrong.");
    return data as T;
  }
  if (!response.body) throw new Error("The response stream is unavailable.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: T | undefined;
  const dispatch = (block: string) => {
    let name = "message";
    const lines: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) name = line.slice(6).trim();
      if (line.startsWith("data:")) lines.push(line.slice(5).trimStart());
    }
    if (!lines.length) return;
    const data: unknown = JSON.parse(lines.join("\n"));
    if (name === "error") {
      const error = data as { error?: unknown };
      throw new Error(typeof error?.error === "string" ? error.error : "Something went wrong.");
    }
    if (name === "result") result = data as T;
    if (
      name === "status" &&
      data &&
      typeof data === "object" &&
      "label" in data &&
      typeof data.label === "string" &&
      "id" in data &&
      typeof data.id === "string" &&
      "type" in data &&
      typeof data.type === "string" &&
      "status" in data &&
      (data.status === "started" || data.status === "completed" || data.status === "failed")
    )
      onStatus(data as StreamStatus);
  };
  try {
    while (true) {
      const { done, value } = await reader.read();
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
  } finally {
    reader.releaseLock();
  }
}
