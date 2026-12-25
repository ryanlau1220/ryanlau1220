import { call } from "@orpc/server";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import type { SubmitGuestbookCommentInput } from "@workspace/api/portfolio";
import { loadGuestbookProcedure, submitGuestbookProcedure } from "./guestbook.server";

export const loadGuestbook = createServerFn({ method: "GET" }).handler(() =>
  call(loadGuestbookProcedure, undefined, { context: { request: getRequest() } }),
);

export const submitGuestbookComment = createServerFn({ method: "POST" })
  .validator((data: SubmitGuestbookCommentInput) => data)
  .handler(({ data }) =>
    call(submitGuestbookProcedure, data, { context: { request: getRequest() } }),
  );
