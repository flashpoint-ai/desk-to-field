// Runs the whole flow in demo mode and checks every step. No network, no spend.
//   npm test
process.env.FLASHPOINT_MODE = "mock";
process.env.RESEARCH_MODE = "mock";
process.env.MOCK_DELAY_MS = "0";

import { runStep, STEPS, buildPrompt, type StudyInput } from "../lib/study";
import { extractVerdict, decideVerdict, type FieldVerdict } from "../lib/verdict";
import { parseDeskFindings, extractJson } from "../lib/research";
import { SAMPLE } from "../data/sample";

let failures = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
  if (!ok) failures++;
};

const input: StudyInput = { ...SAMPLE, syntheticSize: 150 };
let verdict: FieldVerdict | undefined;

for (const step of STEPS) {
  const r = await runStep(step, input);
  check(r.mode === "mock" && r.costUsdc === 0, `${step}: mock, no spend (${r.tool})`);
  if (r.desk) input.desk = r.desk;
  if (r.research) input.brief = r.research;
  input.conversationId = r.conversationId;
  input.surveyId = r.surveyId;
  if (r.verdict) verdict = r.verdict;
}

const d = input.desk;
check(!!d && d.players.length >= 3, "desk research found 3+ players");
check(!!d && new Set(d.findings.map((f) => f.bucket)).size === 5, "findings cover all five source kinds");
check(!!d && d.findings.every((f) => f.sourceIds.every((id) => d.sources.some((s) => s.id === id))), "every finding cites a real source id");

const b = input.brief;
check(!!b && b.winners.length > 0 && b.assumptions.length > 0 && b.painPoints.length > 0, "brief answers the four questions");
check(!!b && b.assumptions.every((a) => a.ifWrong), "each assumption says what happens if it's wrong");
check(!!b && b.hypotheses.length >= 3 && b.hypotheses.length <= 5, "3 to 5 hypotheses");
check(!!b && b.hypotheses.every((h) => h.steelman && h.failsWhen && h.test.question), "each hypothesis is steelmanned, shows where it fails, and has a survey question");

const v = verdict;
check(!!v && v.hypotheses.length === b?.hypotheses.length, "results step returned a verdict per hypothesis");
check(!!v && v.hypotheses.map((h) => h.verdict).join(",") === "supported,mixed,supported,not_supported", `verdicts: ${v?.hypotheses.map((h) => h.verdict).join(", ")}`);
check(!!v && v.surprises.length > 0 && v.nextMoves.length > 0, "surprises and next moves present");

check(/DRAFT/.test(buildPrompt("design", input)) && /Do not publish/.test(buildPrompt("design", input)), "survey design stays a draft");
check(/QUOTE ONLY/.test(buildPrompt("real", input)) && /Do NOT confirm/.test(buildPrompt("real", input)), "real-people step is quote only");
check(/four questions/.test(buildPrompt("hypotheses", input)) && /Steelman|steelman/.test(buildPrompt("hypotheses", input)), "hypotheses prompt asks the four questions and a steelman");

// The verdict label comes from the numbers and the bar set before the survey, not from the agent.
check(decideVerdict(50, 50) === "supported" && decideVerdict(41, 50) === "mixed" && decideVerdict(39, 50) === "not_supported", "verdict thresholds");
const sneaky = "```json\n" + JSON.stringify({ hypotheses: [{ id: "h1", peopleScore: 20, verdict: "supported", deskConfidence: 99 }] }) + "\n```";
const re = extractVerdict(sneaky, { target: "x", audience: "y", plan: b!.hypotheses });
check(re?.hypotheses[0].verdict === "not_supported" && re?.hypotheses[0].deskConfidence === b!.hypotheses[0].deskConfidence, "agent can't override the verdict or desk confidence");
check(extractJson("no json here") === undefined && parseDeskFindings("nothing", SAMPLE) === undefined, "reply without JSON gives no result");

let threw = false;
try {
  await runStep("design", { ...SAMPLE });
} catch {
  threw = true;
}
check(threw, "survey design needs the desk research and hypotheses first");

threw = false;
try {
  await runStep("desk", { ...SAMPLE, target: " " });
} catch {
  threw = true;
}
check(threw, "desk research needs a company or industry");

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
