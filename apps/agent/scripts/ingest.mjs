import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const resume = resolve(root, "apps/portfolio/public/Ryan Lau_Resume.pdf");
let text;
try {
  text = execFileSync("pdftotext", ["-layout", resume, "-"], { encoding: "utf8" });
} catch {
  throw new Error(
    "Resume extraction requires pdftotext (Poppler). Install it and rerun pnpm ingest.",
  );
}
const names = [
  "SUMMARY",
  "EDUCATION",
  "SKILLS & TECHNOLOGIES",
  "WORK EXPERIENCE",
  "PROJECT EXPERIENCE",
  "AWARDS & ACHIEVEMENTS",
];
const docs = names.map((section, index) => {
  const start = text.indexOf(`\n${section}\n`);
  const end =
    index + 1 < names.length ? text.indexOf(`\n${names[index + 1]}\n`, start + 1) : text.length;
  if (start < 0 || end < 0) throw new Error(`Resume section not found: ${section}`);
  return {
    id: `resume-${index + 1}`,
    title: "Ryan Lau — Resume",
    section,
    url: "https://ryanlau1220.dev/resume",
    content: text
      .slice(start + section.length + 2, end)
      .replace(/\f/g, "")
      .trim(),
  };
});
const sources = [
  [
    "workspace",
    "Workspace documentation",
    "Workspace",
    "apps/WORKSPACE.md",
    "https://github.com/ryanlau1220/ryanlau1220/blob/main/apps/WORKSPACE.md#workspace",
  ],
  [
    "diary",
    "Diary setup",
    "Diary architecture",
    "apps/diary/SETUP.md",
    "https://github.com/ryanlau1220/ryanlau1220/blob/main/apps/diary/SETUP.md#diary-setup",
  ],
  [
    "portfolio",
    "Portfolio setup",
    "Guestbook safeguards",
    "apps/portfolio/SETUP.md",
    "https://github.com/ryanlau1220/ryanlau1220/blob/main/apps/portfolio/SETUP.md#safeguards-included",
  ],
];
for (const [id, title, section, path, url] of sources) {
  let content = readFileSync(resolve(root, path), "utf8");
  if (id === "diary") {
    if (!content.includes("## Local development"))
      throw new Error(`Source boundary not found: ${path}`);
    content = content.split("## Local development")[0];
  }
  if (id === "portfolio") {
    const start = content.indexOf("## Safeguards included");
    const end = content.indexOf("## Site URLs", start + 1);
    if (start < 0 || end < 0) throw new Error(`Source boundaries not found: ${path}`);
    content = content.slice(start + "## Safeguards included".length, end);
  }
  if (id === "workspace") {
    const setupPath = "apps/SETUP.md";
    const setup = readFileSync(resolve(root, setupPath), "utf8");
    const start = setup.indexOf("## Local development\n");
    const end = setup.indexOf("\n## Dependency updates", start + 1);
    if (start < 0 || end < 0) throw new Error(`Source boundaries not found: ${setupPath}`);
    content = `${content.trim()}\n\n${setup.slice(start, end).trim()}`;
  }
  if (!content.trim()) throw new Error(`Approved source is empty: ${path}`);
  docs.push({ id, title, section, url, content: content.trim() });
}
const output = `${JSON.stringify(
  docs.map((d) => ({
    ...d,
    hash: createHash("sha256").update(d.content).digest("hex").slice(0, 12),
  })),
  null,
  2,
)}\n`;
const target = resolve(root, "apps/agent/src/documents.generated.json");
try {
  if (readFileSync(target, "utf8") === output) process.exit(0);
} catch {}
// Type-check, tests and build each run ingest, and turbo runs them in parallel. Writing a
// temporary file and renaming it means no process can read a half-written file.
const temporary = `${target}.${process.pid}.tmp`;
writeFileSync(temporary, output);
renameSync(temporary, target);
console.log(`Prepared ${docs.length} approved evidence sections.`);
