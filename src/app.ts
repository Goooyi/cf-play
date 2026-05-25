import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { createClient, type ClientConfig } from "./api";
import { runAgent } from "./agent";
import type { CoreMessage } from "ai";

// --- Schemas ---

const ErrorSchema = z
  .object({
    error: z.string(),
  })
  .openapi("Error");

const ModelSchema = z
  .object({
    id: z.string().openapi({ example: "gpt-5.4" }),
  })
  .openapi("Model");

const ModelsResponseSchema = z
  .object({
    models: z.array(ModelSchema),
  })
  .openapi("ModelsResponse");

const UsageSchema = z
  .object({
    promptTokens: z.number(),
    completionTokens: z.number(),
    totalTokens: z.number(),
  })
  .openapi("Usage");

const ChatResponseSchema = z
  .object({
    text: z.string(),
    usage: UsageSchema,
  })
  .openapi("ChatResponse");

const MessageSchema = z
  .object({
    role: z.string().openapi({ example: "user" }),
    content: z.any(),
  })
  .passthrough()
  .openapi("Message");

const AgentRequestSchema = z
  .object({
    messages: z.array(MessageSchema),
  })
  .openapi("AgentRequest");

const AgentResponseSchema = z
  .object({
    finalText: z.string(),
    messages: z.array(MessageSchema),
    steps: z.number(),
  })
  .openapi("AgentResponse");

// --- Route definitions ---

const modelsRoute = createRoute({
  method: "get",
  path: "/models",
  tags: ["LLM"],
  responses: {
    200: {
      content: { "application/json": { schema: ModelsResponseSchema } },
      description: "List available models from the upstream API",
    },
    502: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Upstream error",
    },
  },
});

const chatRoute = createRoute({
  method: "get",
  path: "/chat",
  tags: ["LLM"],
  request: {
    query: z.object({
      q: z
        .string()
        .optional()
        .openapi({ example: "say hi", description: "Prompt text" }),
    }),
  },
  responses: {
    200: {
      content: { "application/json": { schema: ChatResponseSchema } },
      description: "Single-turn chat response",
    },
    502: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Upstream error",
    },
  },
});

const agentRoute = createRoute({
  method: "post",
  path: "/agent",
  tags: ["Agent"],
  request: {
    body: {
      content: { "application/json": { schema: AgentRequestSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: AgentResponseSchema } },
      description: "Agent response with updated conversation history",
    },
    400: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Invalid request body",
    },
    502: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Upstream error",
    },
  },
});

// --- App factory ---

export function buildApp(getConfig: () => ClientConfig) {
  const app = new OpenAPIHono();

  app.get("/", (c) =>
    c.text("Routes: GET /models, GET /chat?q=..., POST /agent, GET /doc"),
  );

  app.openapi(modelsRoute, async (c) => {
    const client = createClient(getConfig());
    const models = await client.listModels();
    return c.json({ models }, 200);
  });

  app.openapi(chatRoute, async (c) => {
    const client = createClient(getConfig());
    const { q } = c.req.valid("query");
    const prompt = q ?? "Reply with: hi";
    const result = await client.chat(prompt);
    return c.json(result, 200);
  });

  app.openapi(agentRoute, async (c) => {
    const { messages } = c.req.valid("json");
    const out = await runAgent(getConfig(), {
      messages: messages as CoreMessage[],
    });
    return c.json(out, 200);
  });

  app.onError((err, c) => {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 502);
  });

  app.doc("/doc", {
    openapi: "3.1.0",
    info: {
      title: "cf-play",
      version: "0.1.0",
      description:
        "Minimal AI agent API for an internal OpenAI-compatible LLM endpoint.",
    },
  });

  return app;
}
