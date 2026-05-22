import { generateText, type LanguageModelUsage } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export type ClientConfig = {
  baseURL: string;
  apiKey: string;
  modelId: string;
  requestTimeoutMs: number;
  // Inject a custom fetch — used in Workers to route through a VPC/Mesh
  // service binding instead of going out to the public internet.
  fetch?: typeof fetch;
};

export type ChatResult = { text: string; usage: LanguageModelUsage };
export type ModelInfo = { id: string };

export type ApiClient = {
  chat(prompt: string): Promise<ChatResult>;
  listModels(): Promise<ModelInfo[]>;
};

export function createClient(config: ClientConfig): ApiClient {
  const baseURL = config.baseURL.replace(/\/$/, "");
  const httpFetch = config.fetch ?? fetch;

  const provider = createOpenAICompatible({
    name: "internal",
    baseURL,
    apiKey: config.apiKey,
    fetch: httpFetch,
  });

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
