import { NextResponse } from "next/server";
import { runStep } from "@/lib/study";
import { getMode } from "@/lib/flashpoint";
import { parseDeskFindings, parseBrief } from "@/lib/research";
import { mockDesk, mockBrief } from "@/lib/mock-research";
import { SAMPLE } from "@/data/sample";

// GET /api/feed: the latest field verdict as JSON, for a dashboard or another
// agent. Demo mode returns the demo verdict. Live mode costs about 0.50 USDC per
// call, so it needs FEED_TOKEN as a bearer token, the study's ids, and the
// hypotheses (FEED_HYPOTHESES_JSON, the "hypotheses" array from step 2).

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const live = getMode() === "live";
  if (live) {
    const token = process.env.FEED_TOKEN?.trim();
    if (!token) return NextResponse.json({ error: "Set FEED_TOKEN to enable the live feed." }, { status: 503 });
    if (req.headers.get("authorization") !== `Bearer ${token}`) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const surveyId = process.env.FEED_SURVEY_ID?.trim() || (live ? "" : "srv_demo_feed");
  const conversationId = process.env.FEED_CONVERSATION_ID?.trim() || (live ? "" : "conv_demo_feed");
  if (!surveyId || !conversationId) return NextResponse.json({ error: "Set FEED_SURVEY_ID and FEED_CONVERSATION_ID." }, { status: 503 });

  const desk = parseDeskFindings(mockDesk(), SAMPLE);
  let brief = parseBrief(mockBrief());
  if (live) {
    try {
      brief = parseBrief("```json\n" + JSON.stringify({ hypotheses: JSON.parse(process.env.FEED_HYPOTHESES_JSON ?? "[]") }) + "\n```");
    } catch {
      brief = undefined;
    }
    if (!brief) return NextResponse.json({ error: "Set FEED_HYPOTHESES_JSON to the hypotheses array from step 2." }, { status: 503 });
  }

  try {
    const target = process.env.FEED_TARGET?.trim() || SAMPLE.target;
    const audience = process.env.FEED_AUDIENCE?.trim() || SAMPLE.audience;
    const r = await runStep("results", { ...SAMPLE, target, audience, desk, brief, surveyId, conversationId });
    if (!r.verdict) return NextResponse.json({ error: "The agent reply had no verdict.", text: r.text }, { status: 502 });
    return NextResponse.json({ ...r.verdict, mode: r.mode, cost_usdc: r.costUsdc });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
