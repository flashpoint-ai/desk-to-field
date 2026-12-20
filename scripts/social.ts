// Test the free social source on its own. Free: no Claude or Flashpoint calls.
//
//   npm run social -- "home coffee subscriptions"
//
// Reads MONID_API_KEY from .env.local (or your shell), forces the live Monid pull,
// prints how each platform's endpoint was found and the posts it returned.
// Uses 3 of Monid's free daily calls (one search per platform), plus the free discover/inspect lookups.

try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local; use the shell */
}
process.env.SOCIAL_MODE = "live";

const { socialPack, PLATFORMS } = await import("../lib/social");

if (!process.env.MONID_API_KEY?.trim()) {
  console.error("No MONID_API_KEY found. Add it to .env.local (free at https://monid.ai/lp/free-social-api).");
  process.exit(1);
}

const query = process.argv.slice(2).filter((a) => !a.startsWith("--")).join(" ") || "home coffee subscriptions";
console.error(`Searching ${PLATFORMS.join(", ")} for "${query}"...\n`);
const pack = await socialPack(query, { perPlatform: 5 });

for (const p of PLATFORMS) {
  const posts = pack.posts.filter((x) => x.platform === p);
  console.error(`${p}: ${posts.length} posts`);
  for (const x of posts) console.error(`  - ${x.title.slice(0, 90)}${x.score !== undefined ? ` (${x.score})` : ""}${x.url ? `\n    ${x.url}` : ""}`);
}
if (pack.notes.length) console.error(`\nNotes:\n  ${pack.notes.join("\n  ")}`);
console.log(JSON.stringify(pack, null, 2));
console.error(`\n${pack.posts.length} posts, ${pack.calls} free calls. No Claude or Flashpoint spend.`);
process.exit(pack.posts.length ? 0 : 1);
export {};
