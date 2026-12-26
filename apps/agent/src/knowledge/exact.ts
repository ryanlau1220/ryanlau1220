import { documents, type Evidence } from "../evidence";

type ExactAnswer = { answer: string; sources: Evidence[]; followUps?: string[] };

const normalize = (question: string) =>
  question
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.!?。！？]$/, "");
const source = (id: string) => documents.find((document) => document.id === id);
const excerpt = (answer: string, document: Evidence): ExactAnswer => ({
  answer,
  sources: [document],
});

// Remove PDF layout markers and reflow the original contribution text.
function resumeExcerpt(content: string) {
  return content
    .replace(/^(.+?) {2,}Live Demo \| GitHub Repo$/gm, "\n\n**$1**")
    .replace(/^•[ \t]*(.+ \| .+)$/gm, "\n\n- **$1**.")
    .replace(/^•[ \t]*/gm, "\n\n- ")
    .replace(/(?<!\n)\n(?!\n)/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function workAnswer(query: string, previous: string): ExactAnswer | undefined {
  const document = source("resume-4");
  if (!document) return;

  const history =
    !previous && /^where (?:has ryan(?: lau)? worked|did ryan(?: lau)? work)$/i.test(query);
  const company = !previous
    ? /^what did ryan(?: lau)? (?:do|work on) at ([\w -]+)$/i.exec(query)?.[1]
    : /^what did he work on there$/i.test(query)
      ? /^(?:tell me about|describe) ryan(?: lau)?['’]s (?:internship|work) at ([\w -]+)$/i.exec(
          previous,
        )?.[1]
      : undefined;
  if (!history && !company) return;

  // Start each entry at a role line followed by the employer and its date range.
  const roles = Array.from(
    document.content.matchAll(/^([^\n•]+)\n([^\n•]+?) {2,}([^\n]+ – [^\n]+)$/gm),
  );
  if (!roles.length) return;
  const headings = roles.map(
    ([, role, employer, dates]) => `**${role}** at ${employer} (${dates})`,
  );
  if (history) return excerpt(`Ryan’s résumé lists:\n\n- ${headings.join("\n- ")}`, document);

  const name = company?.toLowerCase();
  const matches = roles.filter(([, , employer]) => {
    const listed = employer.toLowerCase();
    return name && (listed === name || (name.includes(" ") && listed.startsWith(`${name} `)));
  });
  if (matches.length !== 1) return;
  const role = matches[0];
  const index = roles.indexOf(role);
  const content = document.content.slice(role.index! + role[0].length, roles[index + 1]?.index);
  if (!/^•/m.test(content)) return;
  return excerpt(`${headings[index]}\n\n${resumeExcerpt(content)}`, document);
}

function educationAnswer(query: string): ExactAnswer | undefined {
  let intro: string;
  if (
    /^ryan(?: lau)?\s*(?:在哪[里裡]读书|在哪[里裡]讀書|在哪[里裡]上学|在哪[里裡]上學)$/iu.test(
      query,
    )
  ) {
    intro = "Ryan 的履历列出了以下教育经历";
  } else if (/^di mana ryan(?: lau)? belajar(?: dan apa yang dipelajarinya)?$/i.test(query)) {
    intro = "Riwayat pendidikan Ryan";
  } else if (
    /^(?:what has ryan(?: lau)? studied|where (?:does|did) ryan(?: lau)? study)$/i.test(query)
  ) {
    intro = "Ryan’s résumé lists these qualifications";
  } else {
    return;
  }

  const document = source("resume-2");
  if (!document) return;
  const [school, ...programs] = document.content.split("\n").filter((line) => line.trim());
  const entries = programs.map((line) => /^(.+?)\s*\|.+? {2,}(.+ – .+)$/.exec(line));
  if (!school || !entries.length || entries.some((entry) => !entry)) return;
  const qualifications = entries.map((entry) => `- ${entry?.[1]} (${entry?.[2]})`).join("\n");
  return excerpt(`${intro}\n\n**${school}**\n\n${qualifications}`, document);
}

function projectAnswer(query: string): ExactAnswer | undefined {
  const broad =
    /^(?:what|which) projects (?:has ryan(?: lau)? (?:built|worked on)|did ryan(?: lau)? (?:build|work on))$/i.test(
      query,
    );
  const title = /^what did ryan(?: lau)? (?:personally )?contribute to ([\w -]+)$/i.exec(
    query,
  )?.[1];
  const observability =
    /^(?:what|which) observability tools (?:has ryan(?: lau)? used|did ryan(?: lau)? use)$/i.test(
      query,
    );
  if (!broad && !title && !observability) return;

  const projects = source("resume-5");
  if (!projects) return;
  if (observability) {
    const passages = resumeExcerpt(projects.content)
      .split(/(?=^\*\*)/m)
      .flatMap((section) => {
        const [heading, ...bullets] = section.trim().split("\n\n");
        const relevant = bullets.filter((bullet) =>
          /^- .*\b(?:observability|distributed tracing)\b/i.test(bullet),
        );
        return relevant.length ? [heading, ...relevant] : [];
      });
    if (passages.length) {
      return excerpt(
        `Ryan’s résumé documents this observability work.\n\n${passages.join("\n\n")}`,
        projects,
      );
    }
    return;
  }
  if (broad) {
    const awards = source("resume-6");
    if (!awards) return;
    return {
      answer: `Ryan’s résumé documents these contributions.\n\n**Project experience**\n\n${resumeExcerpt(projects.content)}\n\n**Awards and achievements**\n\n${resumeExcerpt(awards.content)}`,
      sources: [projects, awards],
    };
  }

  const entries = Array.from(
    projects.content.matchAll(/^([^|\n]+) \| .+ {2,}Live Demo \| GitHub Repo$/gm),
  );
  const index = entries.findIndex(([, name]) => name.toLowerCase() === title?.toLowerCase());
  if (index === -1) return;
  const entry = entries[index];
  const content = projects.content.slice(entry.index, entries[index + 1]?.index);
  if (!/^•/m.test(content)) return;
  return excerpt(resumeExcerpt(content), projects);
}

export function lookupExactAnswer(
  question: string,
  previousQuestion: string,
): ExactAnswer | undefined {
  const query = normalize(question);
  const previous = normalize(previousQuestion);
  const work = workAnswer(query, previous);
  if (work || previous) return work;

  if (/^who is ryan(?: lau)?(?: and what does he focus on)?$/i.test(query)) {
    const document = source("resume-1");
    if (document) return excerpt(`Ryan is a ${document.content.replace(/\n/g, " ")}`, document);
  }

  if (
    /^(?:what safeguards does the portfolio guestbook use|how is the portfolio guestbook protected)$/i.test(
      query,
    )
  ) {
    const document = source("portfolio");
    const safeguards = document?.content.split(/\n\n/)[0];
    if (document && safeguards?.startsWith("- ")) return excerpt(safeguards, document);
  }

  const language =
    /^does ryan(?: lau)? list ([a-z][\w+#. -]*) as a programming language on his r[ée]sum[ée]$/i.exec(
      query,
    )?.[1];
  const listing = /^(?:what|which) programming languages does ryan(?: lau)? list$/i.test(query);
  if (language || listing) {
    const document = source("resume-3");
    const listed = document?.content.match(/^Programming Languages: (.+)$/m)?.[1];
    if (document && listed) {
      const members = listed.split(",").map((item) => item.trim().toLowerCase());
      const prefix = language
        ? `Ryan’s résumé ${members.includes(language.toLowerCase()) ? "lists" : "does not list"} **${language}** as a programming language. `
        : "";
      return excerpt(`${prefix}The programming languages listed are ${listed}.`, document);
    }
  }

  return educationAnswer(query) ?? projectAnswer(query);
}
