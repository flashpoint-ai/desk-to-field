import { NextResponse } from "next/server";
import { getMode } from "@/lib/flashpoint";
import { getResearchMode, CLAUDE_MODEL } from "@/lib/claude";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    mode: getMode(),
    researchMode: getResearchMode(),
    model: CLAUDE_MODEL(),
    maxPerSession: Number(process.env.MAX_USDC_PER_SESSION ?? 5),
  });
}
