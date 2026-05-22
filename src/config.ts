import type { ClientConfig } from "./api";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name} (see .env.example)`);
  return v;
}

export function loadConfigFromProcessEnv(): ClientConfig {
  return {
    baseURL: required("OPENAI_BASE_URL"),
    apiKey: required("OPENAI_API_KEY"),
    modelId: process.env.OPENAI_MODEL ?? "gpt-5.4",
    requestTimeoutMs: 15_000,
  };
}
