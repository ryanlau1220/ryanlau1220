import { createFileRoute, notFound } from "@tanstack/react-router";
import { PROJECTS } from "@workspace/portfolio-catalog";
import { loadPortfolioKnowledge } from "../../portfolio-knowledge.functions";
import { PortfolioHome } from "../index";

export const Route = createFileRoute("/projects/$projectId")({
  loader: ({ params }) => {
    if (!PROJECTS.some((project) => project.id === params.projectId)) throw notFound();
    return loadPortfolioKnowledge();
  },
  component: ProjectLink,
});

function ProjectLink() {
  const { projectId } = Route.useParams();
  return <PortfolioHome notes={Route.useLoaderData()} initialProjectId={projectId} />;
}
