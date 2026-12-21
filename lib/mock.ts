// Canned answers shaped like Flashpoint's agent replies, used when
// FLASHPOINT_MODE=mock. No wallet, no network, no spend.
// Every name and number here is made up.

type MockResult = { text: string; data?: Record<string, unknown>; conversationId?: string; surveyId?: string };

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fakeId = (prefix: string) => `${prefix}_demo_${Math.random().toString(36).slice(2, 10)}`;

// Current panel actions (flashpoint.ai/llms.txt, Dec 2026). The old names
// create, run and create_and_run were renamed, so demo mode rejects them too.
export const PANEL_ACTIONS = ["synth_create", "synth_run", "synth_create_and_run", "recruit"];

export function checkPanelArgs(args: Record<string, unknown>) {
  const action = String(args.action ?? "");
  if (!PANEL_ACTIONS.includes(action)) {
    throw new Error(`panel: unknown action "${action}". Use one of ${PANEL_ACTIONS.join(", ")}.`);
  }
  if (action.startsWith("synth_create")) {
    for (const key of ["name", "num_respondents", "research_objective"]) {
      if (args[key] === undefined || args[key] === "") throw new Error(`panel ${action}: missing ${key}`);
    }
  }
}

export async function mockCallTool(name: string, args: Record<string, unknown>): Promise<MockResult> {
  if (name === "panel") checkPanelArgs(args);
  await delay(Number(process.env.MOCK_DELAY_MS ?? 900));
  const brief = String(args.brief ?? args.research_objective ?? "");

  if (name === "panel") {
    const size = Number(args.size ?? args.num_respondents ?? 150);
    return {
      text: `Synthetic panel created (panel_id: syn_demo_01): ${size} personas matching the audience. 38% have had a coffee subscription before, 22% have one now. Fit score vs target population: 0.83.\nRan ${size} personas through survey ${String(args.survey_id ?? "srv_demo")}. ${size} completes, tagged source=synthetic. No real people were contacted.`,
    };
  }
  if (name !== "tool_survey") return { text: `(mock) ${name} called.` };

  const conversationId = (args.conversation_id as string) || fakeId("conv");
  const surveyId = (args.survey_id as string) || fakeId("srv");
  if (brief.startsWith("We did desk research")) return { conversationId, surveyId, text: DESIGN };
  if (brief.startsWith("Analyze the hypothesis test")) return { conversationId, surveyId, text: RESULTS };
  if (brief.startsWith("Before we act on these")) return { conversationId, surveyId, text: REAL };
  return { conversationId, surveyId, text: "(mock) Done." };
}

const DESIGN = `Draft ready: "Coffee subscription hypothesis check" (10 questions, about 4 minutes). Nothing has been sent.

1. Screener: how many days a week you make coffee at home, age
2. Have you ever had a coffee subscription? (now, in the past, never)
3. H1: If you cancelled, what was the main reason? (too much coffee piling up, price, didn't like the taste, other)
4. H2: Which matters more: every bag tasting reliably good, or the most recent roast date?
5. H3: How likely would you be to keep a subscription that ships when you're running low? (5-point)
6. H4: Would you rather get a new coffee each month, or the same coffee you already like?
7. Open end: What would make a coffee subscription worth keeping for a year?
8. How much do you spend on coffee for home in a month?
9. Household size
10. Region

Order of H1 to H4 is randomized. surveycheck: passed. Publish readiness: ready (draft, not published).
survey_id: srv_demo_coffee`;

const RESULTS = `Hypothesis test results (150 synthetic respondents, coffee drinkers 25 to 54).

Two of four hypotheses hold up. The strongest result: 71% would likely keep a subscription that ships when they run low. Coffee piling up is the top reason past subscribers cancelled (62%), well ahead of price. Taste vs freshness is close to a split. Variety is not a reason to stay for most people: only 31% prefer a new coffee each month.

\`\`\`json
{
  "source": "synthetic",
  "n": 150,
  "hypotheses": [
    { "id": "h1", "claim": "Most people who cancel do it because coffee piles up, not because of the price.", "peopleScore": 62, "stat": "62% of past subscribers say coffee piling up was the main reason they cancelled. 24% said price.", "quote": "I had four bags in the cupboard and felt guilty every time a box came.", "segmentNote": "Price is the top reason for people spending under $20 a month on home coffee (44%)." },
    { "id": "h2", "claim": "Most buyers care more about every bag tasting reliably good than about how recently it was roasted.", "peopleScore": 48, "stat": "48% pick reliable taste, 41% pick freshness, 11% unsure.", "quote": "Fresh is nice, but I just want the one I liked last time.", "segmentNote": "People who make coffee daily lean to freshness (52%)." },
    { "id": "h3", "claim": "People would stay subscribed longer if coffee arrived when they're running low instead of on a fixed date.", "peopleScore": 71, "stat": "71% would be likely or very likely to keep a ship-when-low subscription.", "quote": "If it just knew when I was almost out, I'd never cancel.", "segmentNote": "Highest among past subscribers (79%)." },
    { "id": "h4", "claim": "Trying a new coffee every month is a reason people stay subscribed.", "peopleScore": 31, "stat": "31% want a new coffee each month. 69% want the coffee they already like.", "quote": "One bad bag and I'm back to the grocery store.", "segmentNote": "Under-35s are more open to variety (42%)." }
  ],
  "surprises": [
    "Many people want variety as an add-on, not the default: 'my usual, plus a sample' came up in a third of open ends.",
    "Several past subscribers said they would have stayed if pausing were the default after a skipped box."
  ],
  "nextMoves": [
    "Lead with 'ships when you're running low', not with roast dates.",
    "Make 'my usual coffee' the default and offer a small sample of something new as an extra.",
    "Re-test freshness vs taste with real buyers, split by how often they brew. It is too close to call."
  ],
  "caveats": [
    "Synthetic personas are an early read. Confirm with real people before acting.",
    "H1 only counts past subscribers (58 of 150). Treat it as directional."
  ]
}
\`\`\``;

const REAL = `Quote for 300 real respondents matching the audience, same survey:

- Panel: Prolific or Dynata (both fit coffee drinkers 25 to 54)
- Feasibility: high. Estimated field time: 1 to 2 days
- Estimated cost: $690 (incentives plus panel fee)

This is a quote only. Nothing has been confirmed or charged. Reply "confirm" in the Flashpoint app when you're ready to field.`;
