# cf-play

A minimal TypeScript playground for talking to an internal, OpenAI-compatible
LLM endpoint that lives behind a corporate VPN. Designed so the **same agent
code** can be deployed four different ways — Cloudflare Worker (with Mesh or
Tunnel) or Bun on a server you control (with Tunnel or direct DNS) — and
swapped without rewriting the business logic.

## Deployment options

| # | Runtime | Public-facing | Private-API path | When it's right |
|---|---|---|---|---|
| 1 | CF Worker | CF edge | **Mesh + VPC binding** | Multiple internal services or want network-level mesh across clouds. |
| 2 | CF Worker | CF edge | **Cloudflare Tunnel** to one origin | Single internal endpoint, want CF agent primitives (DOs, etc.) |
| 3 | Bun on company VPS | **CF Tunnel** terminates at your VPS | Direct, in-process (same network) | Audience global, API in China — keep LLM call in-China, expose globally. |
| 4 | Bun on company VPS | DNS only → public IP | Direct, in-process | Audience **and** API in China; want zero CF in the data path. |

Same code covers all four. The choice is configuration:

- **Options 1, 2** → `src/worker.ts` (`bun run deploy`). Pick Mesh vs Tunnel
  in `wrangler.toml` / via `OPENAI_BASE_URL`.
- **Options 3, 4** → `src/server.ts` (`bun run dev:server` for local;
  copy code to your VPS for prod). Pick Tunnel vs direct DNS in your DNS
  provider — code is identical.

For a single endpoint with a beginner-friendly setup, **Option 2 (Tunnel)**
is the recommended default on the CF side.

## Architecture (Option 2 — recommended)

```
┌─────────────────┐    ┌──────────────────┐    ┌──────────────────┐
│ User (anywhere) │───▶│ CF edge + Worker │───▶│ Cloudflare Tunnel│
└─────────────────┘    │  (src/worker.ts) │    │  (public hostname│
                       └──────────────────┘    │   you own)       │
                                               └────────┬─────────┘
                                                        │ outbound TLS
                                                        ▼
                                               ┌──────────────────┐
                                               │ cloudflared      │
                                               │ daemon on company│
                                               │ VPS              │
                                               └────────┬─────────┘
                                                        │ on corp network
                                                        ▼
                                               ┌──────────────────┐
                                               │ internal LLM API │
                                               └──────────────────┘
```

For Option 4 the picture collapses: user → DNS → company VPS running
`src/server.ts` → internal LLM API on the same network.

## Layout

```
src/
  api.ts          ← pure logic. createClient(config) for single-shot calls.
  agent.ts        ← multi-turn agent loop with tools. Runtime-agnostic.
  app.ts          ← Hono routes. Same instance runs on Bun and Workers.
  config.ts       ← env loader (Bun side). Includes hostname-scoped proxy.
  proxy-fetch.ts  ← per-host fetch wrapper. Replaces global HTTPS_PROXY.
  worker.ts       ← CF Worker adapter. Builds config from env bindings.
  server.ts       ← Bun adapter. Builds config from process.env.
scripts/
  test-api.ts     ← Bun CLI: bun run test:api [chat|models]
wrangler.toml     ← Worker config. Commented bindings for Mesh / Tunnel.
```

**Why this split matters**: `api.ts`, `agent.ts`, and `app.ts` know nothing
about Bun or Cloudflare. They take a `ClientConfig` and a Web-standard
`Request`. The adapter layer (`server.ts`, `worker.ts`) is the only place
that talks to its host.

## Setup

```bash
bun install
cp .env.example .env
# fill in OPENAI_BASE_URL, OPENAI_API_KEY, OPENAI_MODEL
# (laptop dev only) optionally set INTERNAL_PROXY_URL
```

## Endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/` | Lists the routes. |
| GET | `/models` | Calls upstream `GET /models`. |
| GET | `/chat?q=...` | Single-turn `generateText` with the query as prompt. |
| POST | `/agent` | Multi-turn agent loop. Body: `{ messages: CoreMessage[] }`. Tools: `getCurrentTime`, `add`. |
| GET | `/doc` | OpenAPI 3.1 spec (JSON). Paste into [Swagger Editor](https://editor.swagger.io) for interactive docs. |

## Testing each option

### Local Bun (precursor to Options 3, 4)

```bash
bun run dev:server                 # starts http://localhost:3000
curl localhost:3000/models
curl 'localhost:3000/chat?q=say%20hi'
curl -X POST localhost:3000/agent \
  -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"what time is it?"}]}'
```

### Local Worker emulation (precursor to Options 1, 2)

```bash
bun run dev:worker                 # workerd on http://localhost:8787
curl localhost:8787/agent ...
```

`env.PRIVATE_API` is undefined locally, so the Worker falls back to plain
`fetch` against `OPENAI_BASE_URL`. Good enough to verify routing.

### Remote Worker with real bindings

```bash
bun run dev:worker:remote
```

Runs the same Worker code on the CF edge with real Mesh / Tunnel bindings.
Use this to verify the private network path before deploying.

### Deploy (Options 1, 2)

```bash
bunx wrangler login
bunx wrangler secret put OPENAI_API_KEY
bunx wrangler secret put OPENAI_BASE_URL    # tunnel hostname OR internal name
bun run deploy
```

### Deploy (Options 3, 4)

Copy the repo to your VPS, `bun install`, set env vars, run
`bun run --hot src/server.ts` under a process supervisor (systemd / pm2).
For Option 3, run `cloudflared tunnel run` next to it. For Option 4, point
DNS at the VPS IP directly.

## On `INTERNAL_PROXY_URL`

Don't use the global `HTTPS_PROXY` env var — it would also route `bun install`,
npm registry, telemetry, etc. through your corporate proxy. Instead set
`INTERNAL_PROXY_URL` and only requests to `OPENAI_BASE_URL`'s hostname are
proxied. See `src/proxy-fetch.ts`. The Worker doesn't need this at all —
it reaches the private network via Mesh/Tunnel service bindings instead.
