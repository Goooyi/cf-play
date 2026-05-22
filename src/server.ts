import { buildApp } from "./app";
import { loadConfigFromProcessEnv } from "./config";

// Eagerly validate config on startup — if env vars are missing, fail fast
// before listening, so an operator sees the error immediately.
const config = loadConfigFromProcessEnv();
const app = buildApp(() => config);

const port = Number(process.env.PORT ?? 3000);

// Bun.serve takes an object with a `fetch(req)` method. Hono's app.fetch
// has exactly that signature. So we hand the app directly to Bun.
Bun.serve({
  port,
  fetch: app.fetch,
});

console.log(`[server] listening on http://localhost:${port}`);
console.log(`[server] try: curl http://localhost:${port}/models`);
