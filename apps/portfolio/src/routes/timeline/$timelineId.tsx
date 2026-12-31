import { createFileRoute, notFound } from "@tanstack/react-router";
import { EVENTS, EXPERIENCES } from "@workspace/portfolio-catalog";
import { loadPortfolioKnowledge } from "../../portfolio-knowledge.functions";
import { PortfolioHome } from "../index";

export const Route = createFileRoute("/timeline/$timelineId")({
  loader: ({ params }) => {
    if (![...EXPERIENCES, ...EVENTS].some((item) => item.id === params.timelineId)) {
      throw notFound();
    }
    return loadPortfolioKnowledge();
  },
  component: TimelineLink,
});

function TimelineLink() {
  const { timelineId } = Route.useParams();
  return <PortfolioHome notes={Route.useLoaderData()} initialTimelineId={timelineId} />;
}
