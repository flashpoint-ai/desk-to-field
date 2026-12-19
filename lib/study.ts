// The Desk to Field flow. Two Claude steps, then four Flashpoint MCP calls.
//
//   desk       -> Claude + web search: competitor sites, pricing pages and docs,
//                 earnings calls, reviews, forum complaints. Returns cited findings.
//   hypotheses -> Claude answers the four questions and steelmans the top
//                 hypotheses, with where each one fails.
//   design     -> tool_survey drafts a survey that tests each hypothesis (draft only)
//   synthetic  -> panel runs AI personas matching the audience through it. Minutes.
//   results    -> tool_survey returns a verdict per hypothesis as JSON
//   real       -> tool_survey QUOTE to run the same survey with real people. Quote only.
//
// Flashpoint live cost (public wallet prices): 0.50 + up to 0.60 + 0.50 + 0.50,
// about 2.10 USDC, before any real-panel spend. Claude API usage is billed separately.

import { getClient, type ToolResult } from "./flashpoint";
import { askClaude, getResearchMode } from "./claude";
import {
  parseDeskFindings,
  parseBrief,
  stripJson,
  DESK_SCHEMA_EXAMPLE,
  BRIEF_SCHEMA_EXAMPLE,
  type DeskFindings,
  type ResearchBrief,
} from "./research";
import { extractVerdict, VERDICT_SCHEMA_EXAMPLE, type FieldVerdict } from "./verdict";
import type { ResearchInput } from "@/data/sample";

export type Step = "desk" | "hypotheses" | "design" | "synthetic" | "results" | "real";
export const STEPS: Step[] = ["desk", "hypotheses", "design", "synthetic", "results", "real"];

export type StudyInput = ResearchInput & {
  syntheticSize?: number;
  realSize?: number;
  desk?: DeskFindings;
  brief?: ResearchBrief;
  conversationId?: string;
  surveyId?: string;
};

export type StepResult = Omit<ToolResult, "data"> & {
  step: Step;
  tool: string;
  brief: string;
  mode: "mock" | "live";
  desk?: DeskFindings;
  research?: ResearchBrief;
  verdict?: FieldVerdict;
  /** Claude steps only. */
  usage?: { searches: number; inputTokens: number; outputTokens: number };
};

export const TOOL_FOR: Record<Step, string> = {
  desk: "claude + web_search",
  hypotheses: "claude",
  design: "tool_survey",
  synthetic: "panel",
  results: "tool_survey",
  real: "tool_survey",
};

const DESK_SYSTEM = `You are a market research analyst doing desk research before a field study. You use web search and web fetch to read primary sources, and you never invent a source, number or quote. If you can't find something, say so in the finding.

Cover all five kinds of source:
1. Competitor websites, pricing pages and docs or help centers of the top players.
2. Earnings calls, investor letters or annual reports of the public players (or credible coverage of them).
3. Customer reviews: G2, Capterra, Trustpilot, app stores, retailer reviews, whichever fit this market.
4. Reddit and forum threads where customers complain or explain why they switched or quit.
5. Recent news only when it changes the picture.

Prefer specific, checkable findings ("50% off the first box, then $19.50") over general ones. Keep each finding to one or two sentences. Write plainly.`;

const BRIEF_SYSTEM = `You are a sharp strategist turning desk research into hypotheses a survey can test. Work only from the findings you are given; cite their source ids. Be honest about weak evidence. Steelman each hypothesis: give the strongest case for it, then show exactly where it fails. Write plainly, for a busy founder.`;

const who = (i: ResearchInput) => (i.kind === "company" ? `the company "${i.target}" and its main competitors` : `the "${i.target}" industry`);

