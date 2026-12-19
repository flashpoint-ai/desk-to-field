// The field verdict: what real (or synthetic) people said about each hypothesis.
// The agent returns the numbers. The app decides the verdict from them, so the
// label can never disagree with the bar.

import { extractJson, stripJson } from "./research";

export type VerdictLabel = "supported" | "mixed" | "not_supported";

export type HypothesisResult = {
  id: string;
  claim: string;
  /** How sure the desk research was, 0 to 100. */
  deskConfidence: number;
  /** % of respondents whose answers back the claim. */
  peopleScore: number;
  /** The bar set before the survey ran. */
  supportAt: number;
  verdict: VerdictLabel;
  /** The key number in words, for example "61% cancelled because of a pile-up of bags". */
  stat: string;
  quote?: string;
  /** Where the answer changes by group. */
  segmentNote?: string;
};

export type FieldVerdict = {
  survey_id?: string;
  updated_at: string;
  target: string;
  audience: string;
  source: "synthetic" | "real";
  n: number;
  hypotheses: HypothesisResult[];
  /** Things people said that the desk research did not predict. */
  surprises: string[];
  /** What to do next, given the verdicts. */
  nextMoves: string[];
  caveats: string[];
};

/** Supported if people clear the bar, not supported if they miss it by 10+ points, mixed in between. */
export function decideVerdict(peopleScore: number, supportAt: number): VerdictLabel {
  if (peopleScore >= supportAt) return "supported";
  if (peopleScore >= supportAt - 10) return "mixed";
  return "not_supported";
}

export const VERDICT_SCHEMA_EXAMPLE = `{
  "source": "synthetic | real",
  "n": 0,
  "hypotheses": [{
    "id": "h1",
    "claim": "string",
    "peopleScore": 0,
    "stat": "the key number in words",
    "quote": "one short open-ended answer",
    "segmentNote": "where it changes by group"
  }],
  "surprises": ["string"],
  "nextMoves": ["string"],
  "caveats": ["string"]
}`;

const num = (v: unknown, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);

export function extractVerdict(
  text: string,
  ctx: {
    target: string;
    audience: string;
    surveyId?: string;
    /** The hypotheses as designed, so desk confidence and the bar come from the plan, not the reply. */
    plan: { id: string; claim: string; deskConfidence: number; test: { supportAt: number } }[];
  },
): FieldVerdict | undefined {
  const j = extractJson(text) as Record<string, unknown> | undefined;
  if (!j || !Array.isArray(j.hypotheses)) return undefined;
  const byId = new Map(ctx.plan.map((h) => [h.id, h]));
  const hypotheses = (j.hypotheses as Record<string, unknown>[])
    .map((h, i): HypothesisResult | undefined => {
      const planned = byId.get(String(h.id)) ?? ctx.plan[i];
      if (!planned) return undefined;
      const peopleScore = clamp(num(h.peopleScore, NaN));
      if (!Number.isFinite(peopleScore)) return undefined;
      return {
        id: planned.id,
        claim: planned.claim,
        deskConfidence: planned.deskConfidence,
        peopleScore,
        supportAt: planned.test.supportAt,
        verdict: decideVerdict(peopleScore, planned.test.supportAt),
        stat: String(h.stat ?? ""),
        quote: h.quote ? String(h.quote) : undefined,
        segmentNote: h.segmentNote ? String(h.segmentNote) : undefined,
      };
    })
    .filter((h): h is HypothesisResult => !!h);
  if (!hypotheses.length) return undefined;
  return {
    survey_id: ctx.surveyId,
    updated_at: new Date().toISOString(),
    target: ctx.target,
    audience: ctx.audience,
    source: j.source === "real" ? "real" : "synthetic",
    n: num(j.n),
    hypotheses,
    surprises: strs(j.surprises),
    nextMoves: strs(j.nextMoves),
    caveats: strs(j.caveats),
  };
}

export { stripJson };
