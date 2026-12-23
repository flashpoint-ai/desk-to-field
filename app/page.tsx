"use client";

import { useEffect, useRef, useState } from "react";
import { SAMPLE, type ResearchInput } from "@/data/sample";
import type { StepResult, Step } from "@/lib/study";
import type { DeskFindings, ResearchBrief } from "@/lib/research";
import type { FieldVerdict } from "@/lib/verdict";
import { DeskBoard, FourQuestions, HypothesisCard, Scoreboard, type Guess } from "./board";
import { Handoff } from "./handoff";
import { Credits, FlashpointMark, StarLink } from "./credits";

type RunState = { desk?: DeskFindings; brief?: ResearchBrief; conversationId?: string; surveyId?: string };
type Config = { mode: "mock" | "live"; researchMode: "mock" | "live"; model: string; maxPerSession: number };

const DESK_STATUS = [
  "Picking competitors by keyword overlap",
  "Pulling Reddit, TikTok and YouTube posts",
  "Finding the top players",
  "Reading competitor sites and docs",
  "Checking pricing pages",
  "Reading earnings call coverage",
  "Reading customer reviews",
  "Reading Reddit and forum threads",
  "Writing up cited findings",
];
const FIELD_STEPS: { id: Step; label: string; tool: string }[] = [
  { id: "design", label: "Drafting the survey", tool: "tool_survey" },
  { id: "synthetic", label: "People who match your audience answer", tool: "panel" },
  { id: "results", label: "Scoring each one", tool: "tool_survey" },
];
const EXAMPLES = ["Home coffee subscriptions", "Meal kit delivery", "Budgeting apps"];

