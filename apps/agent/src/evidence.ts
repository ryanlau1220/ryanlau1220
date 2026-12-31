import type { PublicationRef } from "@workspace/knowledge";
import documents from "./documents.generated.json";

export type Evidence = (typeof documents)[number] & { publication?: PublicationRef };
export { documents };

const stop = new Set(
  "the a an is are was were what who where when how which does did do i me my about ryan he his her of to in on and or with for from has have can you tell show explain uses use please this that it its type today live".split(
    " ",
  ),
);
function lexicalTokens(text: string) {
  return (
    text
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[’']s\b/g, "")
      .match(/[\p{L}\p{N}][\p{L}\p{N}+#.-]*/gu)
      ?.map((term) => term.replace(/[.-]+$/, ""))
      .filter((term) => term.length > 1) ?? []
  );
}

const relatedWords: Record<string, string> = {
  school: "education",
  schools: "education",
  qualification: "education",
  qualifications: "education",
  kelulusan: "education",
  gpa: "cgpa",
  awards: "achievements",
  competitions: "achievements",
  competition: "achievements",
  hackathons: "hackathon",
  universities: "university",
  companies: "experience",
  company: "experience",
  work: "experience",
  worked: "experience",
  jobs: "experience",
  projects: "project",
  intern: "internship",
  internships: "internship",
  educational: "education",
  graduated: "education",
  graduate: "education",
  deployed: "deploy",
  deployment: "deploy",
  deploying: "deploy",
  deployments: "deploy",
  observability: "metrics",
  photos: "photo",
  frameworks: "technologies",
  framework: "technologies",
  database: "technologies",
  databases: "technologies",
  overview: "summary",
  strengths: "summary",
};

function canonical(term: string) {
  return Object.hasOwn(relatedWords, term) ? relatedWords[term] : term;
}

export const searchTerms = (text: string) => lexicalTokens(text).filter((term) => !stop.has(term));

const lexicalCorpus = documents.map((doc) => ({
  doc,
  text: `${doc.title} ${doc.section} ${doc.content}`.toLowerCase(),
  heading: new Set(lexicalTokens(doc.section).map(canonical)),
  body: new Set(lexicalTokens(doc.content).map(canonical)),
}));

const documentFrequency = new Map<string, number>();
for (const { heading, body } of lexicalCorpus) {
  for (const word of new Set([...heading, ...body])) {
    documentFrequency.set(word, (documentFrequency.get(word) ?? 0) + 1);
  }
}

export function retrieve(question: string, priorQuestion = ""): Evidence[] {
  const query = searchTerms(question);
  const contextual = query.length < 3 || /\b(it|its|they|them|that|those|he|his)\b/i.test(question);
  const words = [
    ...new Set([...query, ...(contextual ? searchTerms(priorQuestion).slice(0, 8) : [])]),
  ];
  if (!words.length && /\b(who|background|introduce)\b/i.test(question))
    return documents.filter((doc) => doc.id === "resume-1" || doc.id === "resume-2");
  if (
    /\b(stud(?:y|ied|ies)|education|educational|degree|university|college|qualification)\b/i.test(
      question,
    )
  )
    words.push("education");
  if (!words.length) return [];
  const identity = /\b(who is ryan|who am i|about ryan|ryan.s background|introduce ryan)\b/i.test(
    question,
  );
  const terms = new Map<string, { original: string; weight: number }>();
  for (const original of words) {
    const token = canonical(original);
    const count = documentFrequency.get(token) ?? 0;
    const weight = Math.log1p((lexicalCorpus.length - count + 0.5) / (count + 0.5));
    if (!terms.has(token)) terms.set(token, { original, weight });
  }
  const ranked = lexicalCorpus
    .map(({ doc, heading, body, text }) => {
      let score = 0;
      for (const [token, { original, weight }] of terms) {
        if (heading.has(token)) score += 2 * weight;
        else if (body.has(token)) score += weight;
        else if (original.length > 2 && text.includes(original)) score += 0.25;
      }
      return { doc, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.doc);
  if (identity) {
    const intro = documents.filter((doc) => doc.id === "resume-1" || doc.id === "resume-2");
    return [...intro, ...ranked.filter((doc) => !intro.includes(doc))].slice(0, 5);
  }
  return ranked.slice(0, 5);
}
