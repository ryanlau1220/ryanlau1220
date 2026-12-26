import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { handleGuestbook } from "./guestbook.server";
import { handleContact } from "./server/contact";
import { handleGuestbookSocket } from "./server/guestbook-room";
import { handleServerResponse } from "./server-response";

export { GuestbookRoom } from "./server/guestbook-room";

const startHandler = createStartHandler(defaultStreamHandler);

export default createServerEntry({
  async fetch(request, options) {
    return handleServerResponse(request, async () => {
      if (import.meta.env.DEV && new URL(request.url).searchParams.has("__serverError")) {
        throw new Error("Server recovery preview");
      }
      const api =
        (await handleGuestbookSocket(request)) ??
        (await handleContact(request)) ??
        (await handleGuestbook(request));
      if (api) return api;
      return startHandler(request, options);
    });
  },
});
