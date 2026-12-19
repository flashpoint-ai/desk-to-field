// Run the flow from the terminal and print JSON, for your own agent or a cron job.
//
//   npm run research -- "home coffee subscriptions"
//   npm run research -- "Acme Coffee" --company --audience "US adults who buy coffee beans online" --field
//
// Without --field it stops after the hypotheses (Claude only, no Flashpoint calls).
// With --field it also drafts the survey, runs the synthetic panel and returns the verdict.
// It never asks for a real-panel quote. Modes come from your env (.env.local is not read here;
// export the variables or use `node --env-file=.env.local`).

import { runStep, type StudyInput, type Step } from "../lib/study";
import { SAMPLE } from "../data/sample";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.match(/^--(audience|market|focus)$/));

const input: StudyInput = {
  target: positional[0] ?? SAMPLE.target,
  kind: flag("company") ? "company" : "industry",
  market: opt("market") ?? SAMPLE.market,
  audience: opt("audience") ?? SAMPLE.audience,
  focus: opt("focus") ?? (positional[0] ? undefined : SAMPLE.focus),
};

const steps: Step[] = flag("field") ? ["desk", "hypotheses", "design", "synthetic", "results"] : ["desk", "hypotheses"];
let spent = 0;
for (const step of steps) {
  process.stderr.write(`${step}... `);
  const r = await runStep(step, input);
  if (r.desk) input.desk = r.desk;
  if (r.research) input.brief = r.research;
  input.conversationId = r.conversationId;
  input.surveyId = r.surveyId;
  spent += r.costUsdc;
  process.stderr.write(`done (${r.mode})\n`);
  if (r.verdict) console.log(JSON.stringify({ desk: input.desk, brief: input.brief, verdict: r.verdict, flashpoint_usdc: spent }, null, 2));
}
if (!flag("field")) console.log(JSON.stringify({ desk: input.desk, brief: input.brief }, null, 2));
