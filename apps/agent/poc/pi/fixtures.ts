// Small, public source fixture for both orchestration paths.
export const cases = {
  diary: {
    question: "Which database and authentication implementation back Ryan's Diary?",
    id: "diary-architecture",
    evidence:
      "Ryan's Diary uses Cloudflare D1 to store entries and Better Auth for its owner sign-in.",
    expected: ["D1", "Better Auth"],
  },
  portfolio: {
    question: "Which app showcases Ryan's projects and skills?",
    id: "portfolio-overview",
    evidence:
      "Ryan's Portfolio at ryanlau1220.dev presents selected projects, professional experiences and technologies.",
    expected: ["Portfolio"],
  },
} as const;

export type Fixture = (typeof cases)[keyof typeof cases];
