/// <reference types="@cloudflare/workers-types" />
import { buildApp } from "./app";
import type { ClientConfig } from "./api";

export interface Env {
  OPENAI_API_KEY: string;
  OPENAI_BASE_URL: string;
  OPENAI_MODEL: string;
  AI_GATEWAY_BASE_URL?: string;
  PRIVATE_API?: Fetcher;
}

function configFromEnv(env: Env): ClientConfig {
  const baseURL = env.AI_GATEWAY_BASE_URL ?? env.OPENAI_BASE_URL;

  // Inferred type matches ClientConfig.fetch (the loose function shape).
  const boundFetch: ClientConfig["fetch"] = env.PRIVATE_API
    ? (input, init) => env.PRIVATE_API!.fetch(input as RequestInfo, init)
    : undefined;

  return {
    baseURL,
    apiKey: env.OPENAI_API_KEY,
    modelId: env.OPENAI_MODEL ?? "gpt-5.4",
    requestTimeoutMs: 15_000,
    fetch: boundFetch,
  };
}

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    // Build a fresh app per request — config might use per-request env.
    // Hono is cheap to construct; this is fine.
    const app = buildApp(() => configFromEnv(env));
    return app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
