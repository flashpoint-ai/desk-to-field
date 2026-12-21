# Desk to Field

**Live demo:** [desk-to-field.vercel.app](https://desk-to-field.vercel.app) (demo mode, made-up data, no spend)

<!-- tagline:start (edit docs/tagline.md in flashpoint-ai/mcp-examples) -->
**[Flashpoint MCP](https://docs.flashpoint.ai):** Run surveys and real or synthetic respondent panels from any AI agent, with pay-per-call USDC.

```bash
claude mcp add --transport http flashpoint https://api.flashpoint.ai/mcp
```
<!-- tagline:end -->

**Desk research tells you what might be true. Real people tell you what is.** Enter a company or an industry. Claude reads the public web the way a good analyst would, works out which beliefs are worth testing, and then a survey on the [Flashpoint MCP](https://docs.flashpoint.ai) checks each one with people who match your audience.

**Useful on its own:** with just a Claude API key it does the desk research and hands you the hypotheses, with no Flashpoint cost. The survey step is an optional add-on when you want real people to check the answers.

It opens in **demo mode**: a made-up market, no keys, no wallet, no network calls, no spend. You can deploy it and click through the whole flow in about a minute.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fflashpoint-ai%2Fdesk-to-field&project-name=desk-to-field&repository-name=desk-to-field)

> The demo researches "home coffee subscriptions" with four invented brands (Ridgeline Roast Club, Kettlebird, Morrow Beans, Steadybrew). Every company, source, quote and number in demo mode is made up.

![After the field test: how many held up, who called it, and desk research vs people on each card](docs/screenshot-verdict.png)

---

## What it does

**1. Desk research (Claude + web search).** First it picks the competitors that matter, by **keyword overlap**: it reads 8 to 15 candidate home pages, pulls their keywords (title, description, headings, body), and keeps the ones that share the most keywords with your site (company mode) or with the market as a whole (industry mode). In company mode it also lists **keyword gaps**: terms most of your competitors use that you don't. No SEO tool or key needed.

It also pulls recent **Reddit, TikTok and YouTube** posts through [Monid's Free Social API](https://monid.ai/lp/free-social-api) (free key, no platform keys). Then Claude searches and reads:

- competitor websites, pricing pages and docs
- earnings calls and investor letters of the public players
- customer reviews (G2, Capterra, Trustpilot, app stores, whichever fit)
- Reddit and forum threads where customers complain or explain why they quit
- the social posts above, treated as anecdotes, not proof

Every finding cites its sources.

**2. The four questions.** From those findings Claude answers:

1. What do the winners understand about customers that competitors miss?
2. What assumptions does the whole industry take for granted?
3. What happens if those assumptions are wrong?
4. Which pain points come up again and again but are poorly solved?

Then it picks 3 to 5 hypotheses worth testing, **steelmans** each one, shows **where it fails**, rates how sure the desk research is, and writes one survey question per hypothesis with the bar it must clear.

![A card per hypothesis where you make your call before people answer](docs/screenshot-hypotheses.png)

**3. Make your call.** Before anyone answers, guess whether most people will back each hypothesis.

**4. The field test (Flashpoint).** Flashpoint drafts one neutral survey that tests every hypothesis, runs it with synthetic people for a fast early read, and returns a verdict per hypothesis: **supported**, **mixed** or **not supported**. Each card flips to show desk research vs people, and a scoreboard shows how many the desk research called right, and how many you did. Then it quotes the cost of running the same survey with real people.

The app decides each verdict from the numbers and the bar set *before* the survey ran (`lib/verdict.ts`), so the label can't drift from the data, and you can see where the desk research was overconfident.

## Deploy in one click

1. Click **Deploy with Vercel** above.
2. Pick a name and click **Deploy**. You don't need to set any variables.
3. Open your new URL, click **Research**, make your call on each hypothesis, then click **Test with people**.


## Run it on your computer

You need Node.js 20 or newer.

```bash
git clone https://github.com/flashpoint-ai/desk-to-field.git
cd desk-to-field
npm install
npm run dev
```

Open http://localhost:3000 and click **Research**.

Check the whole flow from the command line (demo mode, no spend):

```bash
npm test
```

Or run it as a tool your own agent can call. It prints JSON:

```bash
npm run research -- "meal kit delivery" --audience "US adults 25 to 45 who cook at home 3+ nights a week"
npm run research -- "Acme Coffee" --company --field   # also runs the survey and returns the verdict
npm run research -- "Acme Coffee" --company --site acme.com --competitors "rival1.com,rival2.com,rival3.com"   # score your own list
```

To check just the free Reddit, TikTok and YouTube pull (needs `MONID_API_KEY` in `.env.local`; no Claude or Flashpoint calls):

```bash
npm run social -- "meal kit delivery"
```

Without `--field` it stops after the hypotheses and makes no Flashpoint calls. It never asks for a real-panel quote.

## How each step works

| Step | What happens | Runs on | Live cost |
| --- | --- | --- | --- |
| 1a. Pick competitors | Reads candidate home pages and keeps the ones with the most keyword overlap. Lists keyword gaps. | Plain `fetch` (candidates from a short Claude search, or your list) | Free (a few Claude searches if it finds candidates) |
| 1b. Social posts | Reddit, TikTok and YouTube search, one call per platform | [Monid Free Social API](https://monid.ai/lp/free-social-api) | Free (counts toward Monid's daily free limit) |
| 1c. Desk research | Searches and reads competitor sites, pricing, docs, earnings coverage, reviews and forums. Cited findings as JSON. | Claude API, `web_search` + `web_fetch` | Claude API usage |
| 2. Find the hypotheses | The four questions, then 3 to 5 steelmanned hypotheses with where each fails | Claude API | Claude API usage |
| 3. Draft the survey | One neutral question per hypothesis, randomized, plus an open question. Draft only. | Flashpoint `tool_survey` | 0.50 USDC |
| 4. Early read | AI personas matching your audience take the survey in minutes | Flashpoint `panel` | up to 0.60 USDC |
| 5. Verdict | People's score per hypothesis, quotes, group differences, surprises, next moves | Flashpoint `tool_survey` | 0.50 USDC |
| 6. Confirm with real people | Quote to field the same survey with real people. Quote only. | Flashpoint `tool_survey` | 0.50 USDC |

About **2.10 USDC** in Flashpoint calls for a full live run, before any real-panel spend. Flashpoint prices are the public per-call prices for wallet agents in [llms.txt](https://flashpoint.ai/llms.txt). Claude API usage (tokens plus web searches) is billed to your own Claude account; see [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing). `MAX_WEB_SEARCHES` caps how much the desk research reads.

Every prompt the app sends is shown under **For developers** at the bottom of the page, so you can copy them into your own agent.

## Environment variables

None are needed for demo mode. See `.env.example` for the full list. The two halves go live separately, so you can try real desk research while the surveys stay in demo mode.

| Variable | What it does |
| --- | --- |
| `RESEARCH_MODE` | `mock` (default) or `live` for real desk research with Claude |
| `ANTHROPIC_API_KEY` | Research live mode only. Your Claude API key. |
| `CLAUDE_MODEL`, `CLAUDE_EFFORT`, `MAX_WEB_SEARCHES` | Optional. Defaults `claude-opus-5-5`, `high`, 15. |
| `MONID_API_KEY` | Optional. Free key from [Monid](https://monid.ai/lp/free-social-api) for Reddit, TikTok and YouTube posts. Without it, Claude's own web search still covers Reddit and forums. |
| `SOCIAL_MODE` | `auto` (default: demo posts in demo mode, live when `MONID_API_KEY` is set) or `off` |
| `PICK_COMPETITORS`, `COMPETITORS_PICK`, `CANDIDATE_SEARCHES` | Keyword-overlap picking: `on`/`off` (default `on`), how many to keep (5), Claude searches to find candidates (4) |
| `FLASHPOINT_MODE` | `mock` (default) or `live` for real Flashpoint surveys |
| `WALLET_PRIVATE_KEY` | Flashpoint live mode only. A test wallet with a little USDC on Base. |
| `MAX_USDC_PER_CALL`, `MAX_USDC_PER_SESSION` | Spend caps for Flashpoint live mode. Defaults 1 and 5. |
| `FEED_*` | Turn on the live JSON feed (see below). |

## Go live safely

1. **Desk research:** add `RESEARCH_MODE` = `live` and `ANTHROPIC_API_KEY` (mark it sensitive) in Vercel under **Settings > Environment Variables**. Redeploy. Try it on your own company or industry with the surveys still in demo mode.
2. **Surveys:** create a fresh wallet just for this app with a small amount of USDC on Base. Add `FLASHPOINT_MODE` = `live`, `WALLET_PRIVATE_KEY` (sensitive) and the two spend caps. Redeploy.

The app signs in to Flashpoint with the wallet and pays per call with [x402](https://docs.flashpoint.ai/authentication). It stops when a cap is reached. It never confirms a quote or recruits real people for you: that needs your go-ahead inside Flashpoint.

**Protect a live deployment.** Anyone who can open the URL can spend from your wallet and your Claude account up to your caps. Turn on Vercel's Deployment Protection, or keep live mode on your own computer.

Desk research runs can take a few minutes. On Vercel's Hobby plan a function can time out first; run long research from your computer (`npm run research`) or on a plan with longer function limits.

## Make it yours

- **Your topic:** type any company or industry in the app, or change the defaults in `data/sample.ts`.
- **Your sources:** add or drop source kinds in `DESK_SYSTEM` in `lib/study.ts`, for example patent filings or job posts.
- **Stricter verdicts:** change the thresholds in `decideVerdict` in `lib/verdict.ts`.
- **Your look:** CSS variables are at the top of `app/globals.css`.

## The JSON feed

| Endpoint | Returns |
| --- | --- |
| `GET /api/feed` | The latest field verdict as JSON. Shape: `lib/verdict.ts`. |
| `POST /api/study/<step>` | Runs one step (`desk`, `hypotheses`, `design`, `synthetic`, `results`, `real`). The `desk` step also takes optional `targetUrl` and `candidates: [{ name, url }]`. |

In live mode, call the feed with `Authorization: Bearer <FEED_TOKEN>`, and set `FEED_SURVEY_ID`, `FEED_CONVERSATION_ID` and `FEED_HYPOTHESES_JSON` from a finished run. Each call is a paid `tool_survey` read.

## Project layout

```
app/
  page.tsx            the research board: search, phases, flow
  board.tsx           sources feed, findings, four questions, hypothesis cards, scoreboard
  api/study/[step]/   runs one step of the flow
  api/feed/           the verdict as JSON
lib/
  claude.ts           desk research on the Claude API with web search (or demo answers)
  competitors.ts      pick competitors by keyword overlap, and keyword gaps
  social.ts           Reddit, TikTok and YouTube posts via Monid's free endpoints
  flashpoint.ts       MCP client: mock mode, or live with wallet sign-in + x402 and spend caps
  study.ts            the prompt for each step
  research.ts         desk findings and hypothesis JSON shapes and parsers
  verdict.ts          verdict JSON shape and the supported / mixed / not supported rule
  mock.ts, mock-research.ts   demo answers (made-up market)
data/sample.ts        the demo input
scripts/
  self-test.ts        runs the full flow in demo mode (npm test)
  research.ts         the flow as a JSON command (npm run research)
```

## Known gaps

- The Flashpoint `panel` arguments (`action: "synth_create_and_run"`, `name`, `num_respondents`, `research_objective`, `survey_id`; the action was called `synth_create_and_run` before Dec 2026) come from the docs, not a live run yet. Check the MCP's `tools/list` before your first live run.
- Desk research is only as good as what's public. Private companies and niche B2B markets have thinner sources, and Claude will say so in the findings.
- Keyword overlap reads home pages only. Sites that block bots or render everything in JavaScript show as "n/a" and aren't scored.
- Monid's free tier has hourly and daily limits (see their page). When a platform fails or hits the limit, the run carries on without it and says so.
- Synthetic people are an early read, not proof. Confirm what matters with real people (step 6).

Issues and pull requests are welcome.

## License

[MIT](LICENSE)

## More examples

This app is one of the [Flashpoint MCP examples](https://github.com/flashpoint-ai/mcp-examples). See that repo for the full list and the guide to using the Flashpoint MCP.
