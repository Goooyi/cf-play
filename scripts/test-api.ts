import { createClient } from "../src/api";
import { loadConfigFromProcessEnv } from "../src/config";

const config = loadConfigFromProcessEnv();
const client = createClient(config);

async function runModels(): Promise<void> {
  const models = await client.listModels();
  console.log(`[models] count=${models.length}`);
  for (const m of models) console.log(` - ${m.id}`);
}

async function runChat(): Promise<void> {
  const { text, usage } = await client.chat(
    "Reply with exactly the two characters: hi",
  );
  console.log(`[chat] model=${config.modelId}`);
  console.log(`[chat] reply: ${text}`);
  console.log(`[chat] usage:`, usage);
}

function explainError(err: unknown): void {
  if (err instanceof Error && err.name === "TimeoutError") {
    console.error(
      `Request timed out after ${config.requestTimeoutMs}ms — VPN connected? proxy reachable?`,
    );
    return;
  }
  if (err instanceof TypeError && err.message.includes("fetch failed")) {
    console.error("Network error reaching the API. Check VPN / DNS / proxy:", err.message);
    return;
  }
  console.error("Request failed:", err);
}

const cmd = process.argv[2];
try {
  if (cmd === "chat") await runChat();
  else if (cmd === "models") await runModels();
  else {
    await runModels();
    console.log();
    await runChat();
  }
} catch (err) {
  explainError(err);
  process.exit(1);
}
