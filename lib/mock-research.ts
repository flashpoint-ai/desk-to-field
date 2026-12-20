// Canned desk research about a made-up market, used when RESEARCH_MODE=mock.
// Every company, source, quote and number here is invented for the demo.

const DESK = {
  target: "Home coffee subscriptions",
  market: "United States",
  players: [
    { name: "Ridgeline Roast Club", position: "Premium single-origin, roasted to order, ships every 2 weeks", note: "Highest price per bag; brand built on freshness" },
    { name: "Kettlebird", position: "Low-price bundles of blends, monthly", note: "Heavy first-box discounts; most reviews mention cancelling" },
    { name: "Morrow Beans", position: "App-first, skip or pause any delivery in one tap", note: "Newest of the four; fastest-growing in app store rankings" },
    { name: "Steadybrew", position: "Pods and capsules on a fixed schedule", note: "Sells mostly through a machine bundle" },
  ],
  sources: [
    { id: "s1", kind: "site", title: "Ridgeline Roast Club home page (demo)", note: "\"Roasted the day it ships\" is the main promise" },
    { id: "s2", kind: "pricing", title: "Kettlebird pricing page (demo)", note: "50% off the first box, then $19.50 for two bags a month" },
    { id: "s3", kind: "docs", title: "Morrow Beans help center: pausing and skipping (demo)", note: "Skip, pause and 'ship when I'm low' button" },
    { id: "s4", kind: "earnings", title: "Steadybrew parent company Q3 earnings call coverage (demo)", note: "Management says subscribers who change their schedule in month one stay twice as long" },
    { id: "s5", kind: "reviews", title: "App store reviews, Morrow Beans and Kettlebird (demo, 1,200 read)", note: "Most common 1-star theme: too much coffee arriving" },
    { id: "s6", kind: "reviews", title: "Trust and review site pages for the four brands (demo)", note: "Freshness is praised, but 'every bag tastes different' shows up in low ratings" },
    { id: "s7", kind: "forum", title: "Coffee forum thread: 'Why I quit my subscription' (demo, 340 replies)", note: "Pile-up of bags and guilt about waste are the top reasons" },
    { id: "s8", kind: "forum", title: "Budget forum thread on cancelling subscriptions (demo)", note: "People cancel during a busy month and never restart" },
  ],
  findings: [
    { bucket: "competitors", headline: "Only one brand ships when you run low", point: "Three of four players sell on a fixed schedule. Only Morrow Beans lets people ship when they run low.", sourceIds: ["s1", "s2", "s3"] },
    { bucket: "pricing", headline: "Half-price first box, then $19.50", point: "Kettlebird's first box is half price, then jumps to $19.50. Reviews mention cancelling right after the discount ends.", sourceIds: ["s2", "s5"] },
    { bucket: "earnings", headline: "Early schedule changes double retention", point: "Steadybrew says subscribers who adjust their schedule in the first month stay about twice as long.", sourceIds: ["s4"] },
    { bucket: "reviews", headline: "\"Too much coffee\" beats price as top complaint", point: "\"Too much coffee\" is the top 1-star theme, ahead of price and shipping delays.", sourceIds: ["s5"] },
    { bucket: "reviews", headline: "Inconsistent taste hurts more than staleness", point: "Freshness gets praise, but inconsistent taste from bag to bag drags ratings down more.", sourceIds: ["s6"] },
    { bucket: "forums", headline: "Guilt over unopened bags leads to cancelling", point: "People describe guilt about unopened bags, then cancelling instead of skipping.", sourceIds: ["s7", "s8"] },
    { bucket: "forums", headline: "People forget to pause, then cancel", point: "Many say they meant to pause during a busy month, forgot, and cancelled when the next box arrived.", sourceIds: ["s8"] },
    { bucket: "social", headline: "\"Bag pile\" posts get the most engagement", point: "The most-shared posts about these brands show unopened bags piling up, not taste or price.", sourceIds: ["s101", "s103", "s105"] },
  ],
};

