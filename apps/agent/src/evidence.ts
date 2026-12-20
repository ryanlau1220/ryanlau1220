import type { PublicationRef } from "@ryanlau/knowledge";
import documents from "./documents.generated.json";

export type Evidence = (typeof documents)[number] & { publication?: PublicationRef };
export { documents };

const stop = new Set(
  "the a an is are was were what who where when how which does did do i me my about ryan he his her of to in on and or with for from has have can you tell show explain uses use work worked project projects please this that it its".split(
    " ",
  ),
);
export const searchTerms = (s: string) =>
  s
    .toLowerCase()
    .match(/[a-z0-9][a-z0-9+.#-]*/g)
    ?.filter((x) => x.length > 1 && !stop.has(x)) ?? [];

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
  const ranked = documents
    .map((doc) => {
      const body = `${doc.title} ${doc.section} ${doc.content}`.toLowerCase();
      const score = words.reduce((n, word) => n + (body.includes(word) ? 1 : 0), 0);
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
