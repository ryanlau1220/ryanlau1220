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
  CircleHelp,
  Clipboard,
  ExternalLink,
  FileText,
  FlaskConical,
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
  X,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

type Citation = { id: string; title: string; section: string; url: string };
type Evidence = Citation & { content: string; hash: string };
type Answer = {
  answer: string;
  citations: Citation[];
  evidence: Evidence[];
  model: string;
  elapsedMs: number;
  grounded: boolean;
};
type Message = { role: "user" | "assistant"; content: string; detail?: Answer };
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
  "How are the portfolio and diary deployed?",
];
const storageKey = "ryan-agent-session-v1";
function readMessages(): Message[] {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
function App() {
  const [messages, setMessages] = useState<Message[]>(readMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>("Event");
  const [rightTab, setRightTab] = useState<RightTab>("Trace");
  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 760);
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth > 760);
  const [chatOpen, setChatOpen] = useState(true);
  const [expandedSource, setExpandedSource] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const reverseAnswerIndex = [...messages].reverse().findIndex((m) => m.role === "assistant");
  const lastAnswerIndex = reverseAnswerIndex < 0 ? -1 : messages.length - reverseAnswerIndex - 1;
  const activeIndex = selectedIndex ?? lastAnswerIndex;
  const selected = messages[activeIndex]?.detail;
  const question =
    activeIndex >= 0
      ? [...messages.slice(0, activeIndex)].reverse().find((m) => m.role === "user")?.content
      : undefined;
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {
      /* Browser storage is optional. */
    }
  }, [messages]);
  useEffect(() => {
    if (messages.length || busy)
      threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, busy]);
  async function send(value: string) {
    const text = value.trim();
    if (!text || busy) return;
    const next: Message[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setError("");
    setBusy(true);
    setSelectedIndex(null);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.slice(-10).map(({ role, content }) => ({ role, content })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Something went wrong.");
      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: data.answer, detail: data },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach the agent.");
    } finally {
      setBusy(false);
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
    setExpandedSource(null);
    inputRef.current?.focus();
  }
  function inspect(index: number) {
    setSelectedIndex(index);
    setLeftOpen(true);
    setRightOpen(true);
    setLeftTab("Event");
  }
  return (
    <main
      className={`workspace ${!leftOpen ? "left-closed" : ""} ${!rightOpen ? "right-closed" : ""} ${!chatOpen ? "chat-closed" : ""}`}
    >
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
                  aria-selected={leftTab === tab}
                  aria-label={tab}
                  title={tab}
                  className={leftTab === tab ? "selected" : ""}
                  onClick={() => setLeftTab(tab)}
                  key={tab}
                >
                  <Icon size={15} aria-hidden="true" />
                  {leftTab === tab && <span>{tab}</span>}
                </button>
              ))}
            </div>
            <div className="panel-body">
              {activeIndex < 0 ? null : leftTab === "Event" ? (
                <>
                  <div className="section-label">
                    SELECTED EVENT <span>#{Math.floor(activeIndex / 2) + 1}</span>
                  </div>
                  <div className="event-card">
                    <div className="event-card-top">
                      <span className="event-symbol">
                        <Sparkles size={16} />
                      </span>
                      <div>
                        <strong>Agent response</strong>
                        <small>
                          {selected?.grounded
                            ? "Evidence retrieved"
                            : "No supporting evidence found"}
                        </small>
                      </div>
                      <Check size={15} />
                    </div>
                    <div className="event-meta">
                      <span>TYPE</span>
                      <code>answer</code>
                      <span>MODEL</span>
                      <code>{selected?.model ?? "—"}</code>
                      <span>DURATION</span>
                      <code>{selected?.elapsedMs ?? 0} ms</code>
                    </div>
                  </div>
                  <div className="section-label spaced">
                    EVIDENCE <span>{selected?.evidence.length ?? 0} SOURCES</span>
                  </div>
                  {selected?.evidence.map((source) => (
                    <div className="evidence-card" key={source.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSource(expandedSource === source.id ? null : source.id)
                        }
                        aria-expanded={expandedSource === source.id}
                      >
                        <FileText size={15} />
                        <span>
                          <strong>{source.title}</strong>
                          <small>{source.section}</small>
                        </span>
                        <ChevronDown size={15} />
                      </button>
                      {expandedSource === source.id && (
                        <div className="evidence-detail">
                          <p>{source.content}</p>
                          <a href={source.url} target="_blank" rel="noreferrer">
                            Open source <ExternalLink size={12} />
                          </a>
                          <small>HASH {source.hash}</small>
                        </div>
                      )}
                    </div>
                  ))}
                </>
              ) : leftTab === "Request" ? (
                <>
                  <div className="section-label">YOUR QUESTION</div>
                  <div className="paper-card">
                    <span className="paper-kicker">REQUEST / USER</span>
                    <p>{question ?? "No question available."}</p>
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
                  <strong>Ask about my work</strong>
                </span>
              </div>
              <div className="conversation-actions">
                <button type="button" onClick={reset} disabled={busy} title="New conversation">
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
                          <button type="button" onClick={() => inspect(index)}>
                            Inspect event <ExternalLink size={11} />
                          </button>
                        )}
                      </div>
                      <div className="message-content">{message.content}</div>
                      {message.detail && message.detail.citations.length > 0 && (
                        <div className="citations">
                          {message.detail.citations.map((c) => (
                            <a key={c.id} href={c.url} target="_blank" rel="noreferrer">
                              <FileText size={12} />
                              {c.title} · {c.section}
                              <ExternalLink size={11} />
                            </a>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                  {busy && (
                    <div className="thinking">
                      <LoaderCircle className="spin" size={16} /> Looking through the sources…
                    </div>
                  )}
                </div>
              )}
              {error && (
                <div className="error" role="alert">
                  <CircleHelp size={16} />
                  <span>{error}</span>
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
                  <button type="submit" disabled={busy} aria-label="Send question">
                    <ArrowUp size={18} />
                  </button>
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
                  aria-selected={rightTab === tab}
                  aria-label={tab}
                  title={tab}
                  className={rightTab === tab ? "selected" : ""}
                  onClick={() => setRightTab(tab)}
                  key={tab}
                >
                  <Icon size={15} aria-hidden="true" />
                  {rightTab === tab && <span>{tab}</span>}
                </button>
              ))}
            </div>
            <div className="panel-body">
              {rightTab === "Trace" &&
                (selected ? (
                  <>
                    <div className="section-label">
                      LATEST RUN <span>{selected.elapsedMs} MS</span>
                    </div>
                    <div className="trace-card">
                      <div className="trace-card-heading">
                        <span className="trace-badge">
                          <Activity size={15} />
                        </span>
                        <div>
                          <strong>Answer generation</strong>
                          <small>{question}</small>
                        </div>
                        <Check size={14} />
                      </div>
                      <div className="trace-steps">
                        <div>
                          <span className="step-dot" />
                          <strong>Retrieve evidence</strong>
                          <small>{selected.evidence.length} sections found</small>
                        </div>
                        <div>
                          <span className="step-dot" />
                          <strong>
                            {selected.grounded ? "Generate answer" : "Evidence unavailable"}
                          </strong>
                          <small>
                            {selected.grounded ? "Cloudflare Workers AI" : "No model call made"}
                          </small>
                        </div>
                        <div>
                          <span className="step-dot" />
                          <strong>Return citations</strong>
                          <small>{selected.citations.length} sources cited</small>
                        </div>
                      </div>
                    </div>
                    <div className="section-label spaced">MODEL</div>
                    <div className="detail-row">
                      <span>Provider</span>
                      <strong>Cloudflare Workers AI</strong>
                    </div>
                    <div className="detail-row">
                      <span>Model</span>
                      <code>{selected.model.split("/").pop()}</code>
                    </div>
                  </>
                ) : null)}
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
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        key={source.id}
                      >
                        <FileText size={16} />
                        <span>
                          <strong>{source.title}</strong>
                          <small>{source.section}</small>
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
                      <small>{messages.length} messages · private to this tab</small>
                    </div>
                    <span className="session-pill">ACTIVE</span>
                  </div>
                  <button type="button" className="text-action" onClick={reset} disabled={busy}>
                    <RotateCcw size={14} /> Start a new conversation
                  </button>
                  <p className="subtle-note">
                    Previous conversations are not stored on the server or shared across devices.
                  </p>
                </>
              )}
              {rightTab === "Eval" && (
                <>
                  <div className="section-label">EVALUATION</div>
                  <div className="empty-inspector compact">
                    <Layers2 size={23} />
                    <h3>No evaluation run</h3>
                    <p>
                      Evaluation results are not available in this interface yet. A citation alone
                      does not verify an answer.
                    </p>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