export default function Home() {
  const [config, setConfig] = useState<Config | null>(null);
  const [target, setTarget] = useState(SAMPLE.target);
  const [kind, setKind] = useState<ResearchInput["kind"]>(SAMPLE.kind);
  const [market, setMarket] = useState(SAMPLE.market);
  const [audience, setAudience] = useState(SAMPLE.audience);
  const [focus, setFocus] = useState(SAMPLE.focus ?? "");
  const [syntheticSize, setSyntheticSize] = useState(150);
  const [showSettings, setShowSettings] = useState(false);

  const [state, setState] = useState<RunState>({});
  const [results, setResults] = useState<Partial<Record<Step, StepResult>>>({});
  const [verdict, setVerdict] = useState<FieldVerdict>();
  const [guesses, setGuesses] = useState<Record<string, Guess>>({});
  const [busy, setBusy] = useState<Step | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const deskRef = useRef<HTMLElement>(null);
  const hypRef = useRef<HTMLElement>(null);
  const fieldRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch("/api/config").then((r) => r.json()).then(setConfig).catch(() => {});
  }, []);

  // Rotating status line while the desk research runs.
  useEffect(() => {
    if (busy !== "desk" && busy !== "hypotheses") return;
    const t = setInterval(() => setTick((n) => n + 1), 700);
    return () => clearInterval(t);
  }, [busy]);

  const reset = () => {
    setResults({});
    setState({});
    setVerdict(undefined);
    setGuesses({});
    setError(null);
  };

  async function run(step: Step, current: RunState): Promise<RunState | null> {
    setBusy(step);
    setError(null);
    try {
      const res = await fetch(`/api/study/${step}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target, kind, market, audience, focus, syntheticSize, ...current }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const r = body as StepResult;
      setResults((prev) => ({ ...prev, [step]: r }));
      if (r.verdict) setVerdict(r.verdict);
      const next: RunState = {
        desk: r.desk ?? current.desk,
        brief: r.research ?? current.brief,
        conversationId: r.conversationId ?? current.conversationId,
        surveyId: r.surveyId ?? current.surveyId,
      };
      setState(next);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setBusy(null);
    }
  }

  const jump = (ref: React.RefObject<HTMLElement | null>) => {
    const el = ref.current;
    if (!el) return;
    const offset = (barRef.current?.offsetHeight ?? 0) + 16;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: "auto" });
  };
  const scrollTo = (ref: React.RefObject<HTMLElement | null>) => setTimeout(() => jump(ref), 80);

  async function research() {
    reset();
    scrollTo(deskRef);
    const a = await run("desk", {});
    if (!a) return;
    const b = await run("hypotheses", a);
    if (b) scrollTo(hypRef);
  }

  async function fieldTest() {
    let cur: RunState = state;
    setVerdict(undefined);
    scrollTo(fieldRef);
    for (const s of FIELD_STEPS) {
      const next = await run(s.id, cur);
      // No conversation means the app handed over the survey prompt instead of running it.
      if (!next?.conversationId) return;
      cur = next;
    }
    scrollTo(fieldRef);
  }

  const fpLive = config?.mode === "live";
  const researchLive = config?.researchMode === "live";
  const working = !!busy;
  const brief = state.brief;
  const guessed = brief ? brief.hypotheses.filter((h) => guesses[h.id]).length : 0;
  const fieldIdx = FIELD_STEPS.findIndex((s) => s.id === busy);

  return (
    <main className="board">
      <nav className="topbar" ref={barRef}>
        <div className="brand">
          <FlashpointMark />
          Desk to Field
        </div>
        <ol className="progress-nav" aria-label="Jump to a section">
          <li>
            <button onClick={() => jump(heroRef)}>Search</button>
          </li>
          <li className={state.desk ? "done" : busy === "desk" ? "now" : ""}>
            <button onClick={() => jump(deskRef)} disabled={!state.desk && busy !== "desk"}>Found</button>
          </li>
          <li className={brief ? "done" : busy === "hypotheses" ? "now" : ""}>
            <button onClick={() => jump(hypRef)} disabled={!brief && busy !== "hypotheses"}>Means</button>
          </li>
          <li className={verdict ? "done" : fieldIdx >= 0 ? "now" : ""}>
            <button onClick={() => jump(fieldRef)} disabled={!brief}>People</button>
          </li>
        </ol>
        <span className={`mode${fpLive || researchLive ? " live" : ""}`}>
          {fpLive || researchLive ? `Live${researchLive ? `: ${config?.model}` : ""}` : (
            <>
              Demo<span className="mode-long">: made-up market</span>, no spend
            </>
          )}
        </span>
      </nav>

      <section className="hero panel" ref={heroRef}>
        <p className="kicker">Desk research says what might be true. People say what is.</p>
        <h1>What do you want to understand?</h1>
        <form
          className="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (!working) research();
          }}
        >
          <div className="seg" role="radiogroup" aria-label="Research an industry or a company">
            {(["industry", "company"] as const).map((k) => (
              <button type="button" key={k} role="radio" aria-checked={kind === k} className={kind === k ? "on" : ""} onClick={() => (setKind(k), reset())}>
                {k === "industry" ? "Industry" : "Company"}
              </button>
            ))}
          </div>
          <input
            aria-label={kind === "industry" ? "Industry" : "Company"}
            value={target}
            placeholder={kind === "industry" ? "An industry, like meal kit delivery" : "A company name"}
            onChange={(e) => (setTarget(e.target.value), reset())}
          />
          <button type="submit" className="go" disabled={working || !target.trim()}>
            {busy === "desk" || busy === "hypotheses" ? "Researching..." : state.desk ? "Research again" : "Research"}
          </button>
        </form>
        <div className="hero-row">
          <div className="examples">
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" className={target === ex ? "on" : ""} onClick={() => (setTarget(ex), setKind("industry"), reset())}>
                {ex}
              </button>
            ))}
          </div>
          <button type="button" className="link" onClick={() => setShowSettings((s) => !s)} aria-expanded={showSettings}>
            {showSettings ? "Hide" : "Market, audience and focus"}
          </button>
        </div>
        {showSettings && (
          <div className="settings">
            <label>
              Market
              <input value={market} onChange={(e) => (setMarket(e.target.value), reset())} />
            </label>
            <label>
              Synthetic people
              <input type="number" min={20} max={200} value={syntheticSize} onChange={(e) => setSyntheticSize(Math.max(20, Math.min(200, Number(e.target.value) || 150)))} />
            </label>
            <label className="wide">
              Who should the surveys reach?
              <input value={audience} onChange={(e) => (setAudience(e.target.value), reset())} />
            </label>
            <label className="wide">
              What do you most want to know?
              <input value={focus} onChange={(e) => (setFocus(e.target.value), reset())} />
            </label>
          </div>
        )}
        {!researchLive && target !== SAMPLE.target && (
          <p className="note">Demo mode always shows the made-up coffee subscription market. To research {target.trim() || "your own topic"} for real, add <code>ANTHROPIC_API_KEY</code> to <code>.env.local</code>.</p>
        )}
        {error && <p className="error">{error}</p>}
      </section>

      {!state.desk && busy !== "desk" && (
        <section className="how" aria-label="How it works">
          <div>
            <strong>Claude reads the market</strong>
            <p>Competitor sites, pricing pages, docs, earnings calls, reviews and forum threads. Every finding cited.</p>
          </div>
          <div>
            <strong>You get the hypotheses</strong>
            <p>What winners understand, what everyone assumes, the pain nobody solves. Each belief steelmanned, then stress-tested.</p>
          </div>
          <div>
            <strong>People settle it</strong>
            <p>Make your call on each one. Then a Flashpoint survey checks them with people who match your audience.</p>
          </div>
        </section>
      )}

      {(state.desk || busy === "desk") && (
        <section className="phase panel" ref={deskRef}>
          <h2>What Claude found</h2>
          {busy === "desk" && !state.desk ? (
            <div className="working">
              <span className="spinner" aria-hidden />
              {DESK_STATUS[tick % DESK_STATUS.length]}
            </div>
          ) : (
            state.desk && <DeskBoard d={state.desk} />
          )}
        </section>
      )}

      {(brief || busy === "hypotheses") && state.desk && (
        <section className="phase panel" ref={hypRef}>
          <h2>What it means</h2>
          {!brief ? (
            <div className="working">
              <span className="spinner" aria-hidden />
              Working out what it means
            </div>
          ) : (
            <FourQuestions b={brief} sources={state.desk.sources} />
          )}
        </section>
      )}

      {brief && state.desk && (
        <section className="phase panel field-people" ref={fieldRef}>
          <div className="call-head">
            <h2>{verdict ? "What people said" : "Make your call"}</h2>
            {!verdict && (
              <p>
                Will most people back each one? {guessed} of {brief.hypotheses.length} called.
              </p>
            )}
          </div>
          {verdict && <Scoreboard v={verdict} plan={brief.hypotheses} guesses={guesses} />}
          <div className={`hyp-cards${verdict ? " wide" : ""}`}>
            {brief.hypotheses.map((h) => (
              <HypothesisCard
                key={h.id}
                h={h}
                sources={state.desk!.sources}
                guess={guesses[h.id]}
                onGuess={(g) => setGuesses((prev) => ({ ...prev, [h.id]: g }))}
                result={verdict?.hypotheses.find((r) => r.id === h.id)}
              />
            ))}
          </div>
          {!verdict ? (
            fieldIdx >= 0 ? (
              <ol className="field-steps">
                {FIELD_STEPS.map((s, i) => (
                  <li key={s.id} className={results[s.id] ? "done" : i === fieldIdx ? "now" : ""}>
                    <span className="dot" aria-hidden>
                      {results[s.id] ? "✓" : ""}
                    </span>
                    {s.label}
                  </li>
                ))}
              </ol>
            ) : results.design?.handoff ? (
              <Handoff prompt={results.design.handoff} />
            ) : (
              <div className="cta-band">
                <p>One survey checks all of them{fpLive ? "" : ". No spend"}.</p>
                <button className="go people" onClick={fieldTest} disabled={working}>
                  Test with people
                </button>
              </div>
            )
          ) : (
            <div className="cta-band">
              {results.real ? (
                <pre>{results.real.text}</pre>
              ) : (
                <>
                  <p>Those were synthetic people. Get a quote to ask real ones. In live mode, the quote costs 0.50 USDC. Recruiting costs extra, and you approve it first.</p>
                  <button className="go people" disabled={working} onClick={() => run("real", state)}>
                    {busy === "real" ? "Getting quote..." : "Get a quote"}
                  </button>
                </>
              )}
            </div>
          )}
          {verdict && <StarLink repo="desk-to-field" />}
        </section>
      )}

      <section className="panel closing">
      {Object.keys(results).length > 0 && (
        <details className="dev">
          <summary>For developers: every prompt and raw reply</summary>
          {(Object.entries(results) as [Step, StepResult][]).map(([step, r]) => (
            <details key={step}>
              <summary>
                <code>{step}</code> {r.tool}
                {r.mode === "live" && r.usage ? `, ${r.usage.searches} searches, ${(r.usage.inputTokens / 1000).toFixed(0)}K tokens in` : ""}
                {r.mode === "live" && !r.usage ? `, ${r.costUsdc.toFixed(2)} USDC` : ""}
              </summary>
              <pre>{r.text}</pre>
              <pre className="brief">{r.brief}</pre>
            </details>
          ))}
        </details>
      )}

      <footer>
        Desk research by <a href="https://platform.claude.com/docs">Claude</a>, field research on the <a href="https://docs.flashpoint.ai">Flashpoint MCP</a>. Live mode never confirms a quote or recruits real people for you.
        <Credits repo="desk-to-field" />
      </footer>
      </section>
    </main>
  );
}
