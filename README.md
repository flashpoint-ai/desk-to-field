# Desk to Field

**Find out what your market believes, then check it with real people.**

**[Try the live demo](https://desk-to-field.vercel.app)** (made-up data, no keys, no spend)

## The problem

You need to understand a market by Friday. You read twenty tabs of competitor pages, reviews and earnings calls, or ask an AI for a summary. Both sound confident. Neither tells you which parts are true for your customers, so the deck goes out with a guess dressed up as an insight.

## A better way

You start the meeting with cited findings, the three to five beliefs your plan depends on, and where each one could be wrong. The risky ones have already been put to people who match your audience, against a pass mark you set beforehand.

## How Desk to Field gets you there

1. **Claude reads the market.** Competitor sites, pricing pages, earnings calls, reviews and forums. Every finding has a source.
2. **You get 3 to 5 beliefs worth testing.** Each comes with its strongest case and where it could fail.
3. **You check them with people.** The app writes one neutral survey. AI personas take it first, as a dry run. Then you get a quote to ask real people. You approve it before anything is spent on them.

![Demo: research a market, make your call on each hypothesis, see the scores](docs/demo.gif)

*Demo mode, with a made-up market and AI-generated answers.*

## Example output

**From a real run.** On December 19, 2026 we ran it on home coffee subscriptions in the US. Claude read pricing pages, two earnings releases and review summaries, then picked four beliefs to test. We set a pass mark for each and ran the survey past AI personas. 117 answered:

| Belief | AI personas who backed it | Against the pass mark |
| --- | --- | --- |
| A reminder before each charge, with one-tap skip, makes people more willing to subscribe | 86% | Passed |
| A $3 price rise makes people switch to a cheaper coffee or buy less | 68% | Passed |
| People prefer a coffee they know over a new one | 59% | Too close to call |
| A meaningful share would pick pods over fresh beans | 32% | Too close to call |

**These are AI personas, not customers.** The run shows which questions work and what to ask first. It doesn't show what coffee drinkers think. It also flagged its own weak spot: the skip question describes the feature favorably, which may have pushed that score up. That's worth knowing before you pay to ask real people.

## Next steps

### What works now, and what needs a key

| | What you get | What you need |
| --- | --- | --- |
| **Now** | A demo with a made-up market, start to finish | Nothing |
| **Paste one key** | Cited research on your market, 3 to 5 hypotheses, and a survey ready to run | A [Claude API key](https://platform.claude.com) |
| **Ask people** | What people say about each hypothesis | A [Flashpoint](https://docs.flashpoint.ai) wallet with a little USDC, and `FLASHPOINT_MODE=live`. About 2.10 USDC a run. Real people cost extra, at a price you approve first |

A pasted key works on your own computer. On a public URL like Vercel you turn it on yourself, because anyone with the link could use it.

### Try it on your market

You need Node.js 20 or newer and a [Claude API key](https://platform.claude.com). Flashpoint isn't used here.

```bash
git clone https://github.com/flashpoint-ai/desk-to-field
cd desk-to-field && npm install

cp .env.example .env.local     # then paste your key after ANTHROPIC_API_KEY=
npm run research -- "meal kit delivery" --audience "US adults who cook at home 3+ nights a week"
```

Prefer to click? Run `npm run dev` and open http://localhost:3000.

The command prints the findings and hypotheses as JSON and saves the run in `runs/`. A run can take a few minutes. Claude usage is billed to your own account, and `MAX_WEB_SEARCHES` (default 15) limits how much the desk research searches.

To research one company against rivals you choose:

```bash
npm run research -- "Acme Coffee" --company --site acme.com --competitors "rival1.com,rival2.com"
```

### Ask real people

The full check costs about 2.10 USDC in Flashpoint calls. Real people cost extra, at a price you approve first. See [how the check works](#check-the-hypotheses-with-real-people).

<!-- tagline:start (edit docs/tagline.md in flashpoint-ai/mcp-examples) -->
**[Flashpoint MCP](https://docs.flashpoint.ai):** Survey real people from any AI agent, and pay per call in USDC.

```bash
claude mcp add --transport http flashpoint https://api.flashpoint.ai/mcp
```
<!-- tagline:end -->

### Deploy your own

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fflashpoint-ai%2Fdesk-to-field&project-name=desk-to-field&repository-name=desk-to-field)

It opens in demo mode with no settings. To go live, add these in Vercel under **Settings > Environment Variables** and redeploy. Each part turns on separately.

| Part | Variables |
| --- | --- |
| Research and hypotheses | `RESEARCH_MODE=live`, `ANTHROPIC_API_KEY` |
| Social posts | `MONID_API_KEY` |
| Field test | `FLASHPOINT_MODE=live`, `WALLET_PRIVATE_KEY` (a new wallet with a little USDC on Base) |

**Protect a live app.** Anyone with the URL can use your Claude account and spend from your wallet. Flashpoint spending stops at `MAX_USDC_PER_CALL` (default 1) and `MAX_USDC_PER_SESSION` (default 5). Turn on Vercel's Deployment Protection, or run live mode only on your computer.

Research can run longer than a Vercel Hobby function allows. If it times out, run it on your computer.

<details>
<summary><strong>All commands</strong></summary>

```bash
npm run dev                              # the app at http://localhost:3000
npm test                                 # the whole flow in demo mode, no spend
npm run research -- "meal kit delivery"  # findings and hypotheses
npm run research -- "Acme Coffee" --company --field
                                         # adds the survey and AI dry run (paid)
npm run social -- "meal kit delivery"    # only the Reddit, TikTok and YouTube posts
```

The commands and the app both read `.env.local`.

</details>

<details>
<summary><strong>Cost of each Flashpoint call</strong></summary>

| Call | Tool | USDC |
| --- | --- | --- |
| Draft the survey | `tool_survey` | 0.50 |
| AI dry run | `panel` | up to 0.60 |
| Score the hypotheses | `tool_survey` | 0.50 |
| Get a price for real people | `tool_survey` | 0.50 |

These are the public wallet prices in [llms.txt](https://flashpoint.ai/llms.txt).

</details>

<details>
<summary><strong>JSON feed</strong></summary>

| Endpoint | Returns |
| --- | --- |
| `GET /api/feed` | The latest verdict as JSON, in the shape in `lib/verdict.ts` |
| `POST /api/study/<step>` | Runs one step: `desk`, `hypotheses`, `design`, `synthetic`, `results` or `real` |

In live mode, call the feed with `Authorization: Bearer <FEED_TOKEN>`. Set `FEED_SURVEY_ID`, `FEED_CONVERSATION_ID` and `FEED_HYPOTHESES_JSON` from a finished run. Each call is a paid `tool_survey` read.

</details>

<details>
<summary><strong>Change how it works</strong></summary>

| To change | Edit |
| --- | --- |
| The demo topic | `data/sample.ts` |
| Which sources Claude looks for | `DESK_SYSTEM` in `lib/study.ts` |
| How strict the verdicts are | `decideVerdict` in `lib/verdict.ts` |
| Colors and type | the top of `app/globals.css` |
| Claude model, search limits and competitor picking | the variables in `.env.example` |

Every prompt is shown under **For developers** at the bottom of the app.

</details>

---

## What you get

| Part | What it does | What you need |
| --- | --- | --- |
| **1. Competitors** | Picks the rivals that share the most keywords with you or your market, and lists terms they use that you don't | A Claude API key, or your own list of rivals |
| **2. Desk research** | Reads the public web and cites a source for every finding | A Claude API key |
| **3. Hypotheses** | Picks 3 to 5 beliefs worth testing, argues for each one, and shows where it could fail | A Claude API key |
| **4. Field test** | Turns the hypotheses into one neutral survey, then gets you a quote to ask real people | [Flashpoint](https://docs.flashpoint.ai), paid and optional |

![A card for each hypothesis, where you make your call before anyone answers](docs/screenshot-hypotheses.png)

Before it picks the hypotheses, Claude answers four questions:

1. What do the winners understand about customers that competitors miss?
2. What does the whole industry take for granted?
3. What happens if those assumptions are wrong?
4. Which problems keep coming up and stay poorly solved?

You can also add recent Reddit, TikTok and YouTube posts with a free [Monid](https://monid.ai/lp/free-social-api) key, set as `MONID_API_KEY`.

## Check the hypotheses with real people

Claude can tell you what the market seems to believe. It can't tell you whether people agree. [Flashpoint](https://flashpoint.ai) is the verification layer for that step: it checks a decision, an assumption or an AI answer against real humans.

1. **Set the bar first.** Each hypothesis gets a pass mark before anyone answers, so a weak result can't be rounded up.
2. **Test the survey.** AI personas take it first. This is a dry run to catch bad questions, and its scores are not evidence about real people.
3. **Ask real people.** The app gets a price for the same survey with real people. It never confirms the price or recruits anyone. You approve that yourself in Flashpoint.

The scores shown in the app come from the AI dry run and are labeled synthetic. The full check costs about 2.10 USDC in Flashpoint calls. Real people cost extra, at the price you are quoted.

## Limits

- Desk research is only as good as what's public. Private companies and niche business markets have fewer sources.
- Competitor picking reads home pages only. Sites that block bots or need JavaScript aren't scored.
- The social posts use Monid's free tier, which has hourly and daily limits. If a platform fails, the run continues without it.
- The Flashpoint `panel` call follows the published docs and hasn't been confirmed in a live run yet.

## Contribute

[Open an issue](https://github.com/flashpoint-ai/desk-to-field/issues) with a market you'd like to see researched, or a finding that looks wrong. If the hypotheses are useful, star the repo so you can find it for your next project.

This is one of the [Flashpoint MCP examples](https://github.com/flashpoint-ai/mcp-examples).

[MIT License](LICENSE)
