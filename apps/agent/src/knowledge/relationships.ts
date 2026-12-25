import { PROJECTS, SKILL_CATEGORIES, TECHNOLOGY_CATEGORIES } from "@workspace/portfolio-catalog";
import { projectMatchesSkill, projectSkills } from "@workspace/portfolio-catalog/relationships";

const TECH_PROJECTS =
  /^(?:which|what) (?:of )?(?:ryan(?: lau)?['’]s )?projects (?:use|used|mention|are linked to) (.+)$/i;
const COMPARE = /^compare (?:the )?(?:technologies|tech stacks) (?:in|of) (.+) and (.+)$/i;

const skills = new Map(
  [...SKILL_CATEGORIES, ...Object.keys(TECHNOLOGY_CATEGORIES)].map((skill) => [
    skill.toLowerCase(),
    skill,
  ]),
);
const projects = new Map(PROJECTS.map((project) => [project.title.toLowerCase(), project]));

export function lookupRelationships(question: string) {
  const skill = skills.get(TECH_PROJECTS.exec(question)?.[1]?.toLowerCase() ?? "");
  if (skill) {
    const matches = PROJECTS.filter((project) => projectMatchesSkill(project, skill));
    const heading = matches.length
      ? `Ryan’s Portfolio connects **${skill}** to ${matches.length} project${matches.length === 1 ? "" : "s"} through project details or linked events.`
      : `Ryan’s Portfolio has no project or linked event that lists **${skill}**.`;
    return {
      id: `portfolio-skill-${encodeURIComponent(skill.toLowerCase())}`,
      section: `Project connections · ${skill}`,
      answer: [heading, matches.map(({ title }) => `- ${title}`).join("\n")]
        .filter(Boolean)
        .join("\n\n"),
      followUps: matches.slice(0, 3).map(({ title }) => `Tell me about ${title}`),
    };
  }

  const comparison = COMPARE.exec(question);
  if (!comparison) return;
  const left = projects.get(comparison[1].toLowerCase());
  const right = projects.get(comparison[2].toLowerCase());
  if (!left || !right || left === right) return;

  const leftSkills = projectSkills(left);
  const rightSkills = projectSkills(right);
  const common = leftSkills.filter((technology) => rightSkills.includes(technology));
  const format = (items: string[]) => items.join(", ") || "None listed";
  return {
    id: `portfolio-comparison-${left.id}-${right.id}`,
    section: `${left.title} and ${right.title}`,
    answer: [
      "Ryan’s Portfolio lists these technologies in the projects or their linked events.",
      `- **Shared:** ${format(common)}`,
      `- **${left.title}:** ${format(leftSkills.filter((technology) => !common.includes(technology)))}`,
      `- **${right.title}:** ${format(rightSkills.filter((technology) => !common.includes(technology)))}`,
    ].join("\n\n"),
    followUps: [left, right].map(({ title }) => `Tell me about ${title}`),
  };
}
