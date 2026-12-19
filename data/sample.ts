// The demo input. The demo research is about a made-up market: every company,
// review, quote and number in demo mode is invented. Swap in your own.

export type ResearchInput = {
  /** A company ("Acme Coffee") or an industry ("home coffee subscriptions"). */
  target: string;
  kind: "industry" | "company";
  /** Where to look, for example "United States". */
  market: string;
  /** Who the surveys should reach. Used to design and target the field test. */
  audience: string;
  /** Optional: what you already believe or want to find out. */
  focus?: string;
};

export const SAMPLE: ResearchInput = {
  target: "Home coffee subscriptions",
  kind: "industry",
  market: "United States",
  audience: "US adults 25 to 54 who make coffee at home at least 4 days a week",
  focus: "Why do so many people cancel in the first three months?",
};
