// The shapes Claude is asked to return, plus a tolerant parser for each.
// Every step ends its reply with one ```json block, so the UI, the feed and
// your own agent can use the result without parsing prose.

import type { CompetitorPick } from "./competitors";
import type { SocialPack } from "./social";

export type SourceKind = "site" | "pricing" | "docs" | "earnings" | "reviews" | "forum" | "social" | "news" | "other";

export type Source = {
  id: string;
  kind: SourceKind;
  title: string;
  url?: string;
  /** One line on why this source matters. */
  note?: string;
};

export type Bucket = "competitors" | "pricing" | "earnings" | "reviews" | "forums" | "social";

export type DeskFindings = {
  target: string;
  market: string;
  updated_at: string;
  /** The top players and how each one competes. */
  players: { name: string; position: string; note: string }[];
  sources: Source[];
  /** Each finding cites one or more source ids. */
  findings: { bucket: Bucket; /** Eight words or fewer. */ headline?: string; point: string; sourceIds: string[] }[];
  /** How the competitors were picked (keyword overlap), when that step ran. */
  picking?: CompetitorPick;
  /** What the free social source returned (Reddit, TikTok, YouTube), without the posts themselves. */
  social?: Pick<SocialPack, "mode" | "calls" | "notes"> & { posts: number; byPlatform: Record<string, number> };
};

export type Hypothesis = {
  id: string;
  /** The belief in six words or fewer, for the card. */
  short?: string;
  /** The belief, in one plain sentence people can agree or disagree with. */
  claim: string;
  /** The strongest honest case for it. */
  steelman: string;
  /** Where it breaks: the people, situations or evidence that cut against it. */
  failsWhen: string;
  /** How sure the desk research is, 0 to 100. */
  deskConfidence: number;
  /** How a survey checks it. */
  test: {
    /** One agree/disagree or choice question, written for regular people. */
    question: string;
    /** % of people who must back the claim for it to count as supported. */
    supportAt: number;
  };
  sourceIds: string[];
};

export type ResearchBrief = {
  /** 1. What the winners understand about customers that others miss. */
  winners: { insight: string; evidence: string; sourceIds: string[] }[];
  /** 2 and 3. What the industry takes for granted, and what happens if it's wrong. */
  assumptions: { assumption: string; ifWrong: string; sourceIds: string[] }[];
  /** 4. Pain points that come up again and again but are poorly solved. */
  painPoints: { pain: string; howOften: string; whyUnsolved: string; sourceIds: string[] }[];
  /** The top hypotheses, steelmanned, with where they fail. */
  hypotheses: Hypothesis[];
};

