import { DurableObject, env } from "cloudflare:workers";
import { type GuestbookEntry, guestbookRealtimePath } from "@workspace/api/portfolio";

declare const Response: typeof import("@cloudflare/workers-types").Response;
declare const WebSocketPair: typeof import("@cloudflare/workers-types").WebSocketPair;

export class GuestbookRoom extends DurableObject {
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    const response = { status: 101, webSocket: client };
    return new Response(null, response);
  }

  publish(entry: GuestbookEntry) {
    const message = JSON.stringify(entry);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== 1) continue;
      try {
        socket.send(message);
      } catch {
        // One disconnected visitor must not interrupt delivery to others.
      }
    }
  }

  webSocketMessage(socket: import("@cloudflare/workers-types").WebSocket) {
    socket.close(1008, "Guestbook connections are read-only");
  }

  webSocketClose(socket: import("@cloudflare/workers-types").WebSocket, code: number) {
    socket.close(code === 1005 || code === 1006 || code === 1015 ? 1000 : code);
  }
}

export function guestbookRoom() {
  return (
    env.GUESTBOOK_ROOM as
      | import("@cloudflare/workers-types").DurableObjectNamespace<GuestbookRoom>
      | undefined
  )?.getByName("public-visitor-log");
}

export async function handleGuestbookSocket(
  request: Request,
): Promise<globalThis.Response | undefined> {
  const url = new URL(request.url);
  if (url.pathname !== guestbookRealtimePath) return;
  if (request.headers.get("origin") !== url.origin)
    return new globalThis.Response(null, { status: 403 });
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new globalThis.Response(null, { status: 426, headers: { Upgrade: "websocket" } });
  }
  const room = guestbookRoom();
  if (!room) return new globalThis.Response(null, { status: 503 });
  // Keep the original Workers response and its WebSocket when returning through TanStack.
  return (await room.fetch(url, {
    headers: { Upgrade: "websocket" },
  })) as unknown as globalThis.Response;
}
