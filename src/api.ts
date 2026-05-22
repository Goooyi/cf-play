import { generateText, type LanguageModelUsage } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export type ClientConfig = {
  baseURL: string;
  apiKey: string;
  modelId: string;
  requestTimeoutMs: number;
  // Inject a custom fetch — used in Workers to route through a VPC/Mesh
  // service binding, and in Bun to route through a hostname-scoped proxy.
  // Use a plain function signature (not `typeof fetch`) so both Workers'
  // `Fetcher.fetch` and our proxy wrapper satisfy it — `typeof fetch` adds
  // a `.preconnect` method that neither implementation provides.
  fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

export type ChatResult = { text: string; usage: LanguageModelUsage };
export type ModelInfo = { id: string };

export type ApiClient = {
  chat(prompt: string): Promise<ChatResult>;
  listModels(): Promise<ModelInfo[]>;
};

// Shared provider factory. Both createClient (single-shot calls) and the
// agent loop in src/agent.ts build their model from this. Keeps baseURL
// normalization and custom-fetch wiring in one place.
export function buildProvider(config: ClientConfig) {
  return createOpenAICompatible({
    name: "internal",
    baseURL: config.baseURL.replace(/\/$/, ""),
    apiKey: config.apiKey,
    // The SDK's `fetch` type is `typeof fetch` (includes `.preconnect`).
    // Our loose FetchFn omits that; the SDK never calls `.preconnect`, so
    // the cast is safe.
    fetch: (config.fetch ?? fetch) as typeof fetch,
  });
}

export function createClient(config: ClientConfig): ApiClient {
  const baseURL = config.baseURL.replace(/\/$/, "");
  const httpFetch = config.fetch ?? fetch;
  const provider = buildProvider(config);

  return {
    async chat(prompt) {
      const { text, usage } = await generateText({
        model: provider(config.modelId),
        prompt,
        abortSignal: AbortSignal.timeout(config.requestTimeoutMs),
      });
      return { text, usage };
    },

    async listModels() {
      const res = await httpFetch(`${baseURL}/models`, {
        headers: { Authorization: `Bearer ${config.apiKey}` },
        signal: AbortSignal.timeout(config.requestTimeoutMs),
      });
      if (!res.ok) {
        throw new Error(`GET /models failed: ${res.status} ${await res.text()}`);
      }
      const json = (await res.json()) as { data: ModelInfo[] };
      return json.data;
    },
  };
}
