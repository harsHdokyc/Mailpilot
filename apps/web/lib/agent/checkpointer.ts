import { MemorySaver, type BaseCheckpointSaver } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";

let cached: Promise<BaseCheckpointSaver> | undefined;

// Postgres checkpointer on the pooled DATABASE_URL so a chat survives refresh and cold starts.
// Falls back to MemorySaver when DATABASE_URL is unset (dev/tests): state then lives only in this
// process, so nodes re-load template/facts from the DB when state is missing.
export function getCheckpointer(): Promise<BaseCheckpointSaver> {
  cached ??= (async () => {
    const url = process.env.DATABASE_URL;
    if (!url) return new MemorySaver();
    // own schema, never exposed through the Supabase API (default "public" would be readable via PostgREST)
    const saver = PostgresSaver.fromConnString(url, { schema: "langgraph" });
    await saver.setup(); // idempotent: creates the checkpoint tables on first use
    return saver;
  })();
  return cached;
}
