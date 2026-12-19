// Thin client for the Flashpoint MCP server (https://api.flashpoint.ai/mcp).
//
// Live mode signs in with a wallet (EIP-191), then pays for each tool call
// with x402 (USDC on Base). Mock mode returns canned answers so you can demo
// and develop without a wallet or any spend.
//
// Docs: https://docs.flashpoint.ai/authentication and https://flashpoint.ai/llms.txt

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { mockCallTool } from "./mock";

export type ToolResult = {
  /** Plain text the agent replied with. */
  text: string;
  /** Parsed JSON if the tool returned any. */
  data?: Record<string, unknown>;
  conversationId?: string;
  surveyId?: string;
  /** USDC spent on this call (0 in mock mode). */
  costUsdc: number;
};

export interface FlashpointClient {
  mode: "mock" | "live";
  callTool(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  spentUsdc(): number;
}

// Public per-call prices for wallet agents (USDC), from flashpoint.ai/llms.txt.
export const TOOL_PRICES: Record<string, number> = {
  chat: 0.01,
  demographics: 0.05,
  presentation: 0.25,
  tool_survey: 0.5,
  tool_qual: 0.5,
  panel: 0.6,
};

const env = (k: string, fallback = "") => process.env[k]?.trim() || fallback;

export function getMode(): "mock" | "live" {
  return env("FLASHPOINT_MODE", "mock") === "live" ? "live" : "mock";
}

let cached: FlashpointClient | null = null;

export async function getClient(): Promise<FlashpointClient> {
  if (cached) return cached;
  cached = getMode() === "live" ? await createLiveClient() : createMockClient();
  return cached;
}

// ---------- mock ----------

function createMockClient(): FlashpointClient {
  return {
    mode: "mock",
    async callTool(name, args) {
      const res = await mockCallTool(name, args);
      return { ...res, costUsdc: 0 };
    },
    spentUsdc: () => 0,
  };
}

// ---------- live ----------

async function createLiveClient(): Promise<FlashpointClient> {
  const key = env("WALLET_PRIVATE_KEY");
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error(
      "FLASHPOINT_MODE=live needs WALLET_PRIVATE_KEY (0x followed by 64 hex characters) in .env.local or your Vercel project settings.",
    );
  }

  // Loaded lazily so mock mode never touches wallet code.
  const { privateKeyToAccount } = await import("viem/accounts");
  const { wrapFetchWithPayment, x402Client } = await import("@x402/fetch");
  const { ExactEvmScheme } = await import("@x402/evm");
  const { ExactEvmSchemeV1 } = await import("@x402/evm/v1");

  const account = privateKeyToAccount(key as `0x${string}`);
  const mcpUrl = env("FLASHPOINT_MCP_URL", "https://api.flashpoint.ai/mcp");
  const apiBase = env("FLASHPOINT_API_BASE", new URL(mcpUrl).origin);
  const maxPerCall = Number(env("MAX_USDC_PER_CALL", "1"));
  const maxPerSession = Number(env("MAX_USDC_PER_SESSION", "5"));

  let spent = 0;
  let lastPayment = 0;

  // x402 client: supports protocol v2 and v1 on Base, with two spend guards.
  const payer = new x402Client()
    .register("eip155:8453", new ExactEvmScheme(account))
    .registerV1("base", new ExactEvmSchemeV1(account))
    .setSpendControls({ maxAmountPerPayment: `$${maxPerCall}` })
    .onBeforePaymentCreation(async ({ selectedRequirements }) => {
      const req = selectedRequirements as unknown as { amount?: string; maxAmountRequired?: string };
      const atomic = Number(req.amount ?? req.maxAmountRequired ?? 0);
      const usdc = atomic / 1_000_000; // USDC has 6 decimals
      if (spent + usdc > maxPerSession) {
        return {
          abort: true,
          reason: `Session budget reached: spent ${spent.toFixed(2)} of ${maxPerSession} USDC. Raise MAX_USDC_PER_SESSION to continue.`,
        };
      }
      lastPayment = usdc;
    })
    .onAfterPaymentCreation(async () => {
      spent += lastPayment;
    });

  const paidFetch = wrapFetchWithPayment(fetch, payer);

