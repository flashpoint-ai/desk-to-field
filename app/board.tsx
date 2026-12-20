"use client";

import { useEffect, useState } from "react";
import type { DeskFindings, ResearchBrief, Hypothesis, Source, Bucket } from "@/lib/research";
import type { CompetitorPick } from "@/lib/competitors";
import type { FieldVerdict, HypothesisResult, VerdictLabel } from "@/lib/verdict";

export type Guess = "agree" | "disagree";

const BUCKETS: { id: Bucket; label: string }[] = [
  { id: "competitors", label: "Competitor sites" },
  { id: "pricing", label: "Pricing pages" },
  { id: "earnings", label: "Earnings calls" },
  { id: "reviews", label: "Reviews" },
  { id: "forums", label: "Forums" },
  { id: "social", label: "Reddit, TikTok, YouTube" },
];
const VERDICT: Record<VerdictLabel, { word: string; mark: string }> = {
  supported: { word: "Supported", mark: "✓" },
  mixed: { word: "Too close to call", mark: "~" },
  not_supported: { word: "Not supported", mark: "✕" },
};

/** What a guess or the desk research predicted, scored against the verdict. Mixed results don't count either way. */
export function called(predicted: Guess | undefined, v: VerdictLabel): boolean | null {
  if (!predicted || v === "mixed") return null;
  return predicted === "agree" ? v === "supported" : v === "not_supported";
}
const deskCall = (h: { deskConfidence: number }): Guess => (h.deskConfidence >= 50 ? "agree" : "disagree");

/** Counts up from 0, for the big numbers. */
function useCount(target: number, ms = 700) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setN(target);
    let raf = 0;
    const start = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setN(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return n;
}

function Big({ value, label, suffix = "" }: { value: number; label: string; suffix?: string }) {
  const n = useCount(value);
  return (
    <div className="big-num">
      <b>
        {n}
        {suffix}
      </b>
      <span>{label}</span>
    </div>
  );
}

function Cites({ ids, sources }: { ids: string[]; sources: Source[] }) {
  if (!ids.length) return null;
  return (
    <span className="cites">
      {ids.map((id) => {
        const s = sources.find((x) => x.id === id);
        const n = id.replace(/^\D+/, "");
        const title = s ? `${s.title}${s.note ? `: ${s.note}` : ""}` : id;
        return s?.url ? (
          <a key={id} href={s.url} target="_blank" rel="noreferrer" title={title} className="cite">
            {n}
          </a>
        ) : (
          <span key={id} title={title} className="cite">
            {n}
          </span>
        );
      })}
    </span>
  );
}