const BRIEF = {
  winners: [
    { insight: "People don't drink coffee on a calendar.", evidence: "The fastest-growing brand ships when people run low.", sourceIds: ["s3", "s4"] },
    { insight: "The first month decides who stays.", evidence: "Tuning the schedule early doubles how long people stay.", sourceIds: ["s4", "s7"] },
  ],
  assumptions: [
    { assumption: "Freshness is the reason people pay more.", ifWrong: "A cheaper brand with reliable taste takes their customers.", sourceIds: ["s1", "s6"] },
    { assumption: "A big first-box discount builds a loyal base.", ifWrong: "It buys one box, and growth looks better than it is.", sourceIds: ["s2", "s5"] },
    { assumption: "People want a new coffee every month.", ifWrong: "One disliked bag breaks the habit.", sourceIds: ["s6", "s7"] },
  ],
  painPoints: [
    { pain: "Bags pile up faster than people drink them.", howOften: "Top 1-star theme in app reviews and the top reason in the forum thread.", whyUnsolved: "Fixed schedules are easier to plan roasting and shipping around.", sourceIds: ["s5", "s7"] },
    { pain: "Taste changes from bag to bag.", howOften: "Common in low ratings for all four brands.", whyUnsolved: "Rotating origins is part of the pitch, so brands treat it as a feature.", sourceIds: ["s6"] },
    { pain: "Pausing is easy to forget, so people cancel instead.", howOften: "Repeated in both forum threads.", whyUnsolved: "Most apps only remind people after the box ships.", sourceIds: ["s8"] },
  ],
  hypotheses: [
    {
      id: "h1",
      short: "Pile-up, not price, drives cancels",
      claim: "Most people who cancel do it because coffee piles up, not because of the price.",
      steelman: "It's the top review complaint, it beats price in the forum thread, and it explains why discounts don't fix churn.",
      failsWhen: "Budget forums show price matters a lot for lower-income buyers. People may also say 'too much coffee' when they mean 'not worth it'.",
      deskConfidence: 70,
      test: { question: "If you've cancelled a coffee subscription, what was the main reason? (too much coffee piling up, price, didn't like the taste, other)", supportAt: 50 },
      sourceIds: ["s5", "s7", "s8"],
    },
    {
      id: "h2",
      short: "Reliable taste beats freshness",
      claim: "Most buyers care more about every bag tasting reliably good than about how recently it was roasted.",
      steelman: "Low ratings mention inconsistent taste more than staleness, even for the brand built on freshness.",
      failsWhen: "Reviewers are a vocal minority. Enthusiasts who pay the most may rank freshness first.",
      deskConfidence: 55,
      test: { question: "Which matters more to you in a coffee subscription: every bag tasting reliably good, or the coffee being roasted as recently as possible?", supportAt: 50 },
      sourceIds: ["s1", "s6"],
    },
    {
      id: "h3",
      short: "Ship-when-low keeps people longer",
      claim: "People would stay subscribed longer if coffee arrived when they're running low instead of on a fixed date.",
      steelman: "The fastest-growing brand does this, and a public company says schedule changes double retention.",
      failsWhen: "People say they want control but may not use it. Some like the ritual of a set delivery day.",
      deskConfidence: 65,
      test: { question: "How likely would you be to keep a coffee subscription that ships when you're running low, instead of on a fixed date? (5-point)", supportAt: 55 },
      sourceIds: ["s3", "s4"],
    },
    {
      id: "h4",
      short: "Variety keeps people subscribed",
      claim: "Trying a new coffee every month is a reason people stay subscribed.",
      steelman: "Every premium brand leads with discovery, and the reviews that praise it are glowing.",
      failsWhen: "One disliked bag breaks the habit. Inconsistent taste is a top complaint.",
      deskConfidence: 45,
      test: { question: "Would you rather get a new coffee each month, or the same coffee you already like?", supportAt: 45 },
      sourceIds: ["s6", "s7"],
    },
  ],
};

export function mockDesk(): string {
  return `Desk research on home coffee subscriptions in the United States (demo: a made-up market). Read 8 source groups and 5 social posts across the four main players.

The clearest signal: "too much coffee" beats price as the top complaint, and the one brand that ships when people run low is growing fastest.

\`\`\`json
${JSON.stringify(DESK, null, 2)}
\`\`\``;
}

export function mockBrief(): string {
  return `What winners understand: people don't drink on a calendar, and the first month decides whether they stay.
The assumption most worth testing: that freshness is why people pay more.
Four hypotheses to check with real people, each steelmanned with where it breaks.

\`\`\`json
${JSON.stringify(BRIEF, null, 2)}
\`\`\``;
}

/** The demo plan, for the mock field results and the self-test. */
export const DEMO_HYPOTHESES = BRIEF.hypotheses;
