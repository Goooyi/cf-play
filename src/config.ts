import type { ClientConfig } from "./api";
import { makeHostScopedFetch } from "./proxy-fetch";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name} (see .env.example)`);
  return v;
}

export function loadConfigFromProcessEnv(): ClientConfig {
  const baseURL = required("OPENAI_BASE_URL");
  const proxyUrl = process.env.INTERNAL_PROXY_URL;

  // If INTERNAL_PROXY_URL is set, route ONLY the LLM API host through it.
  // Everything else (npm, telemetry, healthchecks) uses the default fetch.
  const customFetch = proxyUrl
    ? makeHostScopedFetch({
        proxiedHosts: [new URL(baseURL).hostname],
        proxyUrl,
      })
    : undefined;

  return {
    baseURL,
    apiKey: required("OPENAI_API_KEY"),
    modelId: process.env.OPENAI_MODEL ?? "gpt-5.4",
    requestTimeoutMs: 15_000,
    fetch: customFetch,
  };
}
