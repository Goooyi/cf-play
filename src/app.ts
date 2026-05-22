import { Hono } from "hono";
import { createClient, type ClientConfig } from "./api";
import { runAgent } from "./agent";
import type { CoreMessage } from "ai";

// buildApp takes a *function* that returns a config, not a config directly.
// Why a function? Because in a Cloudflare Worker, the config depends on
// `env` which is only available at request time. In Bun, the config is
// available at startup. The factory lets both styles fit the same shape.
export function buildApp(getConfig: () => ClientConfig) {
  const app = new Hono();

  app.get("/", (c) =>
    c.text("Routes: GET /models, GET /chat?q=..., POST /agent"),
  );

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

  // POST /agent  body: { messages: CoreMessage[] }
  // Stateless: client owns the conversation history. Same handler runs in
  // both Bun and CF Worker, exercising all 4 deployment options.
  app.post("/agent", async (c) => {
    const body = (await c.req.json()) as { messages?: CoreMessage[] };
    if (!Array.isArray(body.messages)) {
      return c.json({ error: "body.messages must be an array" }, 400);
    }
    const out = await runAgent(getConfig(), { messages: body.messages });
    return c.json(out);
  });

  app.onError((err, c) => {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 502);
  });

  return app;
}
