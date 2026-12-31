import { createHash } from "node:crypto";
import { PROJECTS } from "@workspace/portfolio-catalog";
import type { Evidence } from "../evidence";
import { lookupRelationships } from "./relationships";

const COUNT =
  /^how many (?:(open[- ]source|hackathon|internship|coursework|pinned|featured) )?projects (.+)$/i;
const COUNT_SCOPE =
  /^(?:does ryan(?: lau)? list(?: (?:on|in) (?:his|the) portfolio)?|are (?:listed |shown )?(?:on|in) (?:ryan(?: lau)?['’]s|the|his) portfolio)$/i;
const PINNED =
  /^(?:list|show(?: me)?|what are) (?:ryan(?: lau)?['’]s|the) (?:featured|pinned) projects$/i;
const DETAILS = /^(?:tell me about|what is|what was|describe) (.+)$/i;

export function lookupPortfolio(
  question: string,
): { answer: string; sources: Evidence[]; followUps?: string[] } | undefined {
  const query = question.trim().replace(/\s+/g, " ").replace(/\?$/, "");
  const count = COUNT.exec(query);
  if (count && !COUNT_SCOPE.test(count[2])) return;
  const pinned = PINNED.test(query);
  const relationship = lookupRelationships(query);
  let section = "Projects";
  let id: string;
  let content: string;
  let answer: string;
  let url = `https://ryanlau1220.dev/#${relationship ? "skills" : "projects"}`;

  if (relationship) {
    ({ id, section, answer } = relationship);
    content = answer;
  } else if (count || pinned) {
    const category = count?.[1]?.toLowerCase().replace("open source", "open-source");
    const pinnedOnly = pinned || category === "featured" || category === "pinned";
    id = `portfolio-projects-${pinnedOnly ? "pinned" : (category ?? "all")}`;
    const projects = pinnedOnly
      ? PROJECTS.filter((project) => project.pinned !== undefined).sort(
          (left, right) => (left.pinned ?? 0) - (right.pinned ?? 0),
        )
      : PROJECTS.filter((project) => !category || category === project.category);
    const label = pinnedOnly ? "pinned " : category ? `${category} ` : "";
    const titles = projects.map(({ title }) => `- ${title}`).join("\n");
    const total = `Ryan’s Portfolio lists ${projects.length} ${label}project${projects.length === 1 ? "" : "s"}.`;
    content = [total, titles].filter(Boolean).join("\n\n");
    answer = pinned ? content : total;
  } else {
    const title = DETAILS.exec(query)?.[1]?.toLowerCase();
    const project = title && PROJECTS.find((item) => item.title.toLowerCase() === title);
    if (!project) return;
    id = `portfolio-project-${project.id}`;
    section = project.title;
    answer = `**${project.title}** is listed in Ryan’s Portfolio. ${project.description}`;
    content = `${project.title}\n\n${project.description}`;
    url = `https://ryanlau1220.dev/projects/${project.id}`;
  }

  return {
    answer,
    followUps: relationship?.followUps,
    sources: [
      {
        id,
        title: "Ryan Lau — Portfolio",
        section,
        url,
        content,
        hash: createHash("sha256").update(content).digest("hex").slice(0, 12),
      },
    ],
  };
}
