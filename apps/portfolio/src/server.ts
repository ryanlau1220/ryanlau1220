import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";
import { handleGuestbook } from "./guestbook.server";
import { handleServerResponse } from "./server-response";

const startHandler = createStartHandler(defaultStreamHandler);

export default createServerEntry({
  async fetch(request, options) {
    return handleServerResponse(request, async () => {
      if (import.meta.env.DEV && new URL(request.url).searchParams.has("__serverError")) {
        throw new Error("Server recovery preview");
      }
      const api = await handleGuestbook(request);
      if (api) return api;
      return startHandler(request, options);
    });
  },
});
