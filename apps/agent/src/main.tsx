import {
  Activity,
  Archive,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpFromLine,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clipboard,
  Copy,
  ExternalLink,
  FileText,
  FlaskConical,
  Info,
  Layers2,
  ListTree,
  LoaderCircle,
  MessageCircle,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import {
  Component,
  type FormEvent,
  type KeyboardEvent,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { AG_UI_ENDPOINT, buildAgUiInput } from "./ag-ui";
import {
  type Answer,
  type Citation,
  type Evidence,
  isAnswer,
  readChatResponse,
  type StreamStatus,
} from "./chat-stream";
import "./style.css";
import type { A2uiAction } from "./a2ui";
import { pageVerifier } from "./turnstile";

const A2uiAnswer = lazy(() =>
  import("./A2uiAnswer").then((module) => ({ default: module.A2uiAnswer })),
);

class SurfaceBoundary extends Component<
  { fallback: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="message-content">{this.props.fallback}</div>
    ) : (
      this.props.children
    );
  }
}

/** Move focus and selection together, as expected for an automatic tab list. */
function navigateTabs(event: KeyboardEvent<HTMLButtonElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  const tabs = Array.from(
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
  );
  const index = tabs.indexOf(event.currentTarget);
  if (index < 0 || !tabs.length) return;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}

type Message = { role: "user" | "assistant"; content: string; detail?: Answer };
const isMessage = (value: unknown): value is Message => {
  if (!value || typeof value !== "object") return false;
  const { role, content, detail } = value as Partial<Message>;
  return (
    (role === "user" || role === "assistant") &&
    typeof content === "string" &&
    (detail === undefined || isAnswer(detail))
  );
};
type LeftTab = "Event" | "Request" | "Response";
type RightTab = "Trace" | "State" | "Artifacts" | "Sessions" | "Eval";
const leftTabs = [
  { name: "Event", icon: Clipboard },
  { name: "Request", icon: ArrowUpFromLine },
  { name: "Response", icon: ArrowDownToLine },
] as const;
const rightTabs = [
  { name: "Trace", icon: ListTree },
  { name: "State", icon: Braces },
  { name: "Artifacts", icon: Archive },
  { name: "Sessions", icon: MessagesSquare },
  { name: "Eval", icon: FlaskConical },
] as const;
const prompts = [
  "Who is Ryan and what does he focus on?",
  "What did Ryan do at First Pavilion?",
  "Which projects use TypeScript?",
];

function sourceHref(url: string) {
  const { hostname, protocol } = window.location;
  if (
    (hostname === "localhost" || hostname === "127.0.0.1") &&
    url.startsWith("https://ryanlau1220.dev/")
  ) {
    return `${protocol}//${hostname}:3000${url.slice("https://ryanlau1220.dev".length)}`;
  }
  return url;
}

function CitationPreview({ citation, evidence }: { citation: Citation; evidence?: Evidence }) {
  const diary = citation.url.startsWith("/api/sources/diary/");
  const [open, setOpen] = useState(false);
  const previewGeneration = useRef(0);
  const [diarySource, setDiarySource] = useState<
    { status: "loading" | "missing" | "error"; text?: never } | { status: "ready"; text: string }
  >({ status: "loading" });

  useEffect(() => {
    if (!diary || !open) return;
    const controller = new AbortController();
    const generation = previewGeneration.current;
    const current = () => !controller.signal.aborted && previewGeneration.current === generation;
    async function checkSource() {
      try {
        const response = await fetch(citation.url, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!current()) return;
        if (response.status === 404) {
          setDiarySource({ status: "missing" });
          return;
        }
        if (!response.ok) {
          setDiarySource({ status: "error" });
          return;
        }
        const text = await response.text();
        if (current()) setDiarySource({ status: "ready", text });
      } catch {
        if (current()) setDiarySource({ status: "error" });
      }
    }
    void checkSource();
    return () => controller.abort();
  }, [citation.url, diary, open]);

  const content = diary
    ? diarySource.status === "ready"
      ? diarySource.text
      : null
    : evidence?.content;

  return (
    <details
      className="citation-preview"
      onToggle={(event) => {
        const expanded = event.currentTarget.open;
        previewGeneration.current += 1;
        if (!expanded) setDiarySource({ status: "loading" });
        setOpen(expanded);
      }}
    >
      <summary>
        <FileText size={12} aria-hidden="true" />
        <span>
          {citation.title} · {citation.section}
        </span>
        <ChevronDown size={11} aria-hidden="true" />
      </summary>
      <div className="citation-detail">
        {diary && diarySource.status === "loading" ? (
          <p role="status">Checking source…</p>
        ) : diary && diarySource.status === "missing" ? (
          <p role="status">This revision is no longer available.</p>
        ) : diary && diarySource.status === "error" ? (
          <p role="status">Could not check this source. Reopen the citation to retry.</p>
        ) : (
          <>
            {content ? <p className="citation-excerpt">{content}</p> : <p>Excerpt unavailable.</p>}
            <a href={sourceHref(citation.url)} target="_blank" rel="noreferrer">
              Read full source <ExternalLink size={11} aria-hidden="true" />
            </a>
          </>
        )}
      </div>
    </details>
  );
}

