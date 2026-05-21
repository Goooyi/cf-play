import { generateText, type LanguageModelUsage } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { config } from "./config";

const provider = createOpenAICompatible({
  name: "internal",
  baseURL: config.baseURL,
  apiKey: config.apiKey,
});

export type ChatResult = { text: string; usage: LanguageModelUsage };

export async function chat(
  prompt: string,
  modelId: string = config.modelId,
): Promise<ChatResult> {
  const { text, usage } = await generateText({
    model: provider(modelId),
    prompt,
    abortSignal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  return { text, usage };
}

export type ModelInfo = { id: string };

export async function listModels(): Promise<ModelInfo[]> {
  const res = await fetch(`${config.baseURL}/models`, {
    headers: { Authorization: `Bearer ${config.apiKey}` },
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (!res.ok) {
    throw new Error(`GET /models failed: ${res.status} ${await res.text()}`);
  }
  const json = (await res.json()) as { data: ModelInfo[] };
  return json.data;
}