/** Desk research: the big numbers, the players, then findings in one column per kind of source. */
export function DeskBoard({ d }: { d: DeskFindings }) {
  const [open, setOpen] = useState<number | null>(null);
  const cols = BUCKETS.filter((b) => d.findings.some((f) => f.bucket === b.id));
  return (
    <div className="desk">
      <div className="desk-top">
        <div className="nums">
          <Big value={d.sources.length} label="sources read" />
          <Big value={d.players.length} label="players compared" />
          <Big value={d.findings.length} label="findings" />
          {!!d.social?.posts && <Big value={d.social.posts} label="social posts" />}
        </div>
        <ul className="players" aria-label="Players">
          {d.players.map((p) => (
            <li key={p.name} title={`${p.position}. ${p.note}`}>
              <strong>{p.name}</strong>
              <span>{p.position}</span>
            </li>
          ))}
        </ul>
      </div>

      {d.picking && <PickStrip p={d.picking} />}

      <div className="cols" style={{ gridTemplateColumns: `repeat(${cols.length > 5 ? 3 : cols.length}, minmax(0, 1fr))` }}>
        {cols.map((c) => (
          <section key={c.id} className="col" aria-label={c.label}>
            <h3>
              {c.label} <span>{d.findings.filter((f) => f.bucket === c.id).length}</span>
            </h3>
            {d.findings.map((f, i) =>
              f.bucket !== c.id ? null : (
                <button key={i} className={`fact${open === i ? " open" : ""}`} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <strong>{f.headline ?? f.point}</strong>
                  {open === i && f.headline && <span className="fact-more">{f.point}</span>}
                  {open === i && <Cites ids={f.sourceIds} sources={d.sources} />}
                </button>
              ),
            )}
          </section>
        ))}
      </div>

      <details className="source-list">
        <summary>See all {d.sources.length} sources</summary>
        <ol>
          {d.sources.map((s) => (
            <li key={s.id}>
              {s.url ? (
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
              ) : (
                s.title
              )}
              {s.note && <span> {s.note}</span>}
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

/** Why these competitors: each candidate's keyword overlap, picked ones first, plus keyword gaps. */
function PickStrip({ p }: { p: CompetitorPick }) {
  const [open, setOpen] = useState(false);
  const picked = p.competitors.filter((c) => c.picked);
  const rest = p.competitors.filter((c) => !c.picked);
  const max = Math.max(1, ...p.competitors.map((c) => c.overlap ?? 0));
  const row = (c: CompetitorPick["competitors"][number]) => (
    <li key={c.url} className={c.picked ? "in" : "out"} title={c.shared.length ? `Shares: ${c.shared.join(", ")}` : c.overlap === null ? "Couldn't read this site" : "No shared keywords"}>
      <span className="pick-name">{c.name}</span>
      <span className="pick-bar" aria-hidden>
        <i style={{ width: `${c.overlap === null ? 0 : Math.max(4, (100 * c.overlap) / max)}%` }} />
      </span>
      <b>{c.overlap === null ? "n/a" : `${c.overlap}%`}</b>
    </li>
  );
  return (
    <section className="pick" aria-label="How competitors were picked">
      <div className="pick-head">
        <h3>Picked by keyword overlap</h3>
        <span>
          {picked.length} of {p.competitors.length} sites, scored against {p.method === "target" ? `${p.target?.name ?? "your"} site` : "the market's shared keywords"}
        </span>
        {rest.length > 0 && (
          <button className="more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Hide dropped" : `Show ${rest.length} dropped`}
          </button>
        )}
      </div>
      <ul className="pick-rows">
        {picked.map(row)}
        {open && rest.map(row)}
      </ul>
      {(p.gaps.length > 0 || p.reference.length > 0) && (
        <div className="chips">
          <span>{p.gaps.length ? "Gaps:" : "Shared keywords:"}</span>
          {(p.gaps.length ? p.gaps : p.reference).slice(0, 8).map((t) => (
            <em key={t}>{t}</em>
          ))}
        </div>
      )}
    </section>
  );
}

/** The four questions, each answered in one large line. The rest sits one click away. */
export function FourQuestions({ b, sources }: { b: ResearchBrief; sources: Source[] }) {
  const tiles = [
    { q: "What the winners understand", tone: "t-desk", items: b.winners.map((w) => ({ head: w.insight, more: w.evidence, ids: w.sourceIds })) },
    { q: "What everyone assumes", tone: "t-plain", items: b.assumptions.map((a) => ({ head: a.assumption, more: "", ids: a.sourceIds })) },
    { q: "If that's wrong", tone: "t-warn", items: b.assumptions.map((a) => ({ head: a.ifWrong, more: "", ids: [] as string[] })) },
    { q: "The pain nobody solves", tone: "t-people", items: b.painPoints.map((p) => ({ head: p.pain, more: p.whyUnsolved ? `Why unsolved: ${p.whyUnsolved}` : "", ids: p.sourceIds })) },
  ];
  return (
    <div className="four">
      {tiles.map((t) => {
        const [first, ...rest] = t.items;
        if (!first) return null;
        return (
          <div key={t.q} className={`answer ${t.tone}`}>
            <h3>{t.q}</h3>
            <p className="answer-main">{first.head}</p>
            {first.more && <p className="answer-more">{first.more}</p>}
            {rest.length > 0 && (
              <ul>
                {rest.map((it, i) => (
                  <li key={i}>
                    {it.head} <Cites ids={it.ids} sources={sources} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function HypothesisCard({
  h,
  sources,
  guess,
  onGuess,
  result,
}: {
  h: Hypothesis;
  sources: Source[];
  guess?: Guess;
  onGuess: (g: Guess) => void;
  result?: HypothesisResult;
}) {
  const [open, setOpen] = useState(false);
  const mine = result ? called(guess, result.verdict) : null;
  const v = result ? VERDICT[result.verdict] : null;
  return (
    <article className={`hyp${result ? ` revealed v-${result.verdict}` : ""}`}>
      {v && (
        <div className="verdict-band">
          <span aria-hidden>{v.mark}</span> {v.word}
        </div>
      )}
      <div className="hyp-body">
        <h4 title={h.claim}>{h.short ?? h.claim}</h4>

        {!result ? (
          <>
            <div className="sure">
              <b>{h.deskConfidence}%</b>
              <span>How sure the desk research is</span>
            </div>
            <p className="ask">Will most people agree?</p>
            <div className="guess" role="group" aria-label="Your call">
              <button className={guess === "agree" ? "on agree" : ""} aria-pressed={guess === "agree"} onClick={() => onGuess("agree")}>
                Yes
              </button>
              <button className={guess === "disagree" ? "on disagree" : ""} aria-pressed={guess === "disagree"} onClick={() => onGuess("disagree")}>
                No
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="compare" style={{ ["--pass" as string]: `${h.test.supportAt}%` }}>
              <div className="meter-row desk">
                <div className="meter-head">
                  <span>Desk research was this sure</span>
                  <b>{h.deskConfidence}%</b>
                </div>
                <div className="meter" aria-hidden>
                  <i style={{ width: `${h.deskConfidence}%` }} />
                </div>
              </div>
              <div className="meter-row people">
                <div className="meter-head">
                  <span>People who agreed</span>
                  <b>{result.peopleScore}%</b>
                </div>
                <div className="meter" aria-hidden>
                  <i style={{ width: `${result.peopleScore}%` }} />
                </div>
              </div>
              <p className="pass-note">
                <span className="pass-key" aria-hidden /> Pass line: {h.test.supportAt}% of people had to agree
              </p>
            </div>
            {result.quote && <blockquote>{result.quote}</blockquote>}
            {guess && mine !== null && <p className={`mine ${mine ? "right" : "wrong"}`}>{mine ? "✓ You called it" : "✕ You called it wrong"}</p>}
          </>
        )}

        <button className="more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Less" : "Why"}
        </button>
        {open && (
          <dl className="why">
            <dt>The claim</dt>
            <dd>{h.claim}</dd>
            {result && (
              <>
                <dt>What people said</dt>
                <dd>
                  {result.stat} {result.segmentNote}
                </dd>
              </>
            )}
            <dt>Strongest case</dt>
            <dd>{h.steelman}</dd>
            <dt>Where it breaks</dt>
            <dd>{h.failsWhen}</dd>
            <dt>Survey question</dt>
            <dd>
              {h.test.question} <Cites ids={h.sourceIds} sources={sources} />
            </dd>
          </dl>
        )}
      </div>
    </article>
  );
}

export function Scoreboard({ v, plan, guesses }: { v: FieldVerdict; plan: Hypothesis[]; guesses: Record<string, Guess> }) {
  const held = v.hypotheses.filter((h) => h.verdict === "supported").length;
  const scored = v.hypotheses.filter((h) => h.verdict !== "mixed");
  const you = scored.filter((h) => called(guesses[h.id], h.verdict)).length;
  const youTried = scored.filter((h) => guesses[h.id]).length;
  const desk = scored.filter((h) => called(deskCall(plan.find((p) => p.id === h.id) ?? h), h.verdict)).length;
  return (
    <div className="score">
      <div className="score-main">
        <p className="score-line">
          <b>{held}</b> of {v.hypotheses.length} held up
        </p>
        <p className="score-sub">
          {v.n} {v.source} people answered
        </p>
      </div>
      <div className="versus">
        <div>
          <b>
            {desk}/{scored.length}
          </b>
          <span>Desk research called right</span>
        </div>
        <div>
          <b>{youTried ? `${you}/${scored.length}` : "–"}</b>
          <span>{youTried ? "You called right" : "Make your calls to play"}</span>
        </div>
      </div>
      {v.nextMoves.length > 0 && (
        <div className="moves">
          <h3>Do next</h3>
          <ul>
            {v.nextMoves.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      {(v.surprises.length > 0 || v.caveats.length > 0) && (
        <details className="fine">
          <summary>What the research missed, and caveats</summary>
          <ul>
            {[...v.surprises, ...v.caveats].map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
