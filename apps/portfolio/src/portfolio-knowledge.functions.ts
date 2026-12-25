import { call } from "@orpc/server";
import { createServerFn } from "@tanstack/react-start";
import { list } from "./portfolio-knowledge.server";

export const loadPortfolioKnowledge = createServerFn({ method: "GET" }).handler(() =>
  call(list, undefined),
);
