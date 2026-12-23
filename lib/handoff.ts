// Your research can be real while Flashpoint is still in demo mode. Demo mode's survey answers are
// made up, so showing them next to real research would look like real people said it.
// Instead, the app hands you the survey prompt to run yourself.

export function handoffPrompt(brief: string): string {
  return [
    `Use the Flashpoint MCP (https://api.flashpoint.ai/mcp) for this.`,
    ``,
    brief,
    ``,
    `Then get me a price quote to ask real people. Don't confirm, pay for or recruit anything until I say yes.`,
  ].join("\n");
}