/** Pull the last ```json block (or a bare JSON object) out of a reply. */
/** Flashpoint replies can wrap the answer in a JSON envelope and add receipt links inside values. */
export function cleanReply(text: string): string {
  let t = text;
  try {
    const env = JSON.parse(text) as { final_text?: unknown; result?: { final_text?: unknown } };
    const inner = env?.result?.final_text ?? env?.final_text;
    if (typeof inner === "string") t = inner;
  } catch {
    /* not an envelope */
  }
  return t
    .replace(/\[([^[\]]*)\]\(#fp-receipt[^)]*\)/g, "$1") // [59%](#fp-receipt:...) -> 59%
    .replace(/(":\s*)(-?\d+(?:\.\d+)?)\s*%/g, "$1$2"); // "peopleScore": 59% -> 59
}

export function extractJson(raw: string): unknown {
  const text = cleanReply(raw);
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const candidates = blocks.length ? blocks.reverse() : [text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)];
  for (const c of candidates) {
    try {
      return JSON.parse(c);
    } catch {
      /* try the next one */
    }
  }
  return undefined;
}

/** Remove the JSON block so the prose reads cleanly. */
export const stripJson = (text: string) => text.replace(/```json[\s\S]*?```/g, "").trim();

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const ids = (v: unknown) => arr<unknown>(v).map(String).filter(Boolean);
const pct = (v: unknown, fallback = 50) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
};

const KINDS: SourceKind[] = ["site", "pricing", "docs", "earnings", "reviews", "forum", "social", "news", "other"];
const BUCKETS: Bucket[] = ["competitors", "pricing", "earnings", "reviews", "forums", "social"];

export function parseDeskFindings(text: string, ctx: { target: string; market: string }): DeskFindings | undefined {
  const j = extractJson(text) as Record<string, unknown> | undefined;
  if (!j || typeof j !== "object") return undefined;
  const sources = arr<Record<string, unknown>>(j.sources)
    .map((s, i) => ({
      id: str(s.id) || `s${i + 1}`,
      kind: (KINDS.includes(s.kind as SourceKind) ? s.kind : "other") as SourceKind,
      title: str(s.title),
      url: str(s.url) || undefined,
      note: str(s.note) || undefined,
    }))
    .filter((s) => s.title);
  const findings = arr<Record<string, unknown>>(j.findings)
    .map((f) => ({
      bucket: (BUCKETS.includes(f.bucket as Bucket) ? f.bucket : "competitors") as Bucket,
      headline: str(f.headline) || undefined,
      point: str(f.point),
      sourceIds: ids(f.sourceIds),
    }))
    .filter((f) => f.point);
  if (!findings.length) return undefined;
  return {
    target: str(j.target) || ctx.target,
    market: str(j.market) || ctx.market,
    updated_at: new Date().toISOString(),
    players: arr<Record<string, unknown>>(j.players)
      .map((p) => ({ name: str(p.name), position: str(p.position), note: str(p.note) }))
      .filter((p) => p.name),
    sources,
    findings,
  };
}

export function parseBrief(text: string): ResearchBrief | undefined {
  const j = extractJson(text) as Record<string, unknown> | undefined;
  if (!j || typeof j !== "object") return undefined;
  const hypotheses = arr<Record<string, unknown>>(j.hypotheses)
    .map((h, i) => {
      const test = (h.test ?? {}) as Record<string, unknown>;
      return {
        id: str(h.id) || `h${i + 1}`,
        short: str(h.short) || undefined,
        claim: str(h.claim),
        steelman: str(h.steelman),
        failsWhen: str(h.failsWhen),
        deskConfidence: pct(h.deskConfidence),
        test: { question: str(test.question), supportAt: pct(test.supportAt, 50) },
        sourceIds: ids(h.sourceIds),
      };
    })
    .filter((h) => h.claim && h.test.question)
    .slice(0, 5);
  if (!hypotheses.length) return undefined;
  return {
    winners: arr<Record<string, unknown>>(j.winners)
      .map((w) => ({ insight: str(w.insight), evidence: str(w.evidence), sourceIds: ids(w.sourceIds) }))
      .filter((w) => w.insight),
    assumptions: arr<Record<string, unknown>>(j.assumptions)
      .map((a) => ({ assumption: str(a.assumption), ifWrong: str(a.ifWrong), sourceIds: ids(a.sourceIds) }))
      .filter((a) => a.assumption),
    painPoints: arr<Record<string, unknown>>(j.painPoints)
      .map((p) => ({ pain: str(p.pain), howOften: str(p.howOften), whyUnsolved: str(p.whyUnsolved), sourceIds: ids(p.sourceIds) }))
      .filter((p) => p.pain),
    hypotheses,
  };
}

export const DESK_SCHEMA_EXAMPLE = `{
  "target": "string",
  "market": "string",
  "players": [{ "name": "string", "position": "how they compete, one line", "note": "string" }],
  "sources": [{ "id": "s1", "kind": "site | pricing | docs | earnings | reviews | forum | social | news | other", "title": "string", "url": "https://...", "note": "why it matters" }],
  "findings": [{ "bucket": "competitors | pricing | earnings | reviews | forums | social", "headline": "eight words or fewer", "point": "one specific, factual finding", "sourceIds": ["s1"] }]
}`;

export const BRIEF_SCHEMA_EXAMPLE = `{
  "winners": [{ "insight": "twelve words or fewer", "evidence": "string", "sourceIds": ["s1"] }],
  "assumptions": [{ "assumption": "twelve words or fewer", "ifWrong": "what happens if it's wrong, fifteen words or fewer", "sourceIds": ["s2"] }],
  "painPoints": [{ "pain": "twelve words or fewer", "howOften": "how often it shows up in the sources", "whyUnsolved": "string", "sourceIds": ["s3"] }],
  "hypotheses": [{
    "id": "h1",
    "short": "six words or fewer",
    "claim": "one plain sentence",
    "steelman": "the strongest case for it",
    "failsWhen": "where it breaks",
    "deskConfidence": 0,
    "test": { "question": "one survey question for regular people", "supportAt": 50 },
    "sourceIds": ["s1"]
  }]
}`;