export function buildPrompt(step: Step, input: StudyInput): string {
  const syn = Math.min(200, input.syntheticSize ?? 150);
  const real = input.realSize ?? 300;
  const hyps = input.brief?.hypotheses ?? [];
  const hypList = hyps.map((h) => `- ${h.id}: ${h.claim}\n  Suggested question: ${h.test.question}\n  Counts as supported if at least ${h.test.supportAt}% of respondents back it.`).join("\n");

  switch (step) {
    case "desk":
      return [
        `Do desk research on ${who(input)} in ${input.market}.`,
        input.focus ? `We especially want to understand: ${input.focus}` : "",
        `Find the top 3 to 5 players. Read their sites, pricing pages and docs, earnings coverage for any public players, customer reviews, and forum complaints.`,
        `Aim for 6 to 12 findings across the five source kinds, each citing source ids.`,
        "Reply with a two-line summary, then end with one ```json code block in exactly this shape:",
        DESK_SCHEMA_EXAMPLE,
      ]
        .filter(Boolean)
        .join("\n");
    case "hypotheses":
      return [
        `Here is desk research on ${who(input)} in ${input.market}:`,
        JSON.stringify(input.desk, null, 2),
        input.focus ? `The team especially wants to understand: ${input.focus}` : "",
        ``,
        `Answer four questions:`,
        `1. What do the winners understand about customers that competitors miss?`,
        `2. What assumptions does the whole industry take for granted?`,
        `3. What happens if those assumptions are wrong?`,
        `4. Which pain points come up again and again but are poorly solved?`,
        ``,
        `Then pick the 3 to 5 hypotheses most worth testing with real people (${input.audience}). For each: steelman it, show where it fails, rate how sure the desk research is (0 to 100), and write one survey question regular people can answer, plus the % of respondents that must back it for it to count as supported.`,
        "Reply with a three-line summary, then end with one ```json code block in exactly this shape:",
        BRIEF_SCHEMA_EXAMPLE,
      ]
        .filter((l) => l !== "")
        .join("\n");
    case "design":
      return [
        `We did desk research on ${who(input)} in ${input.market} and want to test these hypotheses with real people.`,
        `Audience: ${input.audience}`,
        `Hypotheses:`,
        hypList,
        ``,
        `Design one survey of at most 12 questions. Keep it a DRAFT. Do not publish, recruit or send anything.`,
        `- Screen for the audience above.`,
        `- One question per hypothesis (improve the wording if needed, keep it neutral, don't lead). Randomize their order.`,
        `- One open-ended question that could surface something the hypotheses missed.`,
        `- End with 2 or 3 profile questions we can split results by.`,
        `Run surveycheck and publish readiness. Reply with the question list and the survey_id.`,
      ].join("\n");
    case "synthetic":
      return [
        `Create a synthetic panel of ${syn} personas matching: ${input.audience}.`,
        `Run them through survey ${input.surveyId ?? "(the draft from this conversation)"}. Tag responses as synthetic. Do not recruit real people.`,
      ].join("\n");
    case "results":
      return [
        `Analyze the hypothesis test responses so far (synthetic, plus real if any were fielded, reported separately).`,
        `Hypotheses:`,
        hypList,
        `For each hypothesis give peopleScore: the % of respondents whose answers back the claim (0 to 100). Add the key number in words, one short quote, and where it changes by group.`,
        `List anything people said that the hypotheses did not predict, 2 to 4 next moves, and anything synthetic results or small groups can't tell us.`,
        "End with one ```json code block in exactly this shape. Use plain numbers (no % signs) and no links or receipts inside the JSON:",
        VERDICT_SCHEMA_EXAMPLE,
      ].join("\n");
    case "real":
      return [
        `Before we act on these hypotheses, we want to confirm them with real people.`,
        `Audience: ${real} real respondents matching: ${input.audience}.`,
        `Get a price QUOTE ONLY to recruit them (Prolific or Dynata, whichever fits) for this same survey, with feasibility and field time.`,
        `Do NOT confirm, check out or charge anything.`,
      ].join("\n");
  }
}

export async function runStep(step: Step, input: StudyInput): Promise<StepResult> {
  if (!input.target?.trim()) throw new Error("Enter a company or industry first.");
  if (step !== "desk" && !input.desk) throw new Error("Run the desk research first.");
  if (["design", "synthetic", "results", "real"].includes(step) && !input.brief?.hypotheses.length) throw new Error("Find the hypotheses first.");
  if (["synthetic", "results", "real"].includes(step) && !input.conversationId) throw new Error("Draft the survey first.");

  const prompt = buildPrompt(step, input);

  if (step === "desk" || step === "hypotheses") {
    const r = await askClaude({
      kind: step === "desk" ? "desk" : "brief",
      system: step === "desk" ? DESK_SYSTEM : BRIEF_SYSTEM,
      prompt,
      web: step === "desk",
    });
    const desk = step === "desk" ? parseDeskFindings(r.text, input) : input.desk;
    // If Claude left URLs out, fill them from the pages its searches returned.
    if (step === "desk" && desk) {
      for (const s of desk.sources) if (!s.url) s.url = r.searched.find((p) => p.title && s.title.includes(p.title))?.url;
    }
    const research = step === "hypotheses" ? parseBrief(r.text) : undefined;
    if (step === "desk" && !desk) throw new Error("Claude's reply had no findings JSON. Try again.");
    if (step === "hypotheses" && !research) throw new Error("Claude's reply had no hypotheses JSON. Try again.");
    return {
      text: stripJson(r.text),
      costUsdc: 0,
      step,
      tool: TOOL_FOR[step],
      brief: prompt,
      mode: r.mode,
      desk,
      research,
      conversationId: input.conversationId,
      surveyId: input.surveyId,
      usage: { searches: r.searches, inputTokens: r.inputTokens, outputTokens: r.outputTokens },
    };
  }

  const client = await getClient();
  const tool = TOOL_FOR[step];
  const args: Record<string, unknown> =
    tool === "panel"
      ? { action: "create_and_run", name: `${input.target} synthetic panel`, num_respondents: Math.min(200, input.syntheticSize ?? 150), research_objective: prompt, survey_id: input.surveyId }
      : {
          brief: prompt,
          ...(input.conversationId ? { conversation_id: input.conversationId } : {}),
          ...(input.surveyId ? { survey_id: input.surveyId } : {}),
        };

  const res = await client.callTool(tool, args);
  const surveyId = (tool === "tool_survey" && res.surveyId) || input.surveyId;
  const verdict =
    step === "results"
      ? extractVerdict(res.text, { target: input.target, audience: input.audience, surveyId, plan: input.brief!.hypotheses })
      : undefined;

  return {
    text: verdict ? stripJson(res.text) : res.text,
    costUsdc: res.costUsdc,
    conversationId: tool === "tool_survey" ? (res.conversationId ?? input.conversationId) : input.conversationId,
    surveyId,
    step,
    tool,
    brief: prompt,
    mode: client.mode,
    desk: input.desk,
    verdict,
  };
}

export { getResearchMode };
