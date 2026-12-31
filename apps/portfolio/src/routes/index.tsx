import { createFileRoute, getRouteApi, useNavigate } from "@tanstack/react-router";
import { contactPath } from "@workspace/api/portfolio";
import {
  CERTIFICATIONS,
  EVENTS,
  EXPERIENCES,
  PROFILE,
  PROJECTS,
} from "@workspace/portfolio-catalog";
import { projectMatchesSkill } from "@workspace/portfolio-catalog/relationships";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  Mail,
  MapPin,
  Maximize2,
  Phone,
  Pin,
  Play,
  X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { CopyLinkButton } from "../components/CopyLinkButton";
import { LandingReveal } from "../components/LandingReveal";
import { LiquidBackground } from "../components/LiquidBackground";
import { PortfolioNotes } from "../components/PortfolioNotes";
import { ProjectOrbit } from "../components/ProjectOrbit";
import { RevealText } from "../components/RevealText";
import { Github, Linkedin } from "../components/SocialIcons";
import { Timeline } from "../components/Timeline";
import { loadTurnstile } from "../components/turnstile-client";
import { loadPortfolioKnowledge } from "../portfolio-knowledge.functions";
import {
  getMobileProjectPreviewUrl,
  getProjectPreviewUrl,
  PROJECT_IMAGE_DIMENSIONS,
} from "../project-images";

const SkillsGraph = lazy(() =>
  import("../components/SkillsGraph").then((module) => ({ default: module.SkillsGraph })),
);
const rootRoute = getRouteApi("__root__");

export const Route = createFileRoute("/")({
  beforeLoad: ({ location }) => {
    if (import.meta.env.DEV && new URLSearchParams(location.searchStr).has("__routeError")) {
      throw new Error("Simulated route loading failure");
    }
  },
  loader: () => loadPortfolioKnowledge(),
  component: () => <PortfolioHome notes={Route.useLoaderData()} />,
});

function DevelopmentErrorBoundaryTrigger() {
  const isLocalE2ERunner =
    typeof window !== "undefined" &&
    window.location.hostname === "127.0.0.1" &&
    window.location.port === "3100";

  if (
    (import.meta.env.DEV || isLocalE2ERunner) &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("__errorBoundary")
  ) {
    throw new Error("Manually triggered error boundary");
  }

  return null;
}

