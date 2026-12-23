// Runs the whole flow in demo mode and checks every step. No network, no spend.
//   npm test
process.env.FLASHPOINT_MODE = "mock";
process.env.RESEARCH_MODE = "mock";
process.env.MOCK_DELAY_MS = "0";

import { runStep, STEPS, buildPrompt, type StudyInput } from "../lib/study";
import { extractVerdict, decideVerdict, type FieldVerdict } from "../lib/verdict";
import { parseDeskFindings, extractJson } from "../lib/research";
import { getResearchMode } from "../lib/claude";
import { SAMPLE } from "../data/sample";
import { keywordsFromHtml, scoreOverlap, parseCandidates, mockPick } from "../lib/competitors";
import { normalize, socialPack, getSocialMode } from "../lib/social";
import { checkPanelArgs } from "../lib/mock";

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
check(!!d && new Set(d.findings.map((f) => f.bucket)).size === 6, "findings cover all six source kinds (incl. social)");
check(!!d && d.findings.every((f) => f.sourceIds.every((id) => d.sources.some((s) => s.id === id))), "every finding cites a real source id");

// Free social source (demo data in mock mode, no network).
check(d?.social?.mode === "mock" && d.social.posts === 5 && d.social.byPlatform.tiktok === 2, "social: demo posts from Reddit, TikTok and YouTube");
check(!!d && ["s101", "s103", "s105"].every((id) => d.sources.find((s) => s.id === id)?.kind === "social"), "social: cited posts are added to sources with kind social");
const redditLike = { data: { children: [{ kind: "t3", data: { title: "Why I quit", permalink: "/r/coffee/comments/abc", ups: 12, num_comments: 3, created_utc: 1765000000, author: "x" } }] } };
const n1 = normalize("reddit", redditLike);
check(n1.length === 1 && n1[0].url === "https://www.reddit.com/r/coffee/comments/abc" && n1[0].score === 12 && n1[0].comments === 3, "social: reads a Reddit listing");
const n2 = normalize("youtube", { items: [{ id: { videoId: "v1" }, snippet: { title: "t" }, title: "Review", statistics: { viewCount: "1,200" } }] });
check(n2[0]?.url === "https://www.youtube.com/watch?v=v1" && n2[0]?.score === 1200, "social: reads a YouTube result");
process.env.RESEARCH_MODE = "live";
check(getSocialMode() === "off", "social: off in live mode without MONID_API_KEY");
const off = await socialPack("x");
check(off.posts.length === 0 && off.calls === 0, "social: off mode makes no calls");
process.env.RESEARCH_MODE = "mock";

// Competitors by keyword overlap.
const p = d?.picking;
check(!!p && p.method === "market-core" && p.competitors.filter((c) => c.picked).length === 4, "competitors: 4 picked by market-core overlap");
check(!!p && !p.competitors.find((c) => c.name === "Bramble Tea Co")?.picked && !p.competitors.find((c) => c.name === "Peak Grinder Supply")?.picked, "competitors: tea shop and grinder store dropped");
check(!!p && p.competitors.find((c) => c.name === "Foxglove Coffee")?.overlap === null, "competitors: unreadable site is listed, not scored");
const kw = keywordsFromHtml(`<html><head><title>Fresh Coffee Subscription | Beans</title><meta name="description" content="Coffee subscription that ships when you run low"></head><body><h1>Coffee subscription</h1><script>var coffee=1</script><p>Privacy policy</p></body></html>`);
check(kw.includes("coffee subscription") && !kw.includes("privacy") && !kw.includes("var"), "competitors: keywords from title, meta and headings, not scripts or boilerplate");
const t = { name: "Me", url: "https://me.test", terms: ["coffee subscription", "whole bean", "coffee"], ok: true };
const sites = [
  { name: "A", url: "https://a.test", terms: ["coffee subscription", "whole bean", "coffee", "ship when low"], ok: true },
  { name: "B", url: "https://b.test", terms: ["coffee subscription", "coffee", "ship when low"], ok: true },
  { name: "C", url: "https://c.test", terms: ["tea", "matcha"], ok: true },
];
const tp = scoreOverlap({ sites, target: t, pick: 2 });
check(tp.method === "target" && tp.competitors[0].name === "A" && !tp.competitors.find((c) => c.name === "C")?.picked, "competitors: target mode ranks by overlap with the target");
check(tp.gaps.includes("ship when low"), "competitors: gap = keyword competitors use that the target doesn't");
check(parseCandidates('x ```json\n{"target":null,"candidates":[{"name":"A","url":"a.com"},{"name":"bad"}]}\n```').candidates.length === 1, "competitors: candidate parser drops bad rows");
const deskPrompt = buildPrompt("desk", input, { pick: mockPick(), social: { text: "- s101 [reddit] \"x\"", ids: ["s101"] } });
check(/keyword overlap/.test(deskPrompt) && /s101/.test(deskPrompt) && /anecdotes/.test(deskPrompt), "desk prompt includes picked competitors and social posts");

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


// Panel actions were renamed (create_and_run -> synth_create_and_run, Dec 2026).
let oldNameRejected = false;
try { checkPanelArgs({ action: "create_and_run", name: "x", num_respondents: 10, research_objective: "x" }); } catch { oldNameRejected = true; }
check(oldNameRejected, "panel rejects the old create_and_run action name");
let newNameOk = true;
try { checkPanelArgs({ action: "synth_create_and_run", name: "x", num_respondents: 10, research_objective: "x", survey_id: "s" }); } catch { newNameOk = false; }
check(newNameOk, "panel accepts synth_create_and_run");

// A pasted key turns the live step on locally, but not on a public Vercel URL.
const saved = { ...process.env };
const mode = (e: Record<string, string>) => {
  for (const k of ["RESEARCH_MODE", "ANTHROPIC_API_KEY", "VERCEL"]) delete process.env[k];
  Object.assign(process.env, e);
  return getResearchMode();
};
check(mode({}) === "mock", "no key: demo");
check(mode({ ANTHROPIC_API_KEY: "k" }) === "live", "a pasted key is enough on your computer");
check(mode({ ANTHROPIC_API_KEY: "k", VERCEL: "1" }) === "mock", "on Vercel a key alone stays in demo");
check(mode({ ANTHROPIC_API_KEY: "k", VERCEL: "1", RESEARCH_MODE: "live" }) === "live", "on Vercel RESEARCH_MODE=live opts in");
check(mode({ ANTHROPIC_API_KEY: "k", RESEARCH_MODE: "mock" }) === "mock", "RESEARCH_MODE=mock keeps the demo");
for (const k of ["RESEARCH_MODE", "ANTHROPIC_API_KEY", "VERCEL"]) delete process.env[k];
Object.assign(process.env, saved);

// Real research and no Flashpoint wallet: hand back the survey prompt, never made-up answers.
process.env.RESEARCH_MODE = "live";
for (const step of ["design", "synthetic", "results", "real"] as const) {
  const h = await runStep(step, { ...input });
  check(!!h.handoff && !h.verdict && h.costUsdc === 0, `${step}: survey prompt instead of made-up answers`);
}
process.env.RESEARCH_MODE = "mock";

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