const storageKey = "ryan-agent-session-v1";
function restorableMessages(messages: Message[]) {
  const usesDiary = (message: Message | undefined) => {
    const detail = message?.detail;
    return (
      detail &&
      [...detail.evidence, ...detail.citations].some(({ url }) =>
        url.startsWith("/api/sources/diary/"),
      )
    );
  };
  return messages.filter((message, index) =>
    message.role === "assistant" ? !usesDiary(message) : !usesDiary(messages[index + 1]),
  );
}

function readMessages(): Message[] {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    // Stored data can be stale or edited, and rendering malformed entries would crash the app.
    return Array.isArray(data) ? restorableMessages(data.filter(isMessage)) : [];
  } catch {
    return [];
  }
}
function App() {
  const [messages, setMessages] = useState<Message[]>(readMessages);
  const [input, setInput] = useState("");
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<StreamStatus[]>([]);
  const [verifying, setVerifying] = useState(false);
  const turnstileRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>("Event");
  const [rightTab, setRightTab] = useState<RightTab>("Trace");
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 760);
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth > 760);
  const [chatOpen, setChatOpen] = useState(true);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const reverseAnswerIndex = [...messages].reverse().findIndex((m) => m.role === "assistant");
  const lastAnswerIndex = reverseAnswerIndex < 0 ? -1 : messages.length - reverseAnswerIndex - 1;
  const activeIndex = selectedIndex ?? lastAnswerIndex;
  const selected = messages[activeIndex]?.detail;
  const traceEvents = Array.isArray(selected?.events) ? selected.events : [];
  const selectedEvent =
    traceEvents.find((event) => event.id === selectedEventId) ?? traceEvents.at(-1);
  const question =
    activeIndex >= 0
      ? [...messages.slice(0, activeIndex)].reverse().find((m) => m.role === "user")?.content
      : undefined;
  useEffect(() => {
    // Start verification early so a token is usually ready before the first question.
    pageVerifier(turnstileRef.current).catch(() => undefined);
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(restorableMessages(messages)));
    } catch {
      /* Browser storage is optional. */
    }
  }, [messages]);
  useEffect(() => {
    if (messages.length || busy)
      threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy]);
  const eventIndices = messages.flatMap((message, index) => (message.detail ? [index] : []));
  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus("Copied");
      setCopiedKey(key);
    } catch {
      setCopyStatus("Unable to copy");
      setCopiedKey(null);
    }
    window.setTimeout(() => {
      setCopyStatus("");
      setCopiedKey((current) => (current === key ? null : current));
    }, 2500);
  }
  const [threadId] = useState(() => crypto.randomUUID());
  async function send(value: string, retry = false, a2uiAction?: A2uiAction) {
    const text = value.trim();
    if (!text || busy) return;
    const next: Message[] = retry ? messages : [...messages, { role: "user", content: text }];
    const controller = new AbortController();
    requestRef.current = controller;
    setMessages(next);
    setInput("");
    setError("");
    setBusy(true);
    setProgress([]);
    setSelectedIndex(null);
    setSelectedEventId(null);
    try {
      setVerifying(true);
      const turnstileToken = await (
        await pageVerifier(turnstileRef.current, controller.signal)
      ).token(controller.signal);
      setVerifying(false);
      let response: Response;
      try {
        response = await fetch(AG_UI_ENDPOINT, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
          body: JSON.stringify(
            buildAgUiInput(
              { threadId, runId: crypto.randomUUID() },
              next,
              turnstileToken,
              a2uiAction,
            ),
          ),
        });
      } catch {
        throw new Error("Couldn't reach the agent. Check your connection and try again.");
      }
      const data = await readChatResponse(response, (event) =>
        // A finished step replaces its "started" entry, keeping the order steps began in.
        setProgress((steps) =>
          steps.some((step) => step.id === event.id)
            ? steps.map((step) => (step.id === event.id ? event : step))
            : [...steps, event],
        ),
      );
      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: data.answer, detail: data },
      ]);
    } catch (err) {
      setError(
        controller.signal.aborted
          ? "Response stopped."
          : err instanceof Error
            ? err.message
            : "Could not reach the agent.",
      );
    } finally {
      requestRef.current = null;
      setBusy(false);
      setVerifying(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void send(input);
  }
  function reset() {
    setMessages([]);
    setSelectedIndex(null);
    setError("");
    setProgress([]);
    inputRef.current?.focus();
  }
  function inspect(index: number) {
    setSelectedIndex(index);
    setSelectedEventId(null);
    setLeftOpen(true);
    setRightOpen(window.innerWidth > 760);
    setLeftTab("Event");
  }
  return (
    <main
      className={`workspace ${!leftOpen ? "left-closed" : ""} ${!rightOpen ? "right-closed" : ""} ${!chatOpen ? "chat-closed" : ""}`}
    >
      <span className="sr-only" role="status">
        {copyStatus}
      </span>
      <section className="panel inspector" aria-label="Event inspector">
        <div className="panel-heading">
          <div className="panel-title">
            <span className="heading-icon">
              <Clipboard size={16} />
            </span>
            <div>
              <strong>Event Inspector</strong>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => setLeftOpen(!leftOpen)}
            aria-label={leftOpen ? "Collapse event inspector" : "Expand event inspector"}
            title={leftOpen ? "Collapse event inspector" : "Expand event inspector"}
          >
            {leftOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
        </div>
        {!leftOpen && (
          <nav className="collapsed-tabs" aria-label="Event details">
            {leftTabs.map(({ name, icon: Icon }) => (
              <button
                type="button"
                key={name}
                title={name}
                aria-label={name}
                onClick={() => {
                  setLeftTab(name);
                  setLeftOpen(true);
                }}
              >
                <Icon size={18} aria-hidden="true" />
              </button>
            ))}
          </nav>
        )}
        {leftOpen && (
          <>
            <div className="tabs" role="tablist" aria-label="Event details">
              {leftTabs.map(({ name: tab, icon: Icon }) => (
                <button
                  type="button"
                  role="tab"
                  id={`event-tab-${tab.toLowerCase()}`}
                  aria-controls="event-tabpanel"
                  aria-selected={leftTab === tab}
                  tabIndex={leftTab === tab ? 0 : -1}
                  aria-label={tab}
                  title={tab}
                  className={leftTab === tab ? "selected" : ""}
                  onClick={() => setLeftTab(tab)}
                  onKeyDown={navigateTabs}
                  key={tab}
                >
                  <Icon size={15} aria-hidden="true" />
                  {leftTab === tab && <span>{tab}</span>}
                </button>
              ))}
            </div>
            <div
              className="panel-body"
              role="tabpanel"
              id="event-tabpanel"
              aria-labelledby={`event-tab-${leftTab.toLowerCase()}`}
            >
              {!selected ? (
                <div className="empty-inspector compact">
                  <Clipboard size={22} />
                  <h3>No event selected</h3>
                  <p>Choose a response to inspect its evidence.</p>
                </div>
              ) : leftTab === "Event" ? (
                <>
                  <div className="section-label">
                    SELECTED EVENT{" "}
                    <span>
                      {`${eventIndices.indexOf(activeIndex) + 1} / ${eventIndices.length}`}
                    </span>
                  </div>
                  {
                    <div className="event-navigation">
                      <button
                        type="button"
                        aria-label="Previous event"
                        disabled={eventIndices.indexOf(activeIndex) <= 0}
                        onClick={() =>
                          setSelectedIndex(eventIndices[eventIndices.indexOf(activeIndex) - 1])
                        }
                      >
                        <ChevronLeft size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label="Next event"
                        disabled={eventIndices.indexOf(activeIndex) >= eventIndices.length - 1}
                        onClick={() =>
                          setSelectedIndex(eventIndices[eventIndices.indexOf(activeIndex) + 1])
                        }
                      >
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  }
                  <div className="event-card">
                    <div className="event-card-top">
                      <span className="event-symbol">
                        <Sparkles size={16} />
                      </span>
                      <div>
                        <strong>{selectedEvent?.label ?? "Answer"}</strong>
                        <small>
                          {selectedEvent
                            ? (selectedEvent.detail ?? selectedEvent.status)
                            : "No recorded event details"}
                        </small>
                      </div>
                      {selectedEvent?.status === "failed" ? (
                        <X size={15} />
                      ) : selectedEvent ? (
                        <Check size={15} />
                      ) : null}
                    </div>
                    <div className="event-meta">
                      <span>TYPE</span>
                      <code>{selectedEvent?.type ?? "unavailable"}</code>
                      {selectedEvent?.type === "model" && (
                        <>
                          <span>MODEL</span>
                          <code>{selected.model}</code>
                        </>
                      )}
                      <span>DURATION</span>
                      <code>
                        {selectedEvent?.elapsedMs != null ? `${selectedEvent.elapsedMs} ms` : "—"}
                      </code>
                    </div>
                  </div>
                  <div className="section-label spaced">
                    EVIDENCE <span>{selected?.evidence.length ?? 0} SOURCES</span>
                  </div>
                  {selected.evidence.map((source) => (
                    <a
                      className="evidence-card evidence-link"
                      key={source.id}
                      href={sourceHref(source.url)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileText size={15} />
                      <span>
                        <strong>{source.title}</strong>
                        <small>{source.section}</small>
                      </span>
                      <ExternalLink size={15} />
                    </a>
                  ))}
                </>
              ) : leftTab === "Request" ? (
                <>
                  <div className="section-label">YOUR QUESTION</div>
                  <div className="paper-card">
                    <span className="paper-kicker">REQUEST / USER</span>
                    <p>{question ?? "No question available."}</p>
                    <button
                      type="button"
                      className="inline-action"
                      onClick={() => void copy(question ?? "", "request")}
                    >
                      {copiedKey === "request" ? <Check size={13} /> : <Copy size={13} />}{" "}
                      {copiedKey === "request" ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="subtle-note">
                    The model also receives a limited recent conversation and retrieved evidence.
                    Internal instructions are not displayed.
                  </p>
                </>
              ) : (
                <>
                  <div className="section-label">AGENT RESPONSE</div>
                  <div className="paper-card">
                    <span className="paper-kicker">RESPONSE / ASSISTANT</span>
                    <p>{messages[activeIndex]?.content}</p>
                    <button
                      type="button"
                      className="inline-action"
                      onClick={() => void copy(messages[activeIndex]?.content ?? "", "response")}
                    >
                      {copiedKey === "response" ? <Check size={13} /> : <Copy size={13} />}{" "}
                      {copiedKey === "response" ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <p className="subtle-note">
                    Citations are checked against retrieved sources; they are not a guarantee that
                    every claim is correct.
                  </p>
                </>
              )}
            </div>
          </>
        )}
      </section>
      <section className="panel conversation" aria-label="Conversation">
        {chatOpen ? (
          <>
            <div className="conversation-heading">
              <div>
                <span className="brand-mark">
                  <Sparkles size={15} />
                </span>
                <span>
                  <strong>Ask anything about me</strong>
                </span>
              </div>
              <div className="conversation-actions">
                <details className="privacy-info">
                  <summary aria-label="Privacy and sources" title="Privacy and sources">
                    <Info size={16} />
                  </summary>
                  <div>
                    <strong>Privacy &amp; sources</strong>
                    <p>
                      Chat stays in this browser tab for this session. Answers that use Diary
                      sources disappear when you reload. Questions and relevant evidence may be sent
                      to Cloudflare Workers AI to write a reply.
                    </p>
                    <p>
                      Cloudflare Turnstile checks your browser for automated abuse, and your network
                      address is used briefly to limit how quickly questions can be sent.
                    </p>
                    <p>
                      Answers use the approved resume, repository documents, and Diary entries.
                      Check citations for supporting evidence.
                    </p>
                  </div>
                </details>
                <button
                  type="button"
                  className="new-chat"
                  onClick={reset}
                  disabled={busy}
                  title="New conversation"
                  aria-label="New chat"
                >
                  <Plus size={16} /> <span>New chat</span>
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setChatOpen(false)}
                  aria-label="Collapse conversation"
                  title="Collapse conversation"
                >
                  <ArrowDown size={16} />
                </button>
              </div>
            </div>
            <div className="conversation-scroll" ref={threadRef}>
              {messages.length === 0 ? (
                <div className="welcome">
                  <div className="welcome-copy">
                    <h1 className="hello-world">
                      <span>Hello</span> <span>World.</span>
                    </h1>
                    <div className="suggestions">
                      {prompts.map((prompt, i) => (
                        <button type="button" key={prompt} onClick={() => void send(prompt)}>
                          <span>0{i + 1}</span>
                          {prompt}
                          <ArrowUp size={14} />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="messages" aria-live="polite">
                  {messages.map((message, index) => (
                    <article className={`message ${message.role}`} key={`${index}-${message.role}`}>
                      <div className="message-meta">
                        <span
                          className={
                            message.role === "user" ? "avatar user-avatar" : "avatar agent-avatar"
                          }
                        >
                          {message.role === "user" ? "Y" : <Sparkles size={14} />}
                        </span>
                        <strong>{message.role === "user" ? "You" : "Ryan’s agent"}</strong>
                        {message.detail && (
                          <button
                            type="button"
                            onClick={() => void copy(message.content, `message-${index}`)}
                            title="Copy answer"
                          >
                            {copiedKey === `message-${index}` ? (
                              <Check size={13} />
                            ) : (
                              <Copy size={13} />
                            )}{" "}
                            {copiedKey === `message-${index}` ? "Copied" : "Copy"}
                          </button>
                        )}
                        {message.detail && (
                          <button type="button" onClick={() => inspect(index)}>
                            Inspect event <ExternalLink size={11} />
                          </button>
                        )}
                      </div>
                      {message.role === "assistant" && message.detail?.a2ui ? (
                        <SurfaceBoundary fallback={message.content}>
                          <Suspense
                            fallback={<div className="message-content">{message.content}</div>}
                          >
                            <A2uiAnswer
                              messages={message.detail.a2ui}
                              onQuestion={(action) =>
                                void send(action.action.context.question, false, action)
                              }
                            />
                          </Suspense>
                        </SurfaceBoundary>
                      ) : (
                        <div className="message-content">{message.content}</div>
                      )}
                      {message.detail && !message.detail.grounded && (
                        <p className="uncertainty">
                          Insufficient evidence in the approved sources.
                        </p>
                      )}
                      {message.detail && message.detail.citations.length > 0 && (
                        <div className="citations">
                          {message.detail.citations.map((c) => (
                            <CitationPreview
                              key={c.id}
                              citation={c}
                              evidence={message.detail?.evidence.find(
                                (source) => source.id === c.id,
                              )}
                            />
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                  {(busy || (error && progress.length > 0)) && (
                    <ol className="thinking" aria-label="Progress">
                      {progress.length ? (
                        progress.map((step) => (
                          <li className={`thinking-step ${step.status}`} key={step.id}>
                            {step.status === "started" && busy ? (
                              <LoaderCircle
                                className="spin step-icon"
                                size={14}
                                aria-hidden="true"
                              />
                            ) : step.status === "started" ? (
                              <CircleHelp className="step-icon" size={14} aria-hidden="true" />
                            ) : step.status === "failed" ? (
                              <X className="step-icon" size={14} aria-hidden="true" />
                            ) : (
                              <Check className="step-icon" size={14} aria-hidden="true" />
                            )}
                            <span>
                              {step.label}
                              {step.status === "started"
                                ? busy
                                  ? "…"
                                  : " · started; outcome unavailable"
                                : `${step.detail ? ` · ${step.detail}` : ""}${step.elapsedMs != null ? ` · ${step.elapsedMs} ms` : ""}${step.status === "failed" ? " · failed" : ""}`}
                            </span>
                          </li>
                        ))
                      ) : (
                        <li className="thinking-step started">
                          <LoaderCircle className="spin step-icon" size={14} aria-hidden="true" />
                          <span>{verifying ? "Verifying your browser…" : "Sending question…"}</span>
                        </li>
                      )}
                    </ol>
                  )}
                </div>
              )}
              {error && (
                <div className="error" role="alert">
                  <CircleHelp size={16} />
                  <span>{error}</span>
                  <button
                    type="button"
                    className="retry-button"
                    onClick={() => {
                      const last = [...messages]
                        .reverse()
                        .find((message) => message.role === "user");
                      if (last) void send(last.content, true);
                    }}
                  >
                    Retry
                  </button>
                  <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
                    <X size={15} />
                  </button>
                </div>
              )}
            </div>
            <div className="composer-area">
              <form onSubmit={submit} className="composer">
                <label htmlFor="question">Your question</label>
                <textarea
                  ref={inputRef}
                  id="question"
                  name="question"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Ask something about Ryan…"
                  maxLength={2000}
                  rows={2}
                  required
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <div className="composer-bottom">
                  {busy ? (
                    <button
                      type="button"
                      onClick={() => requestRef.current?.abort()}
                      aria-label="Stop response"
                      title="Stop response"
                    >
                      <Square size={15} />
                    </button>
                  ) : (
                    <button type="submit" aria-label="Send question">
                      <ArrowUp size={18} />
                    </button>
                  )}
                </div>
              </form>
            </div>
          </>
        ) : (
          <button type="button" className="collapsed-chat" onClick={() => setChatOpen(true)}>
            <MessageCircle size={18} /> <span>Expand conversation</span> <ArrowUp size={16} />
          </button>
        )}
      </section>
      <section className="panel observatory" aria-label="Agent diagnostics">
        <div className="panel-heading">
          <div className="panel-title">
            <span className="heading-icon purple">
              <Activity size={16} />
            </span>
            <div>
              <strong>Agent Details</strong>
            </div>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={() => setRightOpen(!rightOpen)}
            aria-label={rightOpen ? "Collapse agent details" : "Expand agent details"}
            title={rightOpen ? "Collapse agent details" : "Expand agent details"}
          >
            {rightOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
          </button>
        </div>
        {!rightOpen && (
          <nav className="collapsed-tabs" aria-label="Agent details">
            {rightTabs.map(({ name, icon: Icon }) => (
              <button
                type="button"
                key={name}
                title={name}
                aria-label={name}
                onClick={() => {
                  setRightTab(name);
                  setRightOpen(true);
                }}
              >
                <Icon size={18} aria-hidden="true" />
              </button>
            ))}
          </nav>
        )}
        {rightOpen && (
          <>
            <div className="tabs right-tabs" role="tablist" aria-label="Agent details">
              {rightTabs.map(({ name: tab, icon: Icon }) => (
                <button
                  type="button"
                  role="tab"
                  id={`agent-tab-${tab.toLowerCase()}`}
                  aria-controls="agent-tabpanel"
                  aria-selected={rightTab === tab}
                  tabIndex={rightTab === tab ? 0 : -1}
                  aria-label={tab}
                  title={tab}
                  className={rightTab === tab ? "selected" : ""}
                  onClick={() => setRightTab(tab)}
                  onKeyDown={navigateTabs}
                  key={tab}
                >
                  <Icon size={15} aria-hidden="true" />
                  {rightTab === tab && <span>{tab}</span>}
                </button>
              ))}
            </div>
            <div
              className="panel-body"
              role="tabpanel"
              id="agent-tabpanel"
              aria-labelledby={`agent-tab-${rightTab.toLowerCase()}`}
            >
              {rightTab === "Trace" &&
                (selected ? (
                  <>
                    <div className="section-label">
                      {activeIndex === lastAnswerIndex ? "LATEST RUN" : "SELECTED RUN"}{" "}
                      <span>{selected.elapsedMs} MS</span>
                    </div>
                    <div className="trace-card">
                      <div className="trace-card-heading">
                        <span className="trace-badge">
                          <Activity size={15} />
                        </span>
                        <div>
                          <strong>Agent run</strong>
                          <small>{question}</small>
                        </div>
                        <Check size={14} />
                      </div>
                      <div className="trace-steps">
                        {traceEvents.length ? (
                          traceEvents.map((event) => (
                            <button
                              type="button"
                              key={event.id}
                              onClick={() => {
                                setSelectedEventId(event.id);
                                setLeftTab("Event");
                                setLeftOpen(true);
                                if (window.innerWidth <= 760) setRightOpen(false);
                              }}
                            >
                              <span className="step-dot" />
                              <strong>{event.label}</strong>
                              <small>
                                {event.detail ?? event.status}
                                {event.elapsedMs != null ? ` · ${event.elapsedMs} ms` : ""}
                              </small>
                            </button>
                          ))
                        ) : (
                          <p className="subtle-note">No recorded steps for this response.</p>
                        )}
                      </div>
                    </div>
                    <div className="section-label spaced">MODEL</div>
                    <div className="detail-row">
                      <span>Provider</span>
                      <strong>
                        {selected.model === "none" ? "No model call" : "Cloudflare Workers AI"}
                      </strong>
                    </div>
                    <div className="detail-row">
                      <span>Model</span>
                      <code>{selected.model.split("/").pop()}</code>
                    </div>
                  </>
                ) : (
                  <div className="empty-inspector compact">
                    <Activity size={22} />
                    <h3>No trace yet</h3>
                    <p>Ask a question to see its trace.</p>
                  </div>
                ))}
              {rightTab === "State" && (
                <>
                  <div className="section-label">
                    CURRENT STATE <span>SESSION ONLY</span>
                  </div>
                  <div className="detail-row">
                    <span>Messages</span>
                    <strong>{messages.length}</strong>
                  </div>
                  <div className="detail-row">
                    <span>Storage</span>
                    <strong>Browser session</strong>
                  </div>
                  {selected?.a2ui && (
                    <>
                      <div className="section-label spaced">
                        INTERFACE <span>A2UI 1.0</span>
                      </div>
                      <div className="detail-row">
                        <span>Surface</span>
                        <code>answer</code>
                      </div>
                      <div className="detail-row">
                        <span>Messages</span>
                        <strong>{selected.a2ui.length}</strong>
                      </div>
                      <details className="a2ui-inspect">
                        <summary>Inspect interface messages</summary>
                        <pre>{JSON.stringify(selected.a2ui, null, 2)}</pre>
                        <button
                          type="button"
                          className="inline-action"
                          onClick={() => void copy(JSON.stringify(selected.a2ui, null, 2), "a2ui")}
                        >
                          {copiedKey === "a2ui" ? <Check size={13} /> : <Copy size={13} />}{" "}
                          {copiedKey === "a2ui" ? "Copied" : "Copy"}
                        </button>
                      </details>
                    </>
                  )}
                  <p className="subtle-note">
                    Only this tab’s conversation is shown. It is not shared with other visitors.
                  </p>
                </>
              )}
              {rightTab === "Artifacts" && (
                <>
                  <div className="section-label">SOURCE MATERIAL</div>
                  {selected?.evidence.length ? (
                    selected.evidence.map((source) => (
                      <a
                        className="artifact"
                        href={sourceHref(source.url)}
                        target="_blank"
                        rel="noreferrer"
                        key={source.id}
                      >
                        <FileText size={16} />
                        <span>
                          <strong>{source.title}</strong>
                          <small>
                            {source.section} ·{" "}
                            {selected.citations.some((citation) => citation.id === source.id)
                              ? "Retrieved & cited"
                              : "Retrieved"}
                          </small>
                        </span>
                        <ExternalLink size={14} />
                      </a>
                    ))
                  ) : (
                    <div className="empty-inspector compact">
                      <BookOpen size={23} />
                      <h3>No sources yet</h3>
                      <p>Sources retrieved for an answer will appear here.</p>
                    </div>
                  )}
                </>
              )}
              {rightTab === "Sessions" && (
                <>
                  <div className="section-label">THIS SESSION</div>
                  <div className="session-card">
                    <span className="session-icon">
                      <MessageCircle size={16} />
                    </span>
                    <div>
                      <strong>Current conversation</strong>
                      <small>{messages.length} messages · in this browser tab</small>
                    </div>
                    <span className="session-pill">ACTIVE</span>
                  </div>
                  <button type="button" className="text-action" onClick={reset} disabled={busy}>
                    <RotateCcw size={14} /> Start a new conversation
                  </button>
                  <p className="subtle-note">
                    This browser tab keeps the current conversation for the session. Requests are
                    sent to the agent service.
                  </p>
                </>
              )}
              {rightTab === "Eval" && (
                <>
                  <div className="eval-heading">
                    <div className="section-label">EVALUATION</div>
                    <button type="button" disabled title="Evaluation is not implemented yet">
                      Run evaluation
                    </button>
                  </div>
                  <div className="empty-inspector compact">
                    <Layers2 size={23} />
                    <h3>No evaluation run</h3>
                    <p>Evaluation is not available yet.</p>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </section>
      {/* Outside the panels so collapsing them never removes the widget. */}
      <div className="turnstile" ref={turnstileRef} />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
