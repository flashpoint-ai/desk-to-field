// Pick competitors by keyword overlap, the way SEO teams do, without a paid SEO tool.
//
// 1. Get 8 to 15 candidate sites (from you, or from a quick Claude web search).
// 2. Read each home page and pull its keywords from the title, meta description,
//    headings and body text. Plain fetch, no keys, no spend.
// 3. Score each candidate by how many of the reference keywords it shares:
//      company mode:  the target's own keywords
//      industry mode: the market core (keywords at least two candidates share)
// 4. Keep the top few for the desk research, and list keyword gaps: terms most
//    picked competitors use that the target doesn't (company mode).

export type SiteKeywords = { name: string; url: string; terms: string[]; ok: boolean; error?: string };

export type Candidate = { name: string; url: string };

export type ScoredCompetitor = {
  name: string;
  url: string;
  /** Share of the reference keywords this site also uses, 0 to 100. Null if the page couldn't be read. */
  overlap: number | null;
  /** Up to 6 keywords it shares with the reference set, strongest first. */
  shared: string[];
  picked: boolean;
};

export type CompetitorPick = {
  method: "target" | "market-core";
  /** The target's site, in company mode, if one was found. */
  target?: { name: string; url: string; terms: string[] };
  /** The keywords candidates were scored against (top 25). */
  reference: string[];
  competitors: ScoredCompetitor[];
  /** Company mode: keywords most picked competitors use that the target doesn't. */
  gaps: string[];
};

const STOP = new Set(
  `a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further get had has have having he her here hers him his how i if in into is it its just me more most my no nor not now of off on once only or other our ours out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with you your yours us new one two get got make made use using used via per like learn more read sign log login shop now home page menu cart search contact help faq blog terms privacy cookie cookies policy rights reserved copyright inc llc ltd co com www https http free best top today day days week year years account start started try see find view email let lets get gets every way ways need needs want wants just really much many well`.split(/\s+/),
);

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

