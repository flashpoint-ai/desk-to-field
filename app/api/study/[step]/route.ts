import { NextResponse } from "next/server";
import { runStep, STEPS, type StudyInput, type Step } from "@/lib/study";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ step: string }> }) {
  const { step } = await ctx.params;
  if (!STEPS.includes(step as Step)) {
    return NextResponse.json({ error: `Unknown step "${step}".` }, { status: 404 });
  }
  try {
    const input = (await req.json()) as StudyInput;
    return NextResponse.json(await runStep(step as Step, input));
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
}
