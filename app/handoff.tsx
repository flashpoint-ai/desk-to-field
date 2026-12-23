"use client";

import { useState } from "react";

/** Shown when the research is real but Flashpoint isn't connected: the survey, ready to run elsewhere. */
export function Handoff({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="handoff">
      <p>
        <strong>Your survey is ready to ask real people.</strong> Copy it into an agent with the Flashpoint MCP. It drafts the survey and gets you a price, then waits for your OK. Those two calls cost about 1 USDC.
      </p>
      <button type="button" className="go people" onClick={() => navigator.clipboard?.writeText(prompt).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
        {copied ? "Copied" : "Copy the survey prompt"}
      </button>
      <details>
        <summary>Read it first</summary>
        <pre>{prompt}</pre>
      </details>
      <p className="hint">No made-up answers are shown here, because the rest of this page is real. To run the survey inside this app, set up a Flashpoint wallet (see the README).</p>
    </div>
  );
}
