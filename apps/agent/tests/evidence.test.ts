import { describe, expect, it } from "vitest";
import { documents, retrieve } from "../src/evidence";

describe("approved evidence", () => {
  it("retrieves the relevant resume section for internship questions", () => {
    expect(retrieve("What did Ryan do at First Pavilion?").map((d) => d.id)).toContain("resume-4");
  });
  it("prioritizes the resume summary and education for identity questions", () => {
    const ids = retrieve("Who is Ryan and what does he focus on?").map((d) => d.id);
    expect(ids.slice(0, 2)).toEqual(["resume-1", "resume-2"]);
  });
  it("uses the preceding question to resolve follow-ups", () => {
    expect(
      retrieve("What did he do there?", "Tell me about First Pavilion").map((d) => d.id),
    ).toContain("resume-4");
  });
  it("does not find unrelated private information", () => {
    expect(retrieve("What was Ryan's salary?")).toEqual([]);
  });
  it("excludes personal contact details from the extracted resume", () => {
    const resume = documents.filter((d) => d.id.startsWith("resume-"));
    expect(resume.map((d) => d.content).join(" ")).not.toMatch(/liujunhong20@gmail|1110768752/);
  });
});
