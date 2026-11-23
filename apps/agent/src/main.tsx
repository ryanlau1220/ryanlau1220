import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  CircleHelp,
  CirclePlus,
  Clock3,
  Database,
  ExternalLink,
  FileText,
  Github,
  Layers3,
  LoaderCircle,
  LockKeyhole,
  MessageSquareText,
  Send,
  ShieldCheck,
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
const examples = [
  { label: "Background", question: "Who is Ryan and what does he focus on?", icon: Sparkles },
  { label: "Experience", question: "What did Ryan do at First Pavilion?", icon: Activity },
  { label: "This project", question: "How are the portfolio and diary deployed?", icon: Layers3 },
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
  const [selected, setSelected] = useState<Answer | null>(null);
  const [view, setView] = useState<"studio" | "sources" | "examples">("studio");
  const [sourceOpen, setSourceOpen] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {
      /* Storage is optional. */
    }
  }, [messages]);
  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, []);
  const send = async (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    const next: Message[] = [...messages, { role: "user", content: text }];
    setMessages(next);
    setInput("");
    setError("");
    setBusy(true);
    setView("studio");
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
      setSelected(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach the agent.");
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void send(input);
  };
  const clear = () => {
    setMessages([]);
    setSelected(null);
    setError("");
    setView("studio");
    inputRef.current?.focus();
  };
  return (
    <div className="app-shell">
      <aside className="rail" aria-label="Main navigation">
        <a className="mark" href="#studio" aria-label="Agent Studio home">
          <span>r</span>
          <i>.</i>
        </a>
        <div className="rail-divider" />
        <button
          type="button"
          className={view === "studio" ? "rail-button active" : "rail-button"}
          title="Studio"
          aria-label="Studio"
          onClick={() => setView("studio")}
        >
          <Layers3 size={19} />
        </button>
        <button
          type="button"
          className={view === "sources" ? "rail-button active" : "rail-button"}
          title="Sources"
          aria-label="Sources"
          onClick={() => setView("sources")}
        >
          <Database size={19} />
        </button>
        <button
          type="button"
          className={view === "examples" ? "rail-button active" : "rail-button"}
          title="Example questions"
          aria-label="Example questions"
          onClick={() => setView("examples")}
        >
          <BookOpen size={19} />
        </button>
        <div className="rail-bottom">
          <a
            className="rail-button"
            href="https://github.com/ryanlau1220/ryanlau1220"
            target="_blank"
            rel="noreferrer"
            aria-label="Open GitHub repository"
          >
            <Github size={19} />
          </a>
          <span className="avatar">RL</span>
        </div>
      </aside>
      <main className="main" id="studio">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>WORKSPACE</span>
            <span className="slash">/</span>
            <strong>Agent studio</strong>
            <ChevronDown size={14} />
          </div>
          <div className="top-actions">
            <span className="environment">
              <i /> LOCAL ENVIRONMENT
            </span>
            <button
              type="button"
              className="icon-button"
              onClick={clear}
              title="New conversation"
              aria-label="New conversation"
              disabled={busy}
            >
              <CirclePlus size={17} />
            </button>
          </div>
        </header>
        <div className="workspace">
          <section className="canvas">
            <div className="canvas-heading">
              <div>
                <div className="eyebrow">
                  <span className="tiny-square" /> PERSONAL AGENT <span className="muted">/</span>{" "}
                  WORKSPACE
                </div>
                <h1>
                  {view === "studio"
                    ? "Meet your agent."
                    : view === "sources"
                      ? "The knowledge base."
                      : "Start with a question."}
                </h1>
                <p>
                  {view === "studio"
                    ? "A closer look at the work, behind the answers."
                    : view === "sources"
                      ? "A small, intentional collection of public evidence."
                      : "Explore Ryan’s experience with a few good starting points."}
                </p>
              </div>
              <span className="version">
                v0.1 <span>PROTOTYPE</span>
              </span>
            </div>
            {view === "studio" ? (
              <>
                <div className="canvas-grid">
                  <div className="diagram-label">
                    AGENT FLOW <span>READ ONLY</span>
                  </div>
                  <div className="flow">
                    <div className="flow-node source-node">
                      <div className="node-icon">
                        <Database size={18} />
                      </div>
                      <div>
                        <small>KNOWLEDGE</small>
                        <strong>Approved sources</strong>
                        <span>Resume + repository</span>
                      </div>
                      <span className="node-status">
                        <i /> READY
                      </span>
                    </div>
                    <div className="connector">
                      <span />
                      <b>retrieve evidence</b>
                      <span />
                    </div>
                    <div className="flow-node agent-node">
                      <div className="node-icon agent-icon">
                        <Bot size={20} />
                      </div>
                      <div>
                        <small>ROOT AGENT</small>
                        <strong>Ryan’s personal agent</strong>
                        <span>Cloudflare Workers AI · read-only</span>
                      </div>
                      <span className="node-status">
                        <i /> READY
                      </span>
                    </div>
                    <div className="connector">
                      <span />
                      <b>generate with citations</b>
                      <span />
                    </div>
                    <div className="flow-node answer-node">
                      <div className="node-icon">
                        <MessageSquareText size={18} />
                      </div>
                      <div>
                        <small>OUTPUT</small>
                        <strong>Grounded response</strong>
                        <span>Answer + source references</span>
                      </div>
                      <ArrowUpRight size={15} />
                    </div>
                  </div>
                  <div className="grid-footer">
                    <span>
                      <span className="live-dot" /> Pipeline overview
                    </span>
                    <button type="button" onClick={() => setView("sources")}>
                      View sources <ArrowUpRight size={13} />
                    </button>
                  </div>
                </div>
                <div className="lower-grid">
                  <div className="info-card">
                    <div className="card-top">
                      <span className="card-icon">
                        <ShieldCheck size={16} />
                      </span>
                      <ArrowUpRight size={14} />
                    </div>
                    <h3>Built on evidence</h3>
                    <p>
                      Answers are grounded in a curated set of public materials, with sources you
                      can inspect.
                    </p>
                    <span className="card-tag">SOURCE-LED</span>
                  </div>
                  <div className="info-card">
                    <div className="card-top">
                      <span className="card-icon">
                        <LockKeyhole size={16} />
                      </span>
                      <ArrowUpRight size={14} />
                    </div>
                    <h3>Your chat stays yours</h3>
                    <p>
                      Conversations stay in this browser session. Questions are sent to the model to
                      generate answers.
                    </p>
                    <span className="card-tag">SESSION ONLY</span>
                  </div>
                </div>
              </>
            ) : view === "sources" ? (
              <div className="content-panel">
                <div className="panel-title">
                  <div>
                    <h2>Approved sources</h2>
                    <p>Only these materials are used for answers about Ryan.</p>
                  </div>
                  <span className="pill">2 COLLECTIONS</span>
                </div>
                <a
                  className="source-list-item"
                  href="https://ryanlau1220.dev/resume"
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="source-icon">
                    <FileText size={18} />
                  </span>
                  <span>
                    <strong>Ryan’s resume</strong>
                    <small>Experience, education, skills and projects</small>
                  </span>
                  <ExternalLink size={15} />
                </a>
                <a
                  className="source-list-item"
                  href="https://github.com/ryanlau1220/ryanlau1220"
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="source-icon">
                    <Github size={18} />
                  </span>
                  <span>
                    <strong>ryanlau1220 / ryanlau1220</strong>
                    <small>Selected workspace and application documentation</small>
                  </span>
                  <ExternalLink size={15} />
                </a>
                <div className="notice">
                  <ShieldCheck size={17} />
                  <span>
                    Sources are prepared locally. Contact details are excluded from the indexed
                    resume.
                  </span>
                </div>
              </div>
            ) : (
              <div className="content-panel">
                <div className="panel-title">
                  <div>
                    <h2>Example questions</h2>
                    <p>Choose a prompt to start a private conversation.</p>
                  </div>
                </div>
                {examples.map(({ label, question, icon: Icon }) => (
                  <button
                    type="button"
                    className="example-row"
                    key={question}
                    onClick={() => void send(question)}
                  >
                    <span className="source-icon">
                      <Icon size={18} />
                    </span>
                    <span>
                      <small>{label}</small>
                      <strong>{question}</strong>
                    </span>
                    <ArrowUpRight size={16} />
                  </button>
                ))}
                <div className="notice">
                  <BookOpen size={17} />
                  <span>
                    <strong>Example answer · First Pavilion</strong>
                    <br />
                    Ryan’s resume says he developed Go wallet services, implemented Redis Pub/Sub
                    and SSE, and automated CI/CD during his internship.{" "}
                    <a href="https://ryanlau1220.dev/resume" target="_blank" rel="noreferrer">
                      Read the resume ↗
                    </a>
                  </span>
                </div>
                <p className="gallery-note">
                  These prompts are provided for exploration. Use one to generate a fresh answer.
                </p>
              </div>
            )}
            <footer className="canvas-footer">
              <span>
                DESIGNED TO BE EXPLORED <span>✳</span> BUILT TO BE TRUSTED
              </span>
              <span>RYAN LAU © {new Date().getFullYear()}</span>
            </footer>
          </section>
          <aside className="chat" aria-label="Agent conversation">
            <div className="chat-header">
              <div className="chat-title">
                <span className="chat-icon">
                  <Sparkles size={17} />
                </span>
                <div>
                  <strong>Ask about my work</strong>
                  <small>
                    <span className="live-dot" /> PERSONAL AGENT
                  </small>
                </div>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={clear}
                aria-label="Clear conversation"
                title="Clear conversation"
                disabled={busy}
              >
                <CirclePlus size={18} />
              </button>
            </div>
            <div className="chat-content" ref={threadRef}>
              {!messages.length ? (
                <div className="welcome">
                  <div className="welcome-icon">
                    <Sparkles size={23} />
                  </div>
                  <div className="welcome-label">A LITTLE INTRODUCTION</div>
                  <h2>
                    Curious about
                    <br />
                    Ryan’s work<span>?</span>
                  </h2>
                  <p>
                    Ask me about his experience, projects, or the technologies he’s worked with.
                  </p>
                  <div className="prompt-heading">
                    TRY ASKING <span>↗</span>
                  </div>
                  {examples.map(({ question }) => (
                    <button
                      type="button"
                      className="prompt"
                      key={question}
                      onClick={() => void send(question)}
                    >
                      {question}
                      <ArrowUpRight size={14} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="messages" aria-live="polite">
                  {messages.map((message, index) => (
                    <div className={`message ${message.role}`} key={`${index}-${message.role}`}>
                      <div className="message-label">
                        {message.role === "user" ? (
                          <>
                            <span className="mini-avatar">YOU</span> YOU
                          </>
                        ) : (
                          <>
                            <span className="mini-bot">
                              <Sparkles size={12} />
                            </span>{" "}
                            PERSONAL AGENT
                          </>
                        )}
                      </div>
                      <div className="message-text">{message.content}</div>
                      {message.detail && (
                        <div className="message-sources">
                          {message.detail.citations.map((c) => (
                            <a href={c.url} target="_blank" rel="noreferrer" key={c.id}>
                              <FileText size={12} />
                              {c.title}: {c.section}
                              <ArrowUpRight size={12} />
                            </a>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(message.detail ?? null);
                              setSourceOpen(null);
                            }}
                          >
                            Inspect evidence <ArrowDownLeft size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                  {busy && (
                    <div className="thinking">
                      <LoaderCircle size={15} className="spin" /> Finding evidence and preparing an
                      answer…
                    </div>
                  )}
                </div>
              )}
              {error && (
                <div className="error" role="alert">
                  <CircleHelp size={16} />
                  <span>{error}</span>
                  <button type="button" onClick={() => setError("")} aria-label="Dismiss error">
                    <X size={14} />
                  </button>
                </div>
              )}
              {selected && (
                <div className="trace">
                  <div className="trace-head">
                    <div>
                      <span className="live-dot" /> LAST RUN{" "}
                      <span className="trace-sub">/ EXECUTION DETAILS</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelected(null)}
                      aria-label="Close execution details"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="trace-meta">
                    <span>
                      <Check size={12} />{" "}
                      {selected.grounded ? "Citations returned" : "No matching evidence"}
                    </span>
                    <span>
                      <Clock3 size={12} /> {selected.elapsedMs}ms
                    </span>
                  </div>
                  <div className="trace-model">
                    MODEL <span>{selected.model}</span>
                  </div>
                  <div className="trace-label">
                    RETRIEVED EVIDENCE <span>{selected.evidence.length}</span>
                  </div>
                  {selected.evidence.map((item) => (
                    <div className="evidence" key={item.id}>
                      <button
                        type="button"
                        onClick={() => setSourceOpen(sourceOpen === item.id ? null : item.id)}
                        aria-expanded={sourceOpen === item.id}
                      >
                        <FileText size={14} />
                        <span>
                          {item.title}
                          <small>{item.section}</small>
                        </span>
                        <ChevronDown size={14} />
                      </button>
                      {sourceOpen === item.id && (
                        <div className="excerpt">
                          <p>{item.content}</p>
                          <a href={item.url} target="_blank" rel="noreferrer">
                            Open source <ExternalLink size={12} />
                          </a>
                          <small>CONTENT HASH {item.hash}</small>
                        </div>
                      )}
                    </div>
                  ))}
                  <p className="trace-note">
                    A citation identifies retrieved material; it is not a guarantee that every claim
                    is supported.
                  </p>
                </div>
              )}
            </div>
            <div className="composer-wrap">
              <form onSubmit={submit} className="composer">
                <label htmlFor="question">YOUR QUESTION</label>
                <textarea
                  ref={inputRef}
                  id="question"
                  name="question"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask anything about Ryan’s work..."
                  maxLength={2000}
                  rows={2}
                  required
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <div className="composer-bottom">
                  <span>ENTER TO SEND · SHIFT + ENTER FOR NEW LINE</span>
                  <button type="submit" disabled={busy} aria-label="Send question">
                    <Send size={16} />
                  </button>
                </div>
              </form>
              <p className="privacy">
                <LockKeyhole size={11} /> Private to this browser session <span>·</span>{" "}
                <button type="button" onClick={() => setView("sources")}>
                  View sources
                </button>
              </p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
