// Run the flow from the terminal and print JSON, for your own agent or a cron job.
//
//   npm run research -- "home coffee subscriptions"
//   npm run research -- "Acme Coffee" --company --audience "US adults who buy coffee beans online" --field
//   npm run research -- "Acme Coffee" --company --site acme.com --competitors "rival1.com,rival2.com"
//
// Without --field it stops after the hypotheses (Claude only, no Flashpoint calls).
// With --field it also drafts the survey, runs the synthetic panel and returns the verdict.
// It never asks for a real-panel quote. Keys and settings come from .env.local or your shell.
// Your shell wins if both set the same one.

import { runStep, type StudyInput, type Step } from "../lib/study";
import { SAMPLE } from "../data/sample";

import { mkdirSync, writeFileSync } from "node:fs";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local; use the shell */
}

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.match(/^--(audience|market|focus|site|competitors)$/));

const input: StudyInput = {
  target: positional[0] ?? SAMPLE.target,
  kind: flag("company") ? "company" : "industry",
  market: opt("market") ?? SAMPLE.market,
  audience: opt("audience") ?? SAMPLE.audience,
  focus: opt("focus") ?? (positional[0] ? undefined : SAMPLE.focus),
  targetUrl: opt("site"),
  candidates: opt("competitors")
    ?.split(",")
    .map((u) => u.trim())
    .filter(Boolean)
    .map((url) => ({ name: url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, ""), url })),
};

const steps: Step[] = flag("field") ? ["desk", "hypotheses", "design", "synthetic", "results"] : ["desk", "hypotheses"];
let spent = 0;
const tokens = { searches: 0, inputTokens: 0, outputTokens: 0 };
const record: { step: Step; mode: string; usdc: number; text: string }[] = [];
let verdict: unknown;
for (const step of steps) {
  process.stderr.write(`${step}... `);
  const r = await runStep(step, input);
  if (r.desk) input.desk = r.desk;
  if (r.research) input.brief = r.research;
  input.conversationId = r.conversationId;
  input.surveyId = r.surveyId;
  spent += r.costUsdc;
  if (r.usage) {
    tokens.searches += r.usage.searches;
    tokens.inputTokens += r.usage.inputTokens;
    tokens.outputTokens += r.usage.outputTokens;
  }
  if (r.verdict) verdict = r.verdict;
  record.push({ step, mode: r.mode, usdc: r.costUsdc, text: r.text });
  process.stderr.write(`done (${r.mode}, ${r.costUsdc.toFixed(2)} USDC)\n`);
  if (r.handoff) {
    process.stderr.write(`\nFlashpoint isn't connected, so no answers were made up. Paste this into an agent with the Flashpoint MCP to ask real people:\n\n${r.handoff}\n`);
    break;
  }
  // Don't pay for a results read if the panel never ran.
  if (step === "synthetic" && r.mode === "live" && /\b(error|needs|missing|invalid)\b/i.test(r.text)) {
    process.stderr.write(`\nThe synthetic panel did not run, so results were skipped. Flashpoint said:\n${r.text}\n`);
    break;
  }
}

// Always save the full run, so a reply the app can't read is never lost.
const dir = "runs";
mkdirSync(dir, { recursive: true });
const file = `${dir}/${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify({ input: { ...input, desk: undefined, brief: undefined }, steps: record, flashpoint_usdc: spent, claude: tokens }, null, 2));

console.log(JSON.stringify({ desk: input.desk, brief: input.brief, verdict: verdict ?? null, flashpoint_usdc: spent, claude: tokens }, null, 2));
if (flag("field") && !verdict && input.conversationId) {
  process.stderr.write(`\nNo verdict: the results reply had no hypotheses JSON the app could read. Raw reply:\n\n${record.at(-1)?.text ?? ""}\n`);
}
process.stderr.write(`\nFlashpoint spend: ${spent.toFixed(2)} USDC. Claude: ${tokens.inputTokens} input tokens, ${tokens.outputTokens} output tokens, ${tokens.searches} searches. Full run saved to ${file}\n`);
