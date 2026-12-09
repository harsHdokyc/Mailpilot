// Read-only Gmail calls for reply tracking. Plain fetch, no imports (Node + Deno).
import type { ThreadMessage } from "./replies.ts";

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

type RawMessage = { id: string; snippet?: string; payload?: { headers?: { name: string; value: string }[] } };

const toMessage = (m: RawMessage): ThreadMessage => ({
  id: m.id,
  snippet: m.snippet ?? "",
  from: m.payload?.headers?.find((h) => h.name.toLowerCase() === "from")?.value ?? "",
});

async function get(accessToken: string, path: string) {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`gmail_${res.status}`);
  return res.json();
}

/** All messages of a thread with From + snippet only (format=metadata keeps it small). */
export async function getThreadMessages(accessToken: string, threadId: string): Promise<ThreadMessage[]> {
  const t = await get(accessToken, `/threads/${threadId}?format=metadata&metadataHeaders=From`);
  return ((t.messages ?? []) as RawMessage[]).map(toMessage);
}

/** Failure notices from mailer-daemon in the last 2 days (max 50), with their snippets. */
export async function searchBounces(accessToken: string): Promise<ThreadMessage[]> {
  const q = encodeURIComponent("from:mailer-daemon newer_than:2d");
  const list = await get(accessToken, `/messages?q=${q}&maxResults=50`);
  const ids = ((list.messages ?? []) as { id: string }[]).map((m) => m.id);
  return Promise.all(ids.map(async (id) => toMessage(await get(accessToken, `/messages/${id}?format=metadata&metadataHeaders=From`))));
}
