// Free social source: Reddit, TikTok and YouTube through Monid's Free Social API.
//
// Monid (https://monid.ai, connector framework MIT at github.com/monid-ai/monid)
// runs a hosted API with free endpoints for Reddit, TikTok and YouTube search,
// posts, comments and transcripts. One free key, no platform keys. At the time of
// writing the free tier allows 50 calls an hour and 200 a day across the three,
// resetting at 00:00 UTC. Check https://monid.ai/lp/free-social-api for the
// current limits and terms. This file calls the HTTP API only; no Monid code is
// copied here.
//
//   SOCIAL_MODE=auto (default)  mock in demo mode, live when MONID_API_KEY is set, else off
//   SOCIAL_MODE=off             skip it; Claude's own web search still reads Reddit and forums
//
// The free endpoints are looked up with Monid's discover and inspect calls the first
// time they're used, so the app keeps working if Monid renames a parameter.

import { getResearchMode } from "./claude";

export type Platform = "reddit" | "tiktok" | "youtube";

export type SocialPost = {
  platform: Platform;
  title: string;
  url?: string;
  author?: string;
  /** Upvotes, likes or views, whichever the platform returns. */
  score?: number;
  comments?: number;
  date?: string;
  /** First ~280 characters of the post body, caption or description. */
  text?: string;
};

export type SocialPack = {
  mode: "mock" | "live" | "off";
  query: string;
  posts: SocialPost[];
  /** Free calls used for this pack. */
  calls: number;
  /** Platforms that failed or returned nothing, with why. */
  notes: string[];
};

const env = (k: string, fallback = "") => process.env[k]?.trim() || fallback;
const API = () => env("MONID_API_BASE", "https://api.monid.ai");
export const PLATFORMS: Platform[] = ["reddit", "tiktok", "youtube"];

export function getSocialMode(): SocialPack["mode"] {
  const m = env("SOCIAL_MODE", "auto");
  if (m === "off") return "off";
  if (m === "mock") return "mock";
  if (m === "live") return "live";
  if (getResearchMode() !== "live") return "mock";
  return env("MONID_API_KEY") ? "live" : "off";
}

async function monid<T>(path: string, body: unknown): Promise<T> {
  const key = env("MONID_API_KEY");
  if (!key) throw new Error("SOCIAL_MODE=live needs MONID_API_KEY (free at https://monid.ai/lp/free-social-api).");
  const res = await fetch(`${API()}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Number(env("SOCIAL_TIMEOUT_MS", "45000"))),
  }).catch((e: Error & { cause?: { code?: string; message?: string } }) => {
    throw new Error(`can't reach ${API()} (${e.cause?.code ?? e.cause?.message ?? e.message})`);
  });
  const data = (await res.json().catch(() => ({}))) as T & { code?: string; message?: string };
  // A run mirrors the provider's HTTP status but still returns a run object, so only treat Monid errors as errors.
  if (!res.ok && !(data && typeof data === "object" && "runId" in data)) {
    throw new Error(`Monid ${path} ${res.status}: ${data?.message ?? data?.code ?? "request failed"}`);
  }
  return data;
}

type Resolved = { provider: string; endpoint: string; where: "queryParams" | "body"; queryField: string; limitField?: string };
const cache = new Map<string, Resolved>();

const QUERY_NAMES = ["query", "q", "keyword", "keywords", "search", "searchQuery", "search_query", "term", "searchTerms"];
const LIMIT_NAMES = ["limit", "count", "max", "maxResults", "max_results", "maxItems", "num", "size"];

/** Find the free search endpoint for a platform and learn its parameter names. */
async function resolveSearch(p: Platform): Promise<Resolved> {
  const hit = cache.get(p);
  if (hit) return hit;
  const path = `/free/${p}/search`;
  const provider0 = env("MONID_FREE_PROVIDER");
  let provider = provider0;
  if (!provider) {
    const d = await monid<{ results?: { provider: string; endpoint: string }[] }>("/v1/discover", { query: `free ${p} search`, limit: 40, minScore: 0.01 });
    provider = d.results?.find((r) => r.endpoint === path)?.provider ?? "";
    if (!provider) throw new Error(`Monid discover did not list ${path}. Set MONID_FREE_PROVIDER if it moved.`);
  }
  const spec = await monid<{ input?: { queryParams?: JsonSchema; body?: JsonSchema } }>("/v1/inspect", { provider, endpoint: path });
  const where: Resolved["where"] = spec.input?.queryParams?.properties ? "queryParams" : "body";
  const props = Object.keys((where === "queryParams" ? spec.input?.queryParams : spec.input?.body)?.properties ?? {});
  const queryField = QUERY_NAMES.find((n) => props.includes(n)) ?? props.find((n) => /query|search|keyword/i.test(n)) ?? "query";
  const limitField = LIMIT_NAMES.find((n) => props.includes(n));
  const r: Resolved = { provider, endpoint: path, where, queryField, limitField };
  cache.set(p, r);
  return r;
}
type JsonSchema = { properties?: Record<string, unknown> };

