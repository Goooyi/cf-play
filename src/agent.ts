import { generateText, tool, type CoreMessage } from "ai";
import { z } from "zod";
import { buildProvider, type ClientConfig } from "./api";

// A minimal agent: multi-turn LLM loop with two trivial tools. NO durable
// state, NO sandbox — the caller passes the conversation history in
// `messages` and receives an updated history back. This is deliberately
// runtime-agnostic so we can deploy it across all four options (CF Worker
// with Mesh/Tunnel, Bun VPS with Tunnel/direct) and confirm parity.
//
// When you later want persistence, you wrap THIS function inside a Durable
// Object (on Workers) or a database session (on Bun) — the agent logic
// itself does not change.

export type AgentInput = {
  messages: CoreMessage[];
};

export type AgentOutput = {
  finalText: string;
  messages: CoreMessage[];
  steps: number;
};

const SYSTEM_PROMPT =
  "You are a concise assistant. When a user asks for the current time or basic arithmetic, call the appropriate tool rather than guessing.";

export async function runAgent(
  config: ClientConfig,
  input: AgentInput,
): Promise<AgentOutput> {
  const provider = buildProvider(config);

  const result = await generateText({
    model: provider(config.modelId),
    system: SYSTEM_PROMPT,
    messages: input.messages,
    tools: {
      getCurrentTime: tool({
        description: "Return the current UTC time as an ISO 8601 string.",
        parameters: z.object({}),
        execute: async () => ({ time: new Date().toISOString() }),
      }),
      add: tool({
        description: "Add two numbers and return their sum.",
        parameters: z.object({
          a: z.number().describe("First addend"),
          b: z.number().describe("Second addend"),
        }),
        execute: async ({ a, b }) => ({ sum: a + b }),
      }),
    },
    // maxSteps lets the SDK auto-loop tool calls without us writing a
    // while-loop. 5 is plenty for these toy tools.
    maxSteps: 5,
    abortSignal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  return {
    finalText: result.text,
    messages: [...input.messages, ...result.response.messages],
    steps: result.steps.length,
  };
}
