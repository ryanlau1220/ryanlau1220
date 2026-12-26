import { EVENTS, EXPERIENCES, PROJECTS, TECHNOLOGY_CATEGORIES } from "@workspace/portfolio-catalog";
import {
  projectMatchesSkill,
  projectSkills,
  timelineSkills,
} from "@workspace/portfolio-catalog/relationships";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

// Replay a failure with the seed and path printed by fast-check:
//   FC_SEED=<seed> FC_PATH=<path> pnpm --filter portfolio-app exec vitest run --config tests/vitest.config.ts catalog-properties -t "<test name>"
const base = {
  numRuns: Number(process.env.FC_RUNS) || 1000,
  seed: process.env.FC_SEED ? Number(process.env.FC_SEED) : undefined,
  path: process.env.FC_PATH,
};
const technologies = new Set(Object.keys(TECHNOLOGY_CATEGORIES));
const timelineIds = new Set([...EVENTS, ...EXPERIENCES].map((item) => item.id));

describe("catalogue reference integrity", () => {
  it("has unique ids and no dangling timeline or technology references", () => {
    for (const list of [PROJECTS, EXPERIENCES, EVENTS])
      expect(new Set(list.map((item) => item.id)).size).toBe(list.length);
    for (const project of PROJECTS)
      if (project.timelineId) expect(timelineIds.has(project.timelineId), project.id).toBe(true);
    for (const item of [...PROJECTS, ...EXPERIENCES, ...EVENTS])
      for (const skill of item.technologies) expect(technologies.has(skill), item.id).toBe(true);
    for (const project of PROJECTS)
      for (const skill of project.featuredTechnologies)
        expect(project.technologies, project.id).toContain(skill);
  });
});

describe("skill relationship properties", () => {
  const project = fc.constantFrom(...PROJECTS);
  // Any subset of the real events, in any order, including none.
  const events = fc.shuffledSubarray(EVENTS);

  it("projectSkills is duplicate-free, contains the project's own skills, and only known skills", () => {
    fc.assert(
      fc.property(project, events, (item, subset) => {
        const skills = projectSkills(item, subset);
        expect(new Set(skills).size).toBe(skills.length);
        for (const own of item.technologies) expect(skills).toContain(own);
        for (const entry of skills) expect(technologies.has(entry)).toBe(true);
      }),
      base,
    );
  });
  it("a project and its timeline entry are symmetric: every shared skill is visible from both", () => {
    for (const item of PROJECTS) {
      const event = EVENTS.find((entry) => entry.id === item.timelineId);
      if (!event) continue;
      const linkedSkills = timelineSkills(event, PROJECTS);
      for (const name of projectSkills(item)) expect(linkedSkills).toContain(name);
      for (const name of event.technologies) expect(projectMatchesSkill(item, name)).toBe(true);
    }
  });
  it("timeline skills never invent a skill that no linked project or entry declares", () => {
    for (const item of [...EVENTS, ...EXPERIENCES]) {
      const declared = new Set<string>(item.technologies);
      for (const linked of PROJECTS.filter((entry) => entry.timelineId === item.id))
        for (const entry of projectSkills(linked)) declared.add(entry);
      const skills = timelineSkills(item, PROJECTS);
      expect(new Set(skills).size).toBe(skills.length);
      for (const entry of skills) expect(declared.has(entry), item.id).toBe(true);
    }
  });
});
