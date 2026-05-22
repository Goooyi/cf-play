# cf-play

A minimal TypeScript playground for talking to an internal, OpenAI-compatible
LLM endpoint that lives behind a corporate VPN — first as a local Bun script,
later as a Cloudflare Worker.

## Architecture

```
┌─────────────────────────────┐
│ Cloudflare Worker (Agent)   │  src/worker.ts
│  - Vercel AI SDK            │
│  - business logic           │
└────────────┬────────────────┘
             │ fetch (injected)
             ▼
┌─────────────────────────────┐
│ Cloudflare AI Gateway       │  (optional, recommended)
│  - cache, retries, logs,    │
│    cost tracking            │
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│ Cloudflare Mesh + Workers   │  identity-based private network
│ VPC binding (env.PRIVATE_API)│
└────────────┬────────────────┘
             │  (private, never crosses public internet)
             ▼
┌─────────────────────────────┐
│ Mesh node inside corp net   │  cloudflared / mesh agent
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│ Company OpenAI-compatible   │
│ API (the one you can only   │
│ hit on VPN today)           │
└─────────────────────────────┘
```

Three layers, separately replaceable:

1. **Connectivity** — Cloudflare Mesh + Workers VPC binding gives the Worker
   private network reach to the internal API. Replaces the old "Cloudflare
   Tunnel + DNS gymnastics" pattern from before Agents Week 2026.
2. **Operational** — AI Gateway sits between the Worker and the LLM. Adds
   caching, retries, observability. Orthogonal to connectivity.
3. **Application** — the Worker handler itself. Thin: it builds a config from
   the env, hands it to `createClient()`, and forwards HTTP routes.

## Layout

```
src/
  api.ts        ← pure, runtime-agnostic. Exports createClient(config).
  config.ts     ← env loader for Bun scripts (process.env).
  worker.ts     ← Cloudflare Worker handler. Builds config from env bindings.
scripts/
  test-api.ts   ← Bun CLI: bun run test:api [chat|models]
wrangler.toml   ← Worker config (placement, bindings, vars).
```

The split matters: **`api.ts` knows nothing about Bun or Cloudflare**. It
takes a `ClientConfig` and returns an `ApiClient`. Both the Bun script and
the Worker import the same file. This is what makes local testing possible.

## Setup

```bash
bun install
cp .env.example .env       # fill in OPENAI_BASE_URL and OPENAI_API_KEY
bun run test:api           # connect to VPN first; runs list-models + chat
```

For the Worker:

```bash
bunx wrangler login
bunx wrangler secret put OPENAI_API_KEY
bunx wrangler secret put OPENAI_BASE_URL
bunx wrangler secret put AI_GATEWAY_BASE_URL   # optional
bun run dev:worker         # local emulation (no real bindings)
bun run dev:worker:remote  # runs on CF edge with real bindings
bun run deploy
```

## Testing strategy

The challenge: production runs in Cloudflare, but local dev needs to work
without deploying every change. Solution is **dependency inversion**: nothing
in `src/api.ts` mentions Cloudflare or Bun. It depends on `fetch` and a
plain config object.

| Goal | How | Needs VPN? |
|---|---|---|
| Unit test `api.ts` logic | Call `createClient({ fetch: stubFetch, ... })` and assert. No network. | No |
| Test real API end-to-end | `bun run test:api` | Yes (on laptop) |
| Test Worker handler locally | `wrangler dev` → curl `localhost:8787/chat`. `env.PRIVATE_API` is undefined, so code falls through to plain `fetch` against `OPENAI_BASE_URL`. | Yes (on laptop) |
| Test Mesh / VPC binding | `wrangler dev --remote` runs the Worker in real Cloudflare with the real binding. You're hitting your prod-shaped infra. | No (network is on CF side) |
| Staging | Deploy to a separate Worker (`wrangler deploy --env staging`). | No |

Dev loop:

1. **Iterate on `src/api.ts`** with the Bun script + VPN. Fastest feedback.
2. Once happy, run `wrangler dev` to verify the Worker handler routes
   correctly, still hitting the API directly.
3. Once the Mesh binding is configured in `wrangler.toml`, use
   `wrangler dev --remote` to test the real private-network path.

You almost never debug Cloudflare-bound code by writing Cloudflare-bound
code. You debug the **business logic** in plain TypeScript, and the binding
is a one-line config the Worker layer reads.