const words = (s: string) =>
  decode(s)
    .toLowerCase()
    .replace(/[^a-z0-9' -]+/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));

/** Weighted unigrams and bigrams. Title and headings count more than body text. */
export function keywordsFromHtml(html: string, topN = 40): string[] {
  const grab = (re: RegExp) => [...html.matchAll(re)].map((m) => m[1] ?? "").join(" ");
  const noScript = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ");
  const parts: [string, number][] = [
    [grab(/<title[^>]*>([\s\S]*?)<\/title>/gi), 4],
    [grab(/<meta[^>]+(?:name|property)=["'](?:description|og:description|og:title|keywords)["'][^>]*content=["']([^"']*)["']/gi), 3],
    [grab(/<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["'](?:description|og:description|og:title|keywords)["']/gi), 3],
    [grab(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi).replace(/<[^>]+>/g, " "), 2],
    [noScript.replace(/<[^>]+>/g, " "), 1],
  ];
  const score = new Map<string, number>();
  for (const [text, w] of parts) {
    const ws = words(text);
    for (let i = 0; i < ws.length; i++) {
      score.set(ws[i], (score.get(ws[i]) ?? 0) + w);
      if (i + 1 < ws.length) {
        const bi = `${ws[i]} ${ws[i + 1]}`;
        score.set(bi, (score.get(bi) ?? 0) + w * 1.5);
      }
    }
  }
  return [...score.entries()]
    .filter(([t, s]) => s >= 2 || t.includes(" "))
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([t]) => t);
}

const normUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u.replace(/^\/+/, "")}`);

export async function readSite(c: Candidate): Promise<SiteKeywords> {
  const url = normUrl(c.url);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; desk-to-field/0.1)", Accept: "text/html" },
      redirect: "follow",
      signal: AbortSignal.timeout(Number(process.env.SITE_TIMEOUT_MS ?? 12000)),
    });
    if (!res.ok) return { name: c.name, url, terms: [], ok: false, error: `HTTP ${res.status}` };
    const html = (await res.text()).slice(0, 600_000);
    const terms = keywordsFromHtml(html);
    return { name: c.name, url, terms, ok: terms.length > 0, error: terms.length ? undefined : "no readable text" };
  } catch (e) {
    return { name: c.name, url, terms: [], ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Score sites against the reference keywords and keep the closest few. Pure: no network. */
export function scoreOverlap(opts: { sites: SiteKeywords[]; target?: SiteKeywords; seed?: string[]; pick?: number }): CompetitorPick {
  const pickN = opts.pick ?? 5;
  const readable = opts.sites.filter((s) => s.ok);
  const useTarget = !!opts.target?.ok;

  // Rank reference terms. Target mode: the target's own order. Market core: how many sites share a term.
  let reference: string[];
  if (useTarget) {
    reference = opts.target!.terms.slice(0, 30);
  } else {
    const count = new Map<string, number>();
    for (const s of readable) for (const t of new Set(s.terms)) count.set(t, (count.get(t) ?? 0) + 1);
    const minShare = readable.length >= 4 ? 2 : 1;
    reference = [...count.entries()]
      .filter(([, n]) => n >= minShare)
      .sort((a, b) => b[1] - a[1] || (b[0].includes(" ") ? 1 : 0) - (a[0].includes(" ") ? 1 : 0))
      .map(([t]) => t)
      .slice(0, 30);
    for (const s of opts.seed ?? []) for (const w of words(s)) if (!reference.includes(w)) reference.push(w);
  }
  const refSet = new Set(reference);
  // Earlier reference terms weigh more.
  const weight = (t: string) => {
    const i = reference.indexOf(t);
    return i < 0 ? 0 : 1 + (reference.length - i) / reference.length;
  };
  const total = reference.reduce((a, t) => a + weight(t), 0) || 1;

  const scored: ScoredCompetitor[] = opts.sites.map((s) => {
    if (!s.ok) return { name: s.name, url: s.url, overlap: null, shared: [], picked: false };
    const shared = s.terms.filter((t) => refSet.has(t)).sort((a, b) => weight(b) - weight(a));
    const w = shared.reduce((a, t) => a + weight(t), 0);
    return { name: s.name, url: s.url, overlap: Math.round((100 * w) / total), shared: shared.slice(0, 6), picked: false };
  });
  scored.sort((a, b) => (b.overlap ?? -1) - (a.overlap ?? -1));
  scored.filter((s) => (s.overlap ?? 0) > 0).slice(0, pickN).forEach((s) => (s.picked = true));

  // Gaps: terms at least half the picked competitors use that the target doesn't.
  let gaps: string[] = [];
  if (useTarget) {
    const picked = readable.filter((s) => scored.find((x) => x.url === s.url)?.picked);
    const mine = new Set(opts.target!.terms);
    const count = new Map<string, number>();
    for (const s of picked) for (const t of new Set(s.terms)) if (!mine.has(t)) count.set(t, (count.get(t) ?? 0) + 1);
    const need = Math.max(2, Math.ceil(picked.length / 2));
    gaps = [...count.entries()].filter(([, n]) => n >= need).sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 10);
  }

  return {
    method: useTarget ? "target" : "market-core",
    target: useTarget ? { name: opts.target!.name, url: opts.target!.url, terms: opts.target!.terms.slice(0, 15) } : undefined,
    reference: reference.slice(0, 25),
    competitors: scored,
    gaps,
  };
}

/** Read every candidate (and the target) side by side, then score. */
export async function pickCompetitors(opts: { candidates: Candidate[]; target?: Candidate; seed?: string[]; pick?: number }): Promise<CompetitorPick> {
  const seen = new Set<string>();
  const unique = opts.candidates.filter((c) => {
    const k = normUrl(c.url).replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "");
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const [target, ...sites] = await Promise.all([opts.target ? readSite(opts.target) : Promise.resolve(undefined), ...unique.slice(0, 15).map(readSite)]);
  return scoreOverlap({ sites, target, seed: opts.seed, pick: opts.pick });
}

/** The pick as plain text for the desk research prompt. */
export function pickForPrompt(p: CompetitorPick): string {
  const picked = p.competitors.filter((c) => c.picked);
  if (!picked.length) return "";
  return [
    `Competitors were chosen by keyword overlap with ${p.method === "target" ? "the target's own site" : "the market's core keywords"}. Study these first:`,
    ...picked.map((c) => `- ${c.name} (${c.url}): ${c.overlap}% overlap; shares ${c.shared.join(", ")}`),
    p.gaps.length ? `Keywords most of these competitors use that the target does not (possible gaps): ${p.gaps.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

// ---- Candidates ---------------------------------------------------------------------

export const CANDIDATES_SCHEMA = `{ "target": { "name": "string", "url": "https://..." } | null, "candidates": [{ "name": "string", "url": "https://home page" }] }`;

export function parseCandidates(text: string): { target?: Candidate; candidates: Candidate[] } {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const raw = blocks.at(-1) ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  try {
    const j = JSON.parse(raw) as { target?: Candidate | null; candidates?: Candidate[] };
    const ok = (c: unknown): c is Candidate => !!c && typeof (c as Candidate).name === "string" && typeof (c as Candidate).url === "string" && (c as Candidate).url.length > 3;
    return { target: ok(j.target) ? j.target : undefined, candidates: (j.candidates ?? []).filter(ok) };
  } catch {
    return { candidates: [] };
  }
}

/** Demo candidates and keywords for the made-up coffee market. No network. */
export function mockPick(): CompetitorPick {
  const site = (name: string, terms: string): SiteKeywords => ({ name, url: `https://example.com/${name.toLowerCase().replace(/\s+/g, "-")}`, terms: terms.split(", "), ok: true });
  const sites: SiteKeywords[] = [
    site("Ridgeline Roast Club", "coffee subscription, fresh roasted, single origin, roasted to order, whole bean, coffee delivery, ships every, specialty coffee, beans, coffee"),
    site("Kettlebird", "coffee subscription, coffee delivery, first box, blends, whole bean, ground coffee, monthly, beans, coffee, save"),
    site("Morrow Beans", "coffee subscription, skip or pause, ship when low, coffee delivery, app, beans, coffee"),
    site("Steadybrew", "coffee pods, capsules, coffee subscription, machine bundle, coffee delivery, coffee, auto ship"),
    site("Bramble Tea Co", "loose leaf tea, tea subscription, matcha, herbal, tea delivery, gift"),
    site("Peak Grinder Supply", "burr grinder, espresso machine, accessories, coffee, gear"),
    { name: "Foxglove Coffee", url: "https://example.com/foxglove-coffee", terms: [], ok: false, error: "HTTP 403" },
  ];
  return scoreOverlap({ sites, pick: 4 });
}

export function mockCandidatesText(): string {
  return "```json\n" + JSON.stringify({ target: null, candidates: mockPick().competitors.map((c) => ({ name: c.name, url: c.url })) }) + "\n```";
}