  // Wallet sign-in: challenge -> personal_sign -> JWT (valid 1 hour).
  let token = "";
  let tokenExpires = 0;
  async function getToken(): Promise<string> {
    if (token && Date.now() < tokenExpires - 60_000) return token;
    const ch = await fetch(`${apiBase}/auth/wallet/challenge`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address: account.address }),
    });
    if (!ch.ok) throw new Error(`Wallet challenge failed: HTTP ${ch.status} ${await ch.text()}`);
    const { nonce, message_to_sign } = (await ch.json()) as { nonce: string; message_to_sign: string };
    const signature = await account.signMessage({ message: message_to_sign });
    const tk = await fetch(`${apiBase}/auth/wallet/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address: account.address, nonce, signature }),
    });
    if (!tk.ok) throw new Error(`Wallet token exchange failed: HTTP ${tk.status} ${await tk.text()}`);
    const body = (await tk.json()) as Record<string, unknown>;
    token = String(body.token ?? body.access_token ?? body.jwt ?? "");
    if (!token) throw new Error("Wallet token exchange returned no token.");
    const expiresIn = Number(body.expires_in ?? 3600);
    tokenExpires = Date.now() + expiresIn * 1000;
    return token;
  }

  async function connect(): Promise<Client> {
    const jwt = await getToken();
    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
      fetch: paidFetch,
      requestInit: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const client = new Client({ name: "desk-to-field", version: "0.1.0" });
    await client.connect(transport);
    return client;
  }

  return {
    mode: "live",
    spentUsdc: () => spent,
    async callTool(name, args) {
      const before = spent;
      const client = await connect();
      try {
        const res = await client.callTool({ name, arguments: args }, undefined, {
          // Survey agent calls can run up to 600 seconds and stream progress.
          timeout: 600_000,
          resetTimeoutOnProgress: true,
        });
        const parsed = parseToolResult(res as { content?: unknown; structuredContent?: unknown; isError?: boolean });
        if ((res as { isError?: boolean }).isError) throw new Error(parsed.text || `Tool ${name} returned an error.`);
        return { ...parsed, costUsdc: Number((spent - before).toFixed(4)) };
      } finally {
        await client.close().catch(() => {});
      }
    },
  };
}

// ---------- parsing ----------

export function parseToolResult(res: { content?: unknown; structuredContent?: unknown }): Omit<ToolResult, "costUsdc"> {
  const blocks = Array.isArray(res.content) ? (res.content as { type: string; text?: string }[]) : [];
  const rawText = blocks
    .filter((b) => b.type === "text" && b.text)
    .map((b) => b.text)
    .join("\n");

  let data: Record<string, unknown> | undefined =
    res.structuredContent && typeof res.structuredContent === "object"
      ? (res.structuredContent as Record<string, unknown>)
      : undefined;
  if (!data) {
    try {
      const j = JSON.parse(rawText);
      if (j && typeof j === "object") data = j as Record<string, unknown>;
    } catch {
      /* plain text reply */
    }
  }

  const pick = (keys: string[]): string | undefined => {
    for (const k of keys) {
      const v = findKey(data, k);
      if (typeof v === "string" && v) return v;
    }
    for (const k of keys) {
      const m = rawText.match(new RegExp(`${k}["'\\s:=]+([A-Za-z0-9_-]{6,})`));
      if (m) return m[1];
    }
    return undefined;
  };

  const text =
    (typeof findKey(data, "reply") === "string" && (findKey(data, "reply") as string)) ||
    (typeof findKey(data, "summary") === "string" && (findKey(data, "summary") as string)) ||
    (typeof findKey(data, "message") === "string" && (findKey(data, "message") as string)) ||
    rawText;

  return {
    text,
    data,
    conversationId: pick(["conversation_id", "conversationId"]),
    surveyId: pick(["survey_id", "surveyId"]),
  };
}

function findKey(obj: unknown, key: string, depth = 0): unknown {
  if (!obj || typeof obj !== "object" || depth > 4) return undefined;
  const rec = obj as Record<string, unknown>;
  if (key in rec) return rec[key];
  for (const v of Object.values(rec)) {
    const found = findKey(v, key, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}
