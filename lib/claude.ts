// The desk research half: Claude reads the public web and reasons about it.
//
// Live mode calls the Claude API with the server-side web search and web fetch
// tools, so Claude finds and reads competitor sites, pricing pages, docs,
// earnings call coverage, review sites and forum threads on its own.
// Mock mode returns canned answers about a made-up market. No key, no spend.
//
// Docs: https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool

import Anthropic from "@anthropic-ai/sdk";
import { mockDesk, mockBrief } from "./mock-research";
import { mockCandidatesText } from "./competitors";

export type ClaudeResult = {
  text: string;
  /** Pages Claude's web searches returned, as a fallback source list. */
  searched: { title: string; url: string }[];
  searches: number;
  inputTokens: number;
  outputTokens: number;
  mode: "mock" | "live";
};

const env = (k: string, fallback = "") => process.env[k]?.trim() || fallback;

/**
 * RESEARCH_MODE wins if you set it. If you don't, a pasted key turns research on when
 * the app runs on your computer. A Vercel URL is public, so there you opt in with RESEARCH_MODE=live.
 */
export function getResearchMode(): "mock" | "live" {
  const mode = env("RESEARCH_MODE");
  if (mode) return mode === "live" ? "live" : "mock";
  return env("ANTHROPIC_API_KEY") && !process.env.VERCEL ? "live" : "mock";
}

export const CLAUDE_MODEL = () => env("CLAUDE_MODEL", "claude-opus-5-5");

export async function askClaude(opts: {
  kind: "desk" | "brief" | "candidates";
  system: string;
  prompt: string;
  /** Turn on web search and fetch (desk step only). */
  web: boolean;
  /** Override MAX_WEB_SEARCHES for this call. */
  maxSearches?: number;
  /** Override CLAUDE_EFFORT for this call. */
  effort?: "low" | "medium" | "high";
}): Promise<ClaudeResult> {
  if (getResearchMode() === "mock") {
    await new Promise((r) => setTimeout(r, Number(process.env.MOCK_DELAY_MS ?? 900)));
    return { text: opts.kind === "desk" ? mockDesk() : opts.kind === "candidates" ? mockCandidatesText() : mockBrief(), searched: [], searches: 0, inputTokens: 0, outputTokens: 0, mode: "mock" };
  }

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error("RESEARCH_MODE=live needs ANTHROPIC_API_KEY in .env.local or your Vercel project settings.");
  }

  const client = new Anthropic();
  const maxSearches = opts.maxSearches ?? Number(env("MAX_WEB_SEARCHES", "15"));
  const tools: Anthropic.Beta.Messages.BetaToolUnion[] = opts.web
    ? [
        { type: "web_search_20260318", name: "web_search", max_uses: maxSearches },
        { type: "web_fetch_20260318", name: "web_fetch", max_uses: maxSearches },
      ]
    : [];

  const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: opts.prompt }];
  const searched: ClaudeResult["searched"] = [];
  let text = "";
  let searches = 0;
  let inputTokens = 0;
  let outputTokens = 0;

  // A long search turn can pause; send it back so the server continues it.
  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream({
      model: CLAUDE_MODEL(),
      // If a safety classifier declines, the API retries on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 64000,
      thinking: { type: "adaptive" },
      output_config: { effort: opts.effort ?? (env("CLAUDE_EFFORT", "high") as "low" | "medium" | "high") },
      system: opts.system,
      tools,
      messages,
    });
    const msg = await stream.finalMessage();
    inputTokens += msg.usage.input_tokens;
    outputTokens += msg.usage.output_tokens;
    searches += msg.usage.server_tool_use?.web_search_requests ?? 0;

    for (const block of msg.content) {
      if (block.type === "text") text += block.text;
      if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) if (r.type === "web_search_result") searched.push({ title: r.title, url: r.url });
      }
    }

    if (msg.stop_reason === "refusal") throw new Error("Claude declined this request. Try rewording the company or industry.");
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content });
  }

  if (!text.trim()) throw new Error("Claude returned no text. Try again, or raise MAX_WEB_SEARCHES.");
  return { text, searched, searches, inputTokens, outputTokens, mode: "live" };
}
