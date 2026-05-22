import { Hono } from "hono";
import { createClient, type ClientConfig } from "./api";

// buildApp takes a *function* that returns a config, not a config directly.
// Why a function? Because in a Cloudflare Worker, the config depends on
// `env` which is only available at request time. In Bun, the config is
// available at startup. The factory lets both styles fit the same shape.
export function buildApp(getConfig: () => ClientConfig) {
  const app = new Hono();

  app.get("/", (c) => c.text("Routes: GET /models, GET /chat?q=..."));

  app.get("/models", async (c) => {
    const client = createClient(getConfig());
    const models = await client.listModels();
    return c.json({ models });
  });

  app.get("/chat", async (c) => {
    const client = createClient(getConfig());
    const prompt = c.req.query("q") ?? "Reply with: hi";
    const result = await client.chat(prompt);
    return c.json(result);
  });

  app.onError((err, c) => {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 502);
  });

  return app;
}
