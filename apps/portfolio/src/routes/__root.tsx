import {
  createRootRoute,
  HeadContent,
  Link,
  Outlet,
  Scripts,
  useLocation,
  useNavigate,
} from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { EVENTS, EXPERIENCES, PROFILE, PROJECTS } from "@workspace/portfolio-catalog";
import { House, Menu, Moon, RefreshCw, Sun, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { GuestbookLauncher } from "../components/GuestbookLauncher";
import { readSiteConfig } from "../server/site-config";
import appCss from "../styles.css?url";

/** Public, deployment-specific URLs for the browser (canonical links, footer, analytics). */
const loadSiteConfig = createServerFn({ method: "GET" }).handler(() => readSiteConfig());

export const Route = createRootRoute({
  loader: () => loadSiteConfig(),
  head: ({ loaderData, matches }) => {
    const siteUrl = loaderData?.siteUrl ?? "";
    const socialImageUrl = `${siteUrl}${PROFILE.seo.socialImagePath}`;
    const analyticsToken = loaderData?.analyticsToken;
    const path = matches.at(-1)?.pathname ?? "/";
    const project = PROJECTS.find((item) => path === `/projects/${item.id}`);
    const milestone = [...EXPERIENCES, ...EVENTS].find((item) => path === `/timeline/${item.id}`);
    const milestoneTitle = milestone
      ? "company" in milestone
        ? `${milestone.role} at ${milestone.company}`
        : milestone.title
      : "";
    const title = project
      ? `${project.title} · Ryan Lau`
      : milestone
        ? `${milestoneTitle} · Ryan Lau`
        : PROFILE.seo.title;
    const description = project?.description ?? milestone?.description ?? PROFILE.seo.description;
    const socialDescription =
      project?.description ?? milestone?.description ?? PROFILE.seo.socialDescription;
    const pageUrl = `${siteUrl}${project || milestone ? path : "/"}`;
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title },
        {
          name: "description",
          content: description,
        },
        // Open Graph (Social Previews)
        { property: "og:type", content: project || milestone ? "article" : "website" },
        { property: "og:title", content: title },
        {
          property: "og:description",
          content: socialDescription,
        },
        { property: "og:url", content: pageUrl },
        { property: "og:image", content: socialImageUrl },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:type", content: "image/png" },
        // Twitter Card
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        {
          name: "twitter:description",
          content: socialDescription,
        },
        { name: "twitter:image", content: socialImageUrl },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "canonical", href: pageUrl },
        {
          rel: "preload",
          href: "/fonts/geist-latin.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        {
          rel: "preload",
          href: "/fonts/geist-mono-latin.woff2",
          as: "font",
          type: "font/woff2",
          crossOrigin: "anonymous",
        },
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      ],
      scripts: [
        {
          children: `
          (function() {
            const savedTheme = localStorage.getItem('theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
            document.documentElement.setAttribute('data-theme', savedTheme);
          })();
        `,
        },
        ...(!import.meta.env.DEV && analyticsToken
          ? [
              {
                src: "https://static.cloudflareinsights.com/beacon.min.js",
                defer: true,
                "data-cf-beacon": JSON.stringify({ token: analyticsToken }),
              },
            ]
          : []),
      ],
    };
  },
  shellComponent: RootShell,
  component: Outlet,
  errorComponent: RootErrorComponent,
  notFoundComponent: NotFoundComponent,
});

function NotFoundComponent() {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-9rem)] max-w-4xl items-center px-6 py-16">
      <section className="grid w-full overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950 md:grid-cols-[1.05fr_0.95fr]">
        <div className="flex flex-col justify-center p-8 sm:p-12">
          <p className="text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-blue-600 dark:text-blue-400">
            404 · Wrong turn
          </p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white sm:text-4xl">
            Page not found.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            The page or resource you are looking for does not exist, or the screenshot file has not
            been uploaded yet.
          </p>
          <a
            href="/"
            className="mt-8 inline-flex w-fit items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100"
          >
            <House size={14} aria-hidden="true" />
            Return home
          </a>
        </div>
        <RecoveryArtwork />
      </section>
    </div>
  );
}

function RecoveryArtwork() {
  return (
    <div className="group relative min-h-72 overflow-hidden border-t border-neutral-200 bg-neutral-50 p-5 dark:border-neutral-800 dark:bg-neutral-900/40 md:border-l md:border-t-0">
      <div className="absolute inset-0 bg-grid opacity-60 dark:opacity-40" aria-hidden="true" />
      <img
        src="/images/error-ciallo.jpg"
        alt="Friendly Ciallo illustration"
        width={640}
        height={553}
        className="relative h-full w-full rounded-xl border border-neutral-200 object-cover shadow-sm transition-transform duration-700 ease-in-out group-hover:rotate-[360deg] motion-reduce:transition-none dark:border-neutral-800"
      />
    </div>
  );
}