export function PortfolioHome({
  notes,
  initialProjectId,
  initialTimelineId,
}: {
  notes: Awaited<ReturnType<typeof loadPortfolioKnowledge>>;
  initialProjectId?: string;
  initialTimelineId?: string;
}) {
  const navigate = useNavigate();
  const siteConfig = rootRoute.useLoaderData();
  const diaryUrl = siteConfig?.diaryUrl ?? null;
  const contactSiteKey = siteConfig?.contactSiteKey;
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [contactForm, setContactForm] = useState({ name: "", email: "", message: "" });
  const contactChallengeRef = useRef<HTMLDivElement>(null);
  const contactWidgetRef = useRef<string | number | null>(null);
  const [contactToken, setContactToken] = useState("");
  const [contactError, setContactError] = useState("");
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeImage, setActiveImage] = useState<{ src: string; alt: string } | null>(null);
  const [shouldLoadSkills, setShouldLoadSkills] = useState(false);
  const [projectFilter, setProjectFilter] = useState<"all" | "pinned" | "hackathon" | "internship">(
    "all",
  );
  const [currentProjectIdx, setCurrentProjectIdx] = useState(() =>
    initialProjectId ? PROJECTS.findIndex((project) => project.id === initialProjectId) : 0,
  );
  const [timelineFocusRequest, setTimelineFocusRequest] = useState<{
    id: string;
    requestId: number;
  } | null>(null);
  // Guard: when routing to a specific project we set filters + index simultaneously;
  // this ref prevents the filter-change effect from immediately resetting index to 0.
  const skipResetRef = useRef(false);
  const previousSelectionRef = useRef({ projectFilter, selectedSkill });
  const timelineRequestIdRef = useRef(0);
  const didHandleInitialLocationRef = useRef(false);
  const skillsSectionRef = useRef<HTMLElement | null>(null);

  const imageDialogRef = useRef<HTMLDialogElement | null>(null);
  const imageCloseButtonRef = useRef<HTMLButtonElement | null>(null);

  const handleRouteToProject = (projectId: string) => {
    // Mark that we are intentionally setting the index; skip the auto-reset effect.
    skipResetRef.current = projectFilter !== "all";
    setProjectFilter("all");
    const idx = PROJECTS.filter(
      (p) => !selectedSkill || projectMatchesSkill(p, selectedSkill),
    ).findIndex((p) => p.id === projectId);
    if (idx !== -1) {
      setCurrentProjectIdx(idx);
      if (initialProjectId || initialTimelineId) {
        void navigate({
          to: "/projects/$projectId",
          params: { projectId },
          replace: true,
          resetScroll: false,
        });
      }
    }
    // Scroll after React has committed the state batch
    setTimeout(() => {
      const element = document.getElementById("projects");
      if (element) {
        element.scrollIntoView({ behavior: "smooth" });
      }
    }, 80);
  };

  const handleRouteToTimeline = (timelineId: string) => {
    timelineRequestIdRef.current += 1;
    setTimelineFocusRequest({ id: timelineId, requestId: timelineRequestIdRef.current });
    if (initialProjectId || initialTimelineId) {
      void navigate({
        to: "/timeline/$timelineId",
        params: { timelineId },
        replace: true,
        resetScroll: false,
      });
    }
  };

  const selectProject = (index: number) => {
    const project = filteredProjects[index];
    if (!project) return;
    setCurrentProjectIdx(index);
    if (initialProjectId) {
      void navigate({
        to: "/projects/$projectId",
        params: { projectId: project.id },
        replace: true,
        resetScroll: false,
      });
    }
  };

  // Position a shared item on first arrival. Carousel URL updates must not scroll the page.
  useEffect(() => {
    if (didHandleInitialLocationRef.current) return;
    if (initialTimelineId) {
      didHandleInitialLocationRef.current = true;
      timelineRequestIdRef.current += 1;
      setTimelineFocusRequest({ id: initialTimelineId, requestId: timelineRequestIdRef.current });
      return; // Timeline scrolls the expanded item into view after rendering it.
    }
    const hashId = window.location.hash.slice(1);
    if (!initialProjectId && !hashId) return;
    const timer = setTimeout(() => {
      didHandleInitialLocationRef.current = true;
      if (initialProjectId) {
        const card = document.querySelector("#projects .project-detail-card");
        if (!card) return;
        const isNarrow = window.matchMedia("(max-width: 767px)").matches;
        const target = isNarrow ? document.querySelector("#projects .project-detail-stage") : card;
        if (!target) return;
        const bounds = target.getBoundingClientRect();
        const headerHeight = document.querySelector("header")?.getBoundingClientRect().height ?? 64;
        const topOffset = isNarrow
          ? headerHeight + 24
          : Math.max(headerHeight + 24, (window.innerHeight - bounds.height) / 2);
        window.scrollTo({ top: window.scrollY + bounds.top - topOffset, behavior: "instant" });
      } else {
        document.getElementById(hashId)?.scrollIntoView({ behavior: "smooth" });
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [initialProjectId, initialTimelineId]);

  useEffect(() => {
    if (
      CSS.supports("(animation-timeline: view()) and (animation-range: entry)") ||
      typeof IntersectionObserver === "undefined"
    )
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const frames =
            entry.target.id === "skills"
              ? [{ opacity: 0.4 }, { opacity: 1 }]
              : [
                  { opacity: 0.4, transform: "translateY(80px) scale(.96)" },
                  { opacity: 1, transform: "none" },
                ];
          entry.target.querySelector(".scene-inner")?.animate(frames, {
            duration: 750,
            easing: "cubic-bezier(.22,1,.36,1)",
          });
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.1 },
    );
    document
      .querySelectorAll(".scene-section:not(.project-shared-entry):not(.timeline-shared-entry)")
      .forEach((section) => {
        observer.observe(section);
      });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const section = skillsSectionRef.current;
    if (!section || typeof IntersectionObserver === "undefined") {
      setShouldLoadSkills(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setShouldLoadSkills(true);
        observer.disconnect();
      },
      { rootMargin: "320px 0px" },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const dialog = imageDialogRef.current;
    if (activeImage && dialog && !dialog.open) {
      dialog.showModal();
      imageCloseButtonRef.current?.focus();
    }
  }, [activeImage]);

  // Filter projects by selected category and skill (technologies or domains)
  const filteredProjects = useMemo(() => {
    let list = PROJECTS;
    if (projectFilter === "pinned") {
      list = list.filter((project) => project.pinned).sort((a, b) => a.pinned! - b.pinned!);
    } else if (projectFilter !== "all") {
      list = list.filter((p) => p.category === projectFilter);
    }
    if (selectedSkill) {
      list = list.filter((p) => projectMatchesSkill(p, selectedSkill));
    }
    return list;
  }, [projectFilter, selectedSkill]);

  const totalProjects = filteredProjects.length;
  const paginationPages = useMemo(() => {
    if (totalProjects <= 6) {
      return Array.from({ length: totalProjects }, (_, i) => i);
    }

    if (currentProjectIdx < 3) {
      return [0, 1, 2, "ellipsis", totalProjects - 2, totalProjects - 1];
    }

    if (currentProjectIdx >= totalProjects - 3) {
      return [0, 1, "ellipsis", totalProjects - 3, totalProjects - 2, totalProjects - 1];
    }

    return [0, "ellipsis-left", currentProjectIdx, "ellipsis-right", totalProjects - 1];
  }, [totalProjects, currentProjectIdx]);

  const activeProjectIndex = Math.min(currentProjectIdx, Math.max(filteredProjects.length - 1, 0));

  // Reset slideshow index when filters change — but skip if a direct project route just set the index
  useEffect(() => {
    const previous = previousSelectionRef.current;
    if (previous.projectFilter === projectFilter && previous.selectedSkill === selectedSkill)
      return;
    previousSelectionRef.current = { projectFilter, selectedSkill };
    if (skipResetRef.current) {
      skipResetRef.current = false;
      return;
    }
    setCurrentProjectIdx(0);
  }, [projectFilter, selectedSkill]);

  useEffect(() => {
    const mount = contactChallengeRef.current;
    if (!contactSiteKey || !mount) return;
    let active = true;
    void loadTurnstile()
      .then(() => {
        if (!active) return;
        if (!window.turnstile) throw new Error("Verification unavailable");
        contactWidgetRef.current = window.turnstile.render(mount, {
          sitekey: contactSiteKey,
          action: "portfolio-contact",
          theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
          callback: setContactToken,
          "expired-callback": () => setContactToken(""),
          "error-callback": () => {
            setContactToken("");
            setContactError("Verification could not load. Please refresh and try again.");
          },
        });
      })
      .catch(() => {
        if (active) setContactError("Verification could not load. Please refresh and try again.");
      });
    return () => {
      active = false;
      if (contactWidgetRef.current !== null) window.turnstile?.remove(contactWidgetRef.current);
      contactWidgetRef.current = null;
      setContactToken("");
    };
  }, [contactSiteKey]);

  const handleContactSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!contactToken || isSubmitting) return;
    const website = new FormData(event.currentTarget).get("website");
    setIsSubmitting(true);
    setContactError("");
    try {
      const response = await fetch(contactPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...contactForm, turnstileToken: contactToken, website }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        throw new Error(failure?.message || "The message could not be sent.");
      }
      setFormSubmitted(true);
      setContactForm({ name: "", email: "", message: "" });
      setTimeout(() => setFormSubmitted(false), 5000);
    } catch (error) {
      setContactError(error instanceof Error ? error.message : "The message could not be sent.");
    } finally {
      setContactToken("");
      if (contactWidgetRef.current !== null) window.turnstile?.reset(contactWidgetRef.current);
      setIsSubmitting(false);
    }
  };

  const scrollToSection = (e: React.MouseEvent<HTMLElement>, id: string) => {
    e.preventDefault();
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: "smooth" });
    }
  };

  return (
    <div className="portfolio-scene w-full">
      <LiquidBackground />
      <LandingReveal />
      <DevelopmentErrorBoundaryTrigger />
      {/* 1. HERO SECTION */}
      <section
        id="home"
        className="hero-scene relative min-h-[85vh] flex items-center justify-center py-20 px-6 bg-grid overflow-hidden border-b border-neutral-100 dark:border-neutral-900"
      >
        <div className="max-w-3xl mx-auto text-center space-y-6 relative z-10 select-text">
          <h1 className="whitespace-nowrap text-[clamp(1.5rem,0.5rem+6.7vw,2.25rem)] sm:text-6xl font-extrabold tracking-tight text-neutral-900 dark:text-white leading-none">
            <RevealText text={PROFILE.name} startDelay={1100} />
          </h1>

          <p className="text-lg sm:text-xl font-medium text-neutral-600 dark:text-neutral-400 font-mono">
            <RevealText text={PROFILE.role} startDelay={1300} />
          </p>

          <p className="max-w-lg mx-auto text-sm sm:text-base text-neutral-500 dark:text-neutral-400 leading-relaxed font-sans">
            {PROFILE.heroSummary}
          </p>

          <div className="flex flex-wrap justify-center gap-4 pt-4">
            <button
              type="button"
              onClick={(e) => scrollToSection(e, "projects")}
              className="inline-flex items-center gap-2 text-xs font-mono px-5 py-2.5 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-100 text-white dark:text-neutral-950 rounded-lg transition-colors font-semibold shadow-sm"
            >
              <span>View Projects</span>
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              onClick={(e) => scrollToSection(e, "contact")}
              className="inline-flex items-center gap-2 text-xs font-mono px-5 py-2.5 bg-white hover:bg-neutral-50 dark:bg-neutral-950 dark:hover:bg-neutral-900 text-neutral-900 dark:text-white border border-neutral-200 dark:border-neutral-800 rounded-lg transition-colors font-semibold"
            >
              <span>Get in Touch</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. ABOUT SECTION */}
      <section
        id="about"
        className="scene-section max-w-6xl mx-auto py-24 px-6 border-b border-neutral-100 dark:border-neutral-900 select-text"
      >
        <div className="scene-inner">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12 items-start">
            <div>
              <h2 className="text-2xl font-bold text-neutral-950 dark:text-white mt-2 font-sans">
                <RevealText text="Who I Am" />
              </h2>
            </div>
            <div className="md:col-span-2 space-y-6 text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {PROFILE.about.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}

              <div className="pt-4 flex flex-wrap gap-2.5">
                <a
                  href={PROFILE.resumePath}
                  target="_blank"
                  className="inline-flex items-center gap-2 text-xs font-mono px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-100 text-white dark:text-neutral-950 rounded-lg transition-colors font-semibold shadow-sm"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={14} />
                  <span>View Resume</span>
                </a>
                <a
                  href={PROFILE.resumePath}
                  download="Ryan Lau_Resume.pdf"
                  className="inline-flex items-center gap-2 text-xs font-mono px-4 py-2.5 border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-700 dark:text-neutral-300 rounded-lg transition-colors font-semibold shadow-sm"
                >
                  <Download size={14} />
                  <span>Download Resume</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. SKILLS SECTION */}
      <section
        id="skills"
        ref={skillsSectionRef}
        className="scene-section max-w-6xl mx-auto py-24 px-6 border-b border-neutral-100 dark:border-neutral-900"
      >
        <div className="scene-inner">
          <div className="text-center space-y-3 mb-10">
            <h2 className="text-3xl font-extrabold text-neutral-900 dark:text-white">
              <RevealText text="Skill Connections" />
            </h2>
          </div>

          {shouldLoadSkills ? (
            <Suspense
              fallback={
                <div
                  className="flex min-h-[626px] items-center justify-center rounded-xl border border-neutral-200 bg-neutral-50 text-sm text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-300 sm:min-h-[684px]"
                  aria-live="polite"
                >
                  Loading skill connections…
                </div>
              }
            >
              <SkillsGraph
                selectedSkill={selectedSkill}
                onSelectSkill={setSelectedSkill}
                onRouteToProject={handleRouteToProject}
                onRouteToTimeline={handleRouteToTimeline}
                projects={PROJECTS}
                experiences={EXPERIENCES}
                events={EVENTS}
              />
            </Suspense>
          ) : (
            <div
              className="min-h-[626px] rounded-xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/50 sm:min-h-[684px]"
              aria-hidden="true"
            />
          )}
        </div>
      </section>

      {/* 4. PROJECTS SECTION */}
      <section
        id="projects"
        className={`scene-section project-scene max-w-6xl mx-auto py-24 px-6 border-b border-neutral-100 dark:border-neutral-900 select-text ${initialProjectId ? "project-shared-entry" : ""}`}
      >
        <div className="scene-inner">
          <div className="mb-8">
            <h2 className="text-2xl font-bold text-neutral-950 dark:text-white mt-2">
              <RevealText text="Featured Projects" />
            </h2>
          </div>

          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-2 mb-10">
            {[
              { id: "pinned", label: "Pinned" },
              { id: "all", label: "All Projects" },
              { id: "internship", label: "Internships" },
              { id: "hackathon", label: "Events" },
            ].map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() =>
                  setProjectFilter(filter.id as "all" | "pinned" | "hackathon" | "internship")
                }
                className={`inline-flex items-center gap-1.5 text-xs px-4 py-2 rounded-full border transition-all font-mono cursor-pointer ${
                  projectFilter === filter.id
                    ? "bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 border-neutral-900 dark:border-white shadow-sm font-semibold"
                    : "bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-400 dark:hover:border-neutral-600"
                }`}
              >
                {filter.id === "pinned" && <Pin size={12} aria-hidden="true" />}
                {filter.label}
              </button>
            ))}
            {selectedSkill && (
              <button
                type="button"
                onClick={() => setSelectedSkill(null)}
                className="text-xs px-4 py-2 rounded-full border border-blue-200 dark:border-blue-900/70 bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 font-mono hover:bg-blue-100 dark:hover:bg-blue-950/60 transition-colors cursor-pointer"
              >
                Clear: {selectedSkill}
              </button>
            )}
          </div>

          <div className="relative project-detail-stage">
            {filteredProjects.length > 1 && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-2 dark:border-neutral-800 dark:bg-neutral-900/50 md:hidden">
                <button
                  type="button"
                  onClick={() =>
                    selectProject(
                      (activeProjectIndex - 1 + filteredProjects.length) % filteredProjects.length,
                    )
                  }
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-mono font-semibold text-neutral-700 transition-colors hover:bg-white dark:text-neutral-300 dark:hover:bg-neutral-950"
                >
                  <ChevronLeft size={15} aria-hidden="true" />
                  Previous
                </button>
                <span className="shrink-0 px-2 text-[10px] font-mono font-semibold tabular-nums text-neutral-500 dark:text-neutral-400">
                  {activeProjectIndex + 1} / {filteredProjects.length}
                </span>
                <button
                  type="button"
                  onClick={() => selectProject((activeProjectIndex + 1) % filteredProjects.length)}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-mono font-semibold text-neutral-700 transition-colors hover:bg-white dark:text-neutral-300 dark:hover:bg-neutral-950"
                >
                  Next
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              </div>
            )}
            {filteredProjects.length === 0 ? (
              <p className="text-center font-mono text-xs text-neutral-500 py-12 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl">
                No projects found matching the filters.
              </p>
            ) : (
              <div className="flex items-stretch gap-6">
                {/* Left Arrow Button */}
                <button
                  type="button"
                  onClick={() =>
                    selectProject(
                      (activeProjectIndex - 1 + filteredProjects.length) % filteredProjects.length,
                    )
                  }
                  className={`hidden md:flex self-start mt-48 p-3.5 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors shadow-sm cursor-pointer shrink-0 ${
                    filteredProjects.length <= 1 ? "opacity-0 pointer-events-none" : ""
                  }`}
                  aria-label="Previous project"
                >
                  <ChevronLeft size={16} />
                </button>

                {/* The selected project remains the only full-size gallery card. */}
                <ProjectOrbit
                  projects={filteredProjects}
                  activeIndex={activeProjectIndex}
                  onSelect={selectProject}
                >
                  {(() => {
                    const project = filteredProjects[activeProjectIndex];
                    if (!project) return null;
                    const hasImage = !!project.imageUrl;
                    const imageDimensions = PROJECT_IMAGE_DIMENSIONS[project.id];
                    return (
                      <div
                        key={project.id}
                        className={`project-detail-card flex-1 min-w-0 group border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 rounded-xl overflow-hidden hover:border-neutral-400 dark:hover:border-neutral-600 transition-all duration-300 shadow-sm flex flex-col ${
                          hasImage ? "md:grid md:grid-cols-[1.15fr_1fr]" : "p-6 sm:p-8 space-y-6"
                        }`}
                      >
                        {hasImage && (
                          <button
                            type="button"
                            onClick={() =>
                              setActiveImage({
                                src: project.imageUrl!,
                                alt: `${project.title} product screenshot`,
                              })
                            }
                            className="relative h-[260px] w-full overflow-hidden bg-gradient-to-br from-neutral-100 via-white to-blue-50/70 text-left dark:from-black dark:via-neutral-950 dark:to-blue-950/20 sm:h-[320px] md:h-auto md:min-h-[320px]"
                            aria-label={`Expand ${project.title} screenshot`}
                          >
                            <span
                              aria-hidden="true"
                              className="absolute inset-0 bg-white/35 dark:bg-neutral-950/20"
                            />
                            <span className="absolute left-5 top-5 z-10 rounded-md border border-white/20 bg-black/55 px-2.5 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-white opacity-0 backdrop-blur-sm transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                              Project preview
                            </span>
                            <picture className="absolute inset-0 z-10 h-full w-full p-3 sm:p-4 md:p-5">
                              <source
                                media="(max-width: 639px)"
                                srcSet={getMobileProjectPreviewUrl(project)}
                              />
                              <img
                                src={getProjectPreviewUrl(project)}
                                alt={`${project.title} product screenshot`}
                                width={imageDimensions?.width}
                                height={imageDimensions?.height}
                                className="h-full w-full rounded-lg border border-white/50 object-contain shadow-xl transition-transform duration-500 group-hover:scale-[1.015] dark:border-white/10"
                                loading="lazy"
                                decoding="async"
                              />
                            </picture>
                            <span className="absolute bottom-5 right-5 flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 bg-black/60 text-white opacity-0 shadow-sm backdrop-blur-sm transition-all duration-200 group-hover:opacity-100 group-focus-within:opacity-100">
                              <Maximize2 size={15} aria-hidden="true" />
                            </span>
                          </button>
                        )}

                        <div
                          className={`w-full ${hasImage ? "p-6 sm:p-8 flex flex-col justify-between space-y-6" : "space-y-6"}`}
                        >
                          {!hasImage && project.category === "internship" && (
                            <span className="inline-flex w-fit rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300">
                              Internship work · Product visuals confidential
                            </span>
                          )}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                              <span className="text-[10px] font-mono font-bold text-blue-600 dark:text-blue-400 uppercase tracking-widest">
                                {project.subtitle}
                              </span>
                              <h3 className="text-xl font-bold text-neutral-900 dark:text-white mt-1">
                                <span className="sr-only">{project.title}</span>
                                <span className="project-title-reveal" aria-hidden="true">
                                  {Array.from(project.title).map((character, index) => (
                                    <span
                                      key={`${index}-${character}`}
                                      style={{ animationDelay: `${Math.min(index, 24) * 24}ms` }}
                                    >
                                      {character === " " ? "\u00a0" : character}
                                    </span>
                                  ))}
                                </span>
                              </h3>
                            </div>
                            <div className="flex items-center gap-3">
                              <CopyLinkButton
                                path={`/projects/${project.id}`}
                                label={project.title}
                                className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-600 dark:text-neutral-400 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
                              />
                              {project.videoUrl && (
                                <a
                                  href={project.videoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-600 dark:text-neutral-400 transition-colors"
                                  title="Watch Demo Video"
                                >
                                  <Play size={16} className="opacity-80" />
                                </a>
                              )}
                              {project.githubUrl && (
                                <a
                                  href={project.githubUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-600 dark:text-neutral-400 transition-colors"
                                  title="GitHub Repo"
                                >
                                  <Github size={16} />
                                </a>
                              )}
                              {project.demoUrl && (
                                <a
                                  href={project.demoUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-neutral-600 dark:text-neutral-400 transition-colors"
                                  title="Live Demo"
                                >
                                  <ExternalLink size={16} />
                                </a>
                              )}
                            </div>
                          </div>

                          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {project.description}
                          </p>

                          {/* Achievements List */}
                          <div className="space-y-2 border-t border-neutral-100 dark:border-neutral-900 pt-4">
                            <span className="text-[10px] font-mono font-bold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider block mb-2">
                              Key Outcomes &amp; Technical Achievements
                            </span>
                            <ul className="space-y-2">
                              {project.achievements.map((ach: string, idx: number) => (
                                <li
                                  key={idx}
                                  className="text-xs text-neutral-600 dark:text-neutral-400 flex items-start gap-2.5 leading-relaxed"
                                >
                                  <CheckCircle
                                    size={14}
                                    className="text-neutral-400 dark:text-neutral-700 shrink-0 mt-0.5"
                                  />
                                  <span>{ach}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          {/* Curated project skills — complete technology relationships stay in the Skills Map. */}
                          <div className="flex flex-wrap gap-1.5 pt-4 border-t border-neutral-100 dark:border-neutral-900">
                            <span className="basis-full text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-400">
                              Top skills
                            </span>
                            {project.featuredTechnologies.map((tech: string) => (
                              <button
                                key={tech}
                                type="button"
                                onClick={() => setSelectedSkill(tech)}
                                className={`text-[10px] font-mono px-2.5 py-1 rounded transition-all cursor-pointer ${
                                  selectedSkill === tech
                                    ? "bg-blue-50 dark:bg-blue-950/20 border border-blue-400 text-blue-600 dark:text-blue-400 font-bold"
                                    : "bg-neutral-50 dark:bg-neutral-900 border border-neutral-200/50 dark:border-neutral-800/50 text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700"
                                }`}
                              >
                                {tech}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </ProjectOrbit>

                {/* Right Arrow Button */}
                <button
                  type="button"
                  onClick={() => selectProject((activeProjectIndex + 1) % filteredProjects.length)}
                  className={`hidden md:flex self-start mt-48 p-3.5 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition-colors shadow-sm cursor-pointer shrink-0 ${
                    filteredProjects.length <= 1 ? "opacity-0 pointer-events-none" : ""
                  }`}
                  aria-label="Next project"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            )}

            {/* Numeric Pagination Indicator */}
            {filteredProjects.length > 1 && (
              <div className="mt-8 hidden select-none items-center justify-center gap-1.5 md:flex">
                {paginationPages.map((page, idx) => {
                  if (typeof page === "string") {
                    return (
                      <span
                        key={`ellipsis-${idx}`}
                        className="text-xs text-neutral-600 dark:text-neutral-400 px-1 font-mono"
                      >
                        ...
                      </span>
                    );
                  }

                  const isActive = page === activeProjectIndex;
                  return (
                    <button
                      key={`page-${page}`}
                      type="button"
                      onClick={() => selectProject(page)}
                      className={`h-7 w-7 rounded-full border text-[11px] font-mono font-semibold flex items-center justify-center transition-all cursor-pointer ${
                        isActive
                          ? "bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 border-neutral-900 dark:border-white shadow-sm font-bold scale-105"
                          : "bg-white dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:border-neutral-400 dark:hover:border-neutral-600"
                      }`}
                      aria-label={`Go to slide ${page + 1}`}
                    >
                      {page + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 5. TIMELINE SECTION */}
      <section
        id="timeline"
        className={`scene-section max-w-6xl mx-auto py-24 px-6 border-b border-neutral-100 dark:border-neutral-900 ${initialTimelineId ? "timeline-shared-entry" : ""}`}
      >
        <div className="scene-inner">
          <div className="text-center space-y-3 mb-12">
            <h2 className="text-3xl font-extrabold text-neutral-900 dark:text-white">
              <RevealText text="Education & Experience" />
            </h2>
          </div>

          <Timeline experiences={EXPERIENCES} events={EVENTS} focusRequest={timelineFocusRequest} />
        </div>
      </section>

      <PortfolioNotes notes={notes} diaryUrl={diaryUrl} />

      {/* 6. CERTIFICATIONS & CREDENTIALS SECTION */}
      <section
        id="certifications"
        className="scene-section max-w-6xl mx-auto py-24 px-6 border-b border-neutral-100 dark:border-neutral-900 select-text"
      >
        <div className="scene-inner">
          <div className="text-center space-y-3 mb-12">
            <h2 className="text-3xl font-extrabold text-neutral-900 dark:text-white">
              <RevealText text="Credentials & Certifications" />
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 items-start gap-6">
            {CERTIFICATIONS.map((certification) => {
              const Icon =
                certification.icon === "award"
                  ? Award
                  : certification.icon === "code"
                    ? Code2
                    : BadgeCheck;
              const iconClassName =
                certification.icon === "award"
                  ? "bg-blue-50 dark:bg-blue-950/20 border-blue-100 dark:border-blue-900/40 text-blue-600 dark:text-blue-400"
                  : certification.icon === "code"
                    ? "bg-neutral-50 dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300"
                    : "bg-amber-50 dark:bg-amber-950/20 border-amber-100 dark:border-amber-900/40 text-amber-600 dark:text-amber-400";

              const isDirectLink = certification.links.length === 1;
              const cardContent = (
                <>
                  <div
                    className={`h-10 w-10 border rounded-lg flex items-center justify-center ${iconClassName}`}
                  >
                    <Icon size={22} aria-hidden="true" />
                  </div>
                  <div className="mt-4">
                    <span className="block text-sm font-bold text-neutral-900 dark:text-white">
                      {certification.title}
                    </span>
                    <span className="block text-xs text-neutral-500 mt-2 leading-relaxed">
                      {certification.description}
                    </span>
                  </div>
                  <div className="mt-auto pt-5 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2" aria-hidden="true">
                      {certification.links.map((link) => (
                        <img
                          key={link.href}
                          src={link.logo}
                          alt=""
                          width={20}
                          height={20}
                          className="h-5 w-5 object-contain"
                        />
                      ))}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                      {isDirectLink
                        ? "Open collection"
                        : `${certification.links.length} ${certification.icon === "code" ? "profiles" : "platforms"}`}
                      {isDirectLink ? (
                        <ExternalLink size={12} aria-hidden="true" />
                      ) : (
                        <ChevronDown
                          size={14}
                          aria-hidden="true"
                          className="transition-transform duration-300 group-open:rotate-180"
                        />
                      )}
                    </span>
                  </div>
                </>
              );
              const triggerClassName =
                "flex w-full min-h-[220px] flex-col p-6 text-left cursor-pointer rounded-xl transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/50 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-blue-500";
              return (
                <article
                  key={certification.title}
                  className="border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 rounded-xl shadow-sm"
                >
                  {isDirectLink ? (
                    <a
                      href={certification.links[0].href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={triggerClassName}
                    >
                      {cardContent}
                    </a>
                  ) : (
                    <details className="credential-disclosure group">
                      <summary className={triggerClassName}>{cardContent}</summary>
                      <ul className="border-t border-neutral-100 dark:border-neutral-800 px-6 py-4 space-y-3">
                        {certification.links.map((link) => (
                          <li key={link.href}>
                            <a
                              href={link.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500"
                            >
                              <img
                                src={link.logo}
                                alt=""
                                width={20}
                                height={20}
                                className="h-5 w-5 object-contain"
                              />
                              {link.label}
                              <ExternalLink size={10} aria-hidden="true" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. CONTACT SECTION */}
      <section id="contact" className="scene-section max-w-6xl mx-auto py-24 px-6 select-text">
        <div className="scene-inner">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
            <div>
              <h2 className="text-2xl font-bold text-neutral-950 dark:text-white mt-2">
                <RevealText text="Let's Connect" />
              </h2>
              <p className="text-xs text-neutral-500 mt-2">
                Have a question or looking to recruit? Drop me an email directly or submit the
                contact form.
              </p>

              <div className="mt-8 space-y-4 font-mono text-xs text-neutral-600 dark:text-neutral-400">
                <div className="flex items-center gap-3">
                  <Mail size={14} className="text-neutral-400" />
                  <a href={`mailto:${PROFILE.contact.email}`} className="hover:text-blue-500">
                    {PROFILE.contact.email}
                  </a>
                </div>
                <div className="flex items-center gap-3">
                  <Phone size={14} className="text-neutral-400" />
                  <a href={`tel:${PROFILE.contact.phone}`} className="hover:text-blue-500">
                    {PROFILE.contact.phone}
                  </a>
                </div>
                <div className="flex items-center gap-3">
                  <MapPin size={14} className="text-neutral-400" />
                  <span>{PROFILE.contact.location}</span>
                </div>
              </div>

              {/* Resume & Social Links */}
              <div className="flex flex-wrap gap-2.5 mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-900">
                <a
                  href={PROFILE.contact.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-[10px] font-semibold font-mono text-neutral-700 dark:text-neutral-300 transition-colors shadow-sm"
                  title="GitHub"
                >
                  <Github size={12} />
                  <span>GitHub</span>
                </a>
                <a
                  href={PROFILE.contact.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:bg-neutral-50 dark:hover:bg-neutral-900 text-[10px] font-semibold font-mono text-neutral-700 dark:text-neutral-300 transition-colors shadow-sm"
                  title="LinkedIn"
                >
                  <Linkedin size={12} />
                  <span>LinkedIn</span>
                </a>
              </div>
            </div>

            <div className="md:col-span-2">
              <form onSubmit={handleContactSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label
                      className="text-[10px] font-bold font-mono text-neutral-600 dark:text-neutral-400 uppercase"
                      htmlFor="form-name"
                    >
                      Name
                    </label>
                    <input
                      id="form-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      maxLength={100}
                      required
                      value={contactForm.name}
                      onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                      className="w-full text-xs font-mono px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 focus:outline-none focus:border-neutral-400 dark:focus:border-neutral-600 text-neutral-900 dark:text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      className="text-[10px] font-bold font-mono text-neutral-600 dark:text-neutral-400 uppercase"
                      htmlFor="form-email"
                    >
                      Email
                    </label>
                    <input
                      id="form-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      maxLength={254}
                      required
                      value={contactForm.email}
                      onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                      className="w-full text-xs font-mono px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 focus:outline-none focus:border-neutral-400 dark:focus:border-neutral-600 text-neutral-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    className="text-[10px] font-bold font-mono text-neutral-600 dark:text-neutral-400 uppercase"
                    htmlFor="form-msg"
                  >
                    Message
                  </label>
                  <textarea
                    id="form-msg"
                    name="message"
                    required
                    rows={7}
                    maxLength={5000}
                    value={contactForm.message}
                    onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                    className="w-full text-xs font-mono px-3.5 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 focus:outline-none focus:border-neutral-400 dark:focus:border-neutral-600 text-neutral-900 dark:text-white resize-none"
                  />
                </div>

                <input
                  type="text"
                  name="website"
                  aria-hidden="true"
                  tabIndex={-1}
                  autoComplete="off"
                  className="hidden"
                />
                <div ref={contactChallengeRef} />
                {!contactSiteKey && (
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    The form is unavailable.{" "}
                    <a href={`mailto:${PROFILE.contact.email}`}>Email Ryan directly.</a>
                  </p>
                )}
                {contactError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {contactError}
                  </p>
                )}
                {formSubmitted ? (
                  <div className="flex items-center gap-2 p-3 bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800/40 rounded-lg text-xs text-green-600 dark:text-green-400 font-mono">
                    <CheckCircle size={14} />
                    <span>Thank you! Your message has been sent successfully.</span>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitting || !contactToken}
                    className="text-xs font-mono px-5 py-2.5 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-100 text-white dark:text-neutral-950 rounded-lg transition-all font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? "Sending..." : "Send Message"}
                  </button>
                )}
              </form>
            </div>
          </div>
        </div>
      </section>

      {activeImage && (
        <dialog
          ref={imageDialogRef}
          className="image-lightbox fixed inset-0 m-0 h-dvh w-screen max-h-none max-w-none items-center justify-center border-0 bg-transparent p-4 open:flex sm:p-8"
          aria-labelledby="expanded-screenshot-title"
          onClose={() => setActiveImage(null)}
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            onClick={() => imageDialogRef.current?.close()}
            aria-label="Close expanded screenshot by clicking outside"
          />
          <div className="pointer-events-none relative flex max-h-full w-full max-w-7xl items-center justify-center">
            <p id="expanded-screenshot-title" className="sr-only">
              {activeImage.alt}
            </p>
            <img
              src={activeImage.src}
              alt={activeImage.alt}
              className="pointer-events-auto max-h-[88vh] w-auto max-w-full rounded-xl border border-white/15 bg-neutral-950 object-contain shadow-2xl"
            />
            <button
              ref={imageCloseButtonRef}
              type="button"
              onClick={() => imageDialogRef.current?.close()}
              className="pointer-events-auto absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-lg border border-white/20 bg-black/60 text-white backdrop-blur-sm transition-colors hover:bg-black/80"
              aria-label="Close expanded screenshot"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
