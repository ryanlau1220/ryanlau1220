// @vitest-environment jsdom
import { within } from "@testing-library/dom";
import type { GuestbookEntry, GuestbookSnapshot } from "@workspace/api/portfolio";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Guestbook } from "../../src/components/Guestbook";
import { loadGuestbook } from "../../src/guestbook.functions";

vi.mock("../../src/guestbook.functions", () => ({
  loadGuestbook: vi.fn(),
  submitGuestbookComment: vi.fn(),
}));

class GuestbookSocket extends EventTarget {
  static connections: GuestbookSocket[] = [];

  constructor() {
    super();
    GuestbookSocket.connections.push(this);
  }

  open() {
    this.dispatchEvent(new Event("open"));
  }

  receive(entry: GuestbookEntry) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(entry) }));
  }

  close() {
    this.dispatchEvent(new Event("close"));
  }
}

function comment(second: number): GuestbookEntry {
  return {
    id: String(second),
    author: "Visitor",
    message: `Comment ${second}`,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString(),
  };
}

function snapshot(entries: GuestbookEntry[]): GuestbookSnapshot {
  return {
    entries,
    enabled: true,
    realtime: { path: "/api/guestbook/live" },
    turnstileSiteKey: null,
  };
}

function deferSnapshot() {
  let resolve!: (value: GuestbookSnapshot) => void;
  const promise = new Promise<GuestbookSnapshot>((resolveSnapshot) => {
    resolve = resolveSnapshot;
  });
  return { promise, resolve };
}

it("reconciles reconnect snapshots with new comments from the current connection", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("WebSocket", GuestbookSocket);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const load = vi.mocked(loadGuestbook);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const comments = () =>
    within(container)
      .getAllByRole("listitem")
      .map((item) => item.querySelector("p")?.textContent);

  const reconnect = async () => {
    GuestbookSocket.connections.at(-1)!.close();
    await act(async () => vi.advanceTimersByTime(1_000));
    return GuestbookSocket.connections.at(-1)!;
  };

  try {
    const retained = comment(1);
    const removed = comment(40);
    load.mockResolvedValueOnce(snapshot([removed, retained]));
    await act(async () => root.render(createElement(Guestbook, { initiallyOpen: true })));
    expect(comments()).toEqual([removed.message, retained.message]);
    expect(load).toHaveBeenCalledTimes(1);

    const firstSocket = GuestbookSocket.connections[0];
    load.mockResolvedValueOnce(snapshot([removed, retained]));
    await act(async () => firstSocket.open());

    const nextSocket = await reconnect();
    const refresh = deferSnapshot();
    const live = comment(42);
    const duplicate = comment(41);
    load.mockReturnValueOnce(refresh.promise);
    await act(async () => {
      nextSocket.open();
      nextSocket.receive(duplicate);
      nextSocket.receive(live);
    });
    expect(comments()).toEqual([
      live.message,
      duplicate.message,
      removed.message,
      retained.message,
    ]);

    const serverComments = Array.from({ length: 16 }, (_, index) => comment(17 - index));
    await act(async () => refresh.resolve(snapshot([duplicate, ...serverComments, retained])));
    const reconciled = [live, duplicate, ...serverComments].map((entry) => entry.message);
    expect(comments()).toEqual(reconciled);

    const failingSocket = await reconnect();
    load.mockRejectedValueOnce(new Error("Snapshot unavailable"));
    await act(async () => failingSocket.open());
    expect(comments()).toEqual(reconciled);

    const staleSocket = await reconnect();
    const staleRefresh = deferSnapshot();
    load.mockReturnValueOnce(staleRefresh.promise);
    await act(async () => staleSocket.open());

    const latestSocket = await reconnect();
    load.mockResolvedValueOnce(snapshot([live]));
    await act(async () => latestSocket.open());
    expect(comments()).toEqual([live.message]);

    await act(async () => staleRefresh.resolve(snapshot([removed])));
    expect(comments()).toEqual([live.message]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