function RootErrorComponent({ reset }: { reset: () => void }) {
  const handleRetry = () => {
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("__errorBoundary");
      url.searchParams.delete("__routeError");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
    reset();
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-9rem)] max-w-4xl items-center px-6 py-4 max-sm:max-[700px]:py-2 sm:py-16">
      <section className="grid w-full overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-950 md:grid-cols-[1.05fr_0.95fr]">
        <div className="flex flex-col justify-center p-6 max-sm:max-[700px]:p-4 sm:p-12">
          <p className="text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-blue-600 dark:text-blue-400">
            500 ·System recovery
          </p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-neutral-950 dark:text-white sm:text-4xl">
            A small hiccup.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            This part of the portfolio did not load as expected. Your browser and the rest of the
            site are still safe—try again, or return to the home page.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100"
            >
              <RefreshCw size={14} aria-hidden="true" />
              Try again
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 px-4 py-2.5 text-xs font-semibold text-neutral-800 transition-colors hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
            >
              <House size={14} aria-hidden="true" />
              Return home
            </a>
          </div>
        </div>
        <RecoveryArtwork />
      </section>
    </div>
  );
}

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <RootLayout>{children}</RootLayout>
        <Scripts />
      </body>
    </html>
  );
}

function RootLayout({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const [activeHash, setActiveHash] = useState("#home");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isClientReady, setIsClientReady] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const siteConfig = Route.useLoaderData();

  const progressBarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setIsClientReady(true);
  }, []);

  // Initialize theme state on client
  useEffect(() => {
    const savedTheme =
      localStorage.getItem("theme") ||
      (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    setTheme(savedTheme as "light" | "dark");
    document.documentElement.setAttribute("data-theme", savedTheme);
  }, []);

  // Listen to scroll progress
  useEffect(() => {
    let animationFrame: number | null = null;
    const updateScrollProgress = () => {
      const totalScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (progressBarRef.current) {
        if (totalScroll > 0) {
          const progress = (window.scrollY / totalScroll) * 100;
          progressBarRef.current.style.width = `${progress}%`;
        } else {
          progressBarRef.current.style.width = "0%";
        }
      }
    };

    const handleScrollProgress = () => {
      if (animationFrame !== null) return;
      animationFrame = window.requestAnimationFrame(() => {
        animationFrame = null;
        updateScrollProgress();
      });
    };

    window.addEventListener("scroll", handleScrollProgress, { passive: true });
    updateScrollProgress();

    return () => {
      window.removeEventListener("scroll", handleScrollProgress);
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
    };
  }, []);

  // Listen to scroll events to update active section in header
  useEffect(() => {
    if (location.pathname !== "/") {
      setActiveHash("");
      return;
    }

    let animationFrame: number | null = null;
    const updateActiveSection = () => {
      const sections = document.querySelectorAll("section[id]");
      let currentSectionId = "#home";
      const scrollPos = window.scrollY + 120; // offset for header

      sections.forEach((section) => {
        const top = (section as HTMLElement).offsetTop;
        const height = (section as HTMLElement).offsetHeight;
        const id = section.getAttribute("id");
        if (id && scrollPos >= top && scrollPos < top + height) {
          currentSectionId = `#${id}`;
        }
      });

      // Check if user has scrolled to the absolute bottom of the page
      const isAtBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 20;
      if (isAtBottom) {
        currentSectionId = "#contact";
      }

      setActiveHash((prev) => (prev !== currentSectionId ? currentSectionId : prev));
    };

    const handleScroll = () => {
      if (animationFrame !== null) return;
      animationFrame = window.requestAnimationFrame(() => {
        animationFrame = null;
        updateActiveSection();
      });
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    // Small delay to let child page mount and calculate coordinates correctly
    const timer = setTimeout(handleScroll, 150);

    return () => {
      window.removeEventListener("scroll", handleScroll);
      clearTimeout(timer);
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
    };
  }, [location.pathname]);

  const toggleTheme = (event: React.MouseEvent<HTMLButtonElement>) => {
    const nextTheme = theme === "light" ? "dark" : "light";
    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const update = () => {
      flushSync(() => setTheme(nextTheme));
      document.documentElement.setAttribute("data-theme", nextTheme);
      try {
        localStorage.setItem("theme", nextTheme);
      } catch {
        /* Theme still works without storage. */
      }
    };
    if (!document.startViewTransition) {
      update();
      return;
    }
    const root = document.documentElement;
    root.classList.toggle("theme-reveal-contract", nextTheme === "light");
    const transition = document.startViewTransition(update);
    void transition.ready
      .then(() => {
        const small = `circle(0px at ${x}px ${y}px)`;
        const large = `circle(${radius}px at ${x}px ${y}px)`;
        root.animate(
          { clipPath: nextTheme === "dark" ? [small, large] : [large, small] },
          {
            duration: 275,
            easing: "ease-in-out",
            fill: "forwards",
            pseudoElement:
              nextTheme === "dark" ? "::view-transition-new(root)" : "::view-transition-old(root)",
          },
        );
      })
      .catch(() => {});
    void transition.finished.then(
      () => root.classList.remove("theme-reveal-contract"),
      () => root.classList.remove("theme-reveal-contract"),
    );
  };

  const handleNavClick = (e: React.MouseEvent<HTMLElement>, href: string, closeMenu = false) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const isHashLink = href.includes("#");
    if (!isHashLink) return;
    e.preventDefault();
    const id = href.split("#")[1];
    if (location.pathname !== "/") {
      void navigate({ to: "/", hash: id });
      return;
    }
    const element = document.getElementById(id);
    if (element) {
      const scroll = () => element.scrollIntoView({ behavior: "smooth" });
      if (closeMenu) {
        requestAnimationFrame(() => requestAnimationFrame(scroll));
      } else {
        scroll();
      }
      setActiveHash(`#${id}`);
    }
  };

  const navLinks = [
    { href: "/#home", label: "Home" },
    { href: "/#about", label: "About" },
    { href: "/#skills", label: "Skills" },
    { href: "/#projects", label: "Projects" },
    { href: "/#timeline", label: "Timeline" },
    { href: "/#certifications", label: "Certifications" },
    { href: "/#contact", label: "Contact" },
  ];

  const isActive = (href: string) => {
    if (href.startsWith("/#")) {
      const targetHash = `#${href.split("#")[1]}`;
      return activeHash === targetHash && location.pathname === "/";
    }
    return location.pathname === href;
  };

  return (
    <div
      className="min-h-screen flex flex-col bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 selection:bg-blue-500/10 selection:text-blue-500"
      data-app-ready={isClientReady ? "true" : "false"}
    >
      <a
        href="#main-content"
        className="sr-only fixed left-4 top-4 z-[60] rounded-md bg-neutral-900 px-3 py-2 text-xs font-mono font-semibold text-white focus:not-sr-only dark:bg-white dark:text-neutral-950"
      >
        Skip to content
      </a>
      {/* Navigation Header */}
      <header className="sticky top-0 z-50 w-full border-b border-neutral-200/85 dark:border-neutral-900/80 bg-white/70 dark:bg-neutral-950/70 backdrop-blur-md transition-all duration-200">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link
            to="/"
            hash="home"
            className="flex items-center gap-2 font-mono text-sm font-bold tracking-tight hover:opacity-85"
          >
            <span className="h-2 w-2 rounded-full bg-blue-500 shadow-[0_0_10px_#3b82f6]" />
            <span>{PROFILE.shortName}</span>
          </Link>

          {/* Desktop Nav links */}
          <nav className="hidden md:flex items-center gap-6">
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleNavClick(e, link.href)}
                className={`text-xs font-mono transition-colors hover:text-neutral-900 dark:hover:text-white ${
                  isActive(link.href)
                    ? "text-neutral-900 dark:text-white font-bold"
                    : "text-neutral-500 dark:text-neutral-400"
                }`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Controls (Theme Toggle) */}
          <div className="hidden md:flex items-center gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-neutral-500 hover:text-neutral-900 dark:hover:text-white cursor-pointer transition-colors"
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
            </button>
          </div>

          {/* Mobile menu trigger */}
          <div className="flex md:hidden items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-500 cursor-pointer"
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
            >
              {theme === "light" ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 cursor-pointer"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation"
            >
              {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
          </div>
        </div>

        {/* Mobile menu drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-neutral-200 dark:border-neutral-900 bg-white dark:bg-neutral-950 p-6 space-y-4 animate-fade-in">
            <nav id="mobile-navigation" className="flex flex-col gap-4">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => {
                    setMobileMenuOpen(false);
                    handleNavClick(e, link.href, true);
                  }}
                  className={`text-sm font-mono transition-colors ${
                    isActive(link.href)
                      ? "text-neutral-900 dark:text-white font-bold"
                      : "text-neutral-500"
                  }`}
                >
                  {link.label}
                </a>
              ))}
            </nav>
          </div>
        )}
        {/* Scroll Progress Bar (Racing Line) */}
        <div ref={progressBarRef} className="scroll-progress-bar" />
      </header>

      {/* Main Outlet */}
      <main id="main-content" className="flex-1" tabIndex={-1}>
        {children}
      </main>

      <footer className="border-t border-neutral-100 dark:border-neutral-900 bg-neutral-50/60 dark:bg-neutral-950/60">
        <div className="max-w-6xl mx-auto px-6 py-5 text-center text-[11px] text-neutral-500 dark:text-neutral-400">
          © Ryan Lau Jun Hong · {new Date().getUTCFullYear()}
          {[
            { label: "My Diary", url: siteConfig?.diaryUrl },
            { label: "My Agent", url: siteConfig?.agentUrl },
            { label: "My Documentation", url: siteConfig?.docsUrl },
          ].map(({ label, url }) =>
            url ? (
              <span className="whitespace-nowrap" key={label}>
                {" · "}
                <a
                  href={url}
                  target="_blank"
                  rel="noopener"
                  className="underline-offset-2 transition-colors hover:text-neutral-900 hover:underline dark:hover:text-white"
                >
                  {label}
                </a>
              </span>
            ) : null,
          )}
        </div>
      </footer>

      <GuestbookLauncher />
    </div>
  );
}