/** Search one platform. Free: counts against the daily free limit, never the wallet. */
export async function searchPlatform(p: Platform, query: string, limit = 8): Promise<SocialPost[]> {
  const r = await resolveSearch(p);
  const params: Record<string, unknown> = { [r.queryField]: query, ...(r.limitField ? { [r.limitField]: limit } : {}) };
  const input = r.where === "queryParams" ? { queryParams: params } : params;
  const run = await monid<{ status?: string; output?: unknown; price?: { amount?: { value?: number } }; providerResponse?: { httpStatus?: number } }>("/v1/run", {
    provider: r.provider,
    endpoint: r.endpoint,
    input,
  });
  // Belt and braces: never use an endpoint that says it costs money.
  if ((run.price?.amount?.value ?? 0) > 0) throw new Error(`${r.endpoint} is no longer free; skipped.`);
  if (run.status && run.status !== "COMPLETED") throw new Error(`${p} search ${run.status.toLowerCase()}`);
  return normalize(p, run.output).slice(0, limit);
}

// ---- Turning unknown JSON into posts -------------------------------------------------
// Each platform shapes its results differently, and Monid relays them as-is.
// Find the biggest array of objects and read the usual field names from each item.

const pick = (o: Record<string, unknown>, names: string[]): unknown => {
  for (const n of names) {
    const parts = n.split(".");
    let v: unknown = o;
    for (const part of parts) v = v && typeof v === "object" ? (v as Record<string, unknown>)[part] : undefined;
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
};
const asNum = (v: unknown) => {
  const n = typeof v === "string" ? Number(v.replace(/[,\s]/g, "")) : Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const asStr = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : undefined);
const asDate = (v: unknown) => {
  if (typeof v === "number") return new Date(v < 1e12 ? v * 1000 : v).toISOString().slice(0, 10);
  const s = asStr(v);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString().slice(0, 10);
};

function biggestArray(v: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 4 || !v || typeof v !== "object") return [];
  if (Array.isArray(v)) {
    const objs = v.filter((x) => x && typeof x === "object" && !Array.isArray(x)) as Record<string, unknown>[];
    // Reddit listings wrap each post as { kind, data }.
    return objs.map((o) => (o.data && typeof o.data === "object" && !Array.isArray(o.data) ? (o.data as Record<string, unknown>) : o));
  }
  let best: Record<string, unknown>[] = [];
  for (const child of Object.values(v as Record<string, unknown>)) {
    const a = biggestArray(child, depth + 1);
    if (a.length > best.length) best = a;
  }
  return best;
}

const URL_BASE: Record<Platform, string> = { reddit: "https://www.reddit.com", tiktok: "https://www.tiktok.com", youtube: "https://www.youtube.com" };

