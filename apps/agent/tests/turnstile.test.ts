import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeScript = { onload?: () => void; onerror?: () => void; remove: ReturnType<typeof vi.fn> };
let scripts: FakeScript[];
let options: Record<string, unknown> | undefined;
let fakeWindow: {
  turnstile?: { render: ReturnType<typeof vi.fn>; reset: ReturnType<typeof vi.fn> };
};

beforeEach(() => {
  vi.resetModules();
  scripts = [];
  options = undefined;
  fakeWindow = {};
  vi.stubGlobal("window", fakeWindow);
  vi.stubGlobal("document", {
    createElement: () => ({ remove: vi.fn() }),
    head: { append: (element: FakeScript) => scripts.push(element) },
  });
});
afterEach(() => vi.unstubAllGlobals());

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
const container = {} as HTMLElement;

describe("Turnstile verifier", () => {
  it("allows cancellation while waiting for shared site configuration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const { pageVerifier } = await import("../src/turnstile");
    const controller = new AbortController();
    const pending = pageVerifier(container, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects an already-aborted request without waiting for the widget", async () => {
    const { createVerifier } = await import("../src/turnstile");
    const verifier = createVerifier(container, "site-key");
    const controller = new AbortController();
    controller.abort();
    await expect(verifier.token(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rejects a request cancelled while the challenge is loading", async () => {
    const { createVerifier } = await import("../src/turnstile");
    const verifier = createVerifier(container, "site-key");
    const controller = new AbortController();
    const token = verifier.token(controller.signal);
    controller.abort();
    await expect(token).rejects.toMatchObject({ name: "AbortError" });
  });

  it("retries loading after a transient script failure", async () => {
    const { createVerifier } = await import("../src/turnstile");
    const verifier = createVerifier(container, "site-key");
    const first = verifier.token(new AbortController().signal);
    const rejected = expect(first).rejects.toThrow("Verification could not load");
    scripts[0].onerror?.();
    await rejected;
    const retry = verifier.token(new AbortController().signal);
    expect(scripts).toHaveLength(2);
    fakeWindow.turnstile = {
      render: vi.fn((_container, config) => {
        options = config;
        return "widget";
      }),
      reset: vi.fn(),
    };
    scripts[1].onload?.();
    await flush();
    expect(options).toBeDefined();
    (options!.callback as (token: string) => void)("fresh-token");
    await expect(retry).resolves.toBe("fresh-token");
    expect(scripts[0].remove).toHaveBeenCalledOnce();
  });

  it("resets a failed widget before retrying", async () => {
    const { createVerifier } = await import("../src/turnstile");
    fakeWindow.turnstile = {
      render: vi.fn((_container, config) => {
        options = config;
        return "widget";
      }),
      reset: vi.fn(),
    };
    const verifier = createVerifier(container, "site-key");
    await flush();
    const first = verifier.token(new AbortController().signal);
    const rejected = expect(first).rejects.toThrow("Verification failed");
    (options!["error-callback"] as () => void)();
    await rejected;
    const retry = verifier.token(new AbortController().signal);
    expect(fakeWindow.turnstile.reset).toHaveBeenCalledWith("widget");
    (options!.callback as (token: string) => void)("new-token");
    await expect(retry).resolves.toBe("new-token");
  });
});