export function normalize(p: Platform, output: unknown): SocialPost[] {
  return biggestArray(output)
    .map((o) => {
      let url = asStr(pick(o, ["url", "link", "permalink", "shareUrl", "share_url", "webVideoUrl", "videoUrl"]));
      if (url && url.startsWith("/")) url = URL_BASE[p] + url;
      if (!url && p === "youtube") {
        const id = asStr(pick(o, ["videoId", "video_id", "id.videoId", "id"]));
        if (id) url = `https://www.youtube.com/watch?v=${id}`;
      }
      const text = asStr(pick(o, ["selftext", "body", "text", "desc", "description", "caption", "snippet.description", "snippet"]));
      const title = asStr(pick(o, ["title", "snippet.title", "name", "headline"])) ?? text?.slice(0, 120) ?? "";
      return {
        platform: p,
        title,
        url,
        author: asStr(pick(o, ["author", "author.uniqueId", "author.name", "channelTitle", "snippet.channelTitle", "channel.name", "channelName", "username", "owner"])),
        score: asNum(pick(o, ["score", "ups", "upvotes", "diggCount", "likes", "likeCount", "stats.diggCount", "statistics.likeCount", "viewCount", "statistics.viewCount", "views", "playCount", "stats.playCount"])),
        comments: asNum(pick(o, ["num_comments", "numComments", "commentCount", "comments", "stats.commentCount", "statistics.commentCount"])),
        date: asDate(pick(o, ["created_utc", "createdAt", "created_at", "createTime", "publishedAt", "snippet.publishedAt", "published_at", "date", "uploadDate"])),
        text: text ? text.replace(/\s+/g, " ").slice(0, 280) : undefined,
      } satisfies SocialPost;
    })
    .filter((x) => x.title);
}

// ---- The pack ----------------------------------------------------------------------

/** One free search per platform, run side by side. A failed platform is noted, not fatal. */
export async function socialPack(query: string, opts: { perPlatform?: number } = {}): Promise<SocialPack> {
  const mode = getSocialMode();
  if (mode === "off") return { mode, query, posts: [], calls: 0, notes: ["Social source off (no MONID_API_KEY). Claude's web search still covers Reddit and forums."] };
  if (mode === "mock") return mockSocial(query);

  const per = Math.min(15, opts.perPlatform ?? Number(env("SOCIAL_PER_PLATFORM", "8")));
  const notes: string[] = [];
  let calls = 0;
  const results = await Promise.all(
    PLATFORMS.map(async (p) => {
      try {
        calls++;
        const posts = await searchPlatform(p, query, per);
        if (!posts.length) notes.push(`${p}: no results`);
        return posts;
      } catch (e) {
        notes.push(`${p}: ${e instanceof Error ? e.message : String(e)}`);
        return [];
      }
    }),
  );
  return { mode, query, posts: results.flat(), calls, notes };
}

/** The pack as plain text for Claude to read and cite. */
export function socialForPrompt(pack: SocialPack, firstId: number): { text: string; ids: string[] } {
  const ids: string[] = [];
  const lines = pack.posts.map((p, i) => {
    const id = `s${firstId + i}`;
    ids.push(id);
    const meta = [p.author && `by ${p.author}`, p.score !== undefined && `${p.score} ${p.platform === "reddit" ? "upvotes" : "likes/views"}`, p.comments !== undefined && `${p.comments} comments`, p.date]
      .filter(Boolean)
      .join(", ");
    return `- ${id} [${p.platform}] "${p.title}"${meta ? ` (${meta})` : ""}${p.url ? ` ${p.url}` : ""}${p.text && p.text !== p.title ? `\n  ${p.text}` : ""}`;
  });
  return { text: lines.join("\n"), ids };
}

// ---- Demo data ---------------------------------------------------------------------
// Invented posts about the made-up coffee market. No network.

export function mockSocial(query: string): SocialPack {
  const posts: SocialPost[] = [
    { platform: "reddit", title: "Cancelled my coffee sub because I had 6 unopened bags (demo)", author: "u/demo_brewer", score: 412, comments: 188, date: "2026-11-30", text: "Loved the coffee. Hated the guilt. The skip button only shows up after the box ships." },
    { platform: "reddit", title: "Is any subscription actually 'ship when I'm low'? (demo)", author: "u/demo_pourover", score: 97, comments: 64, date: "2026-12-04" },
    { platform: "tiktok", title: "My coffee subscription pile after 3 months #coffeetok (demo)", author: "@demo.mornings", score: 52000, comments: 830, date: "2026-12-02", text: "Stack of bags on the counter, captioned 'the subscription won'." },
    { platform: "tiktok", title: "Ranking 4 coffee subscriptions by taste consistency (demo)", author: "@demo.beanreview", score: 18400, comments: 412, date: "2026-11-21" },
    { platform: "youtube", title: "I tried 4 coffee subscriptions for 90 days. Only one kept me (demo)", author: "Demo Coffee Lab", score: 128000, comments: 2100, date: "2026-10-15", text: "Most of the video is about delivery timing, not taste." },
  ];
  return { mode: "mock", query, posts, calls: 0, notes: [] };
}
