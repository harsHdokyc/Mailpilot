// Plain fetch Gmail client. No imports: works in Node (Vercel) and Deno (Edge Functions).
/** Error with the HTTP status and Google's reason; message stays "gmail_<status>" or the Google error string. */
export class GmailError extends Error {
  constructor(message: string, public status: number, public reason?: string) {
    super(message);
    this.name = "GmailError";
  }
}

export async function refreshAccessToken(refreshToken: string, clientId: string, clientSecret: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret }),
  });
  const json = await res.json();
  if (!res.ok) throw new GmailError(json.error ?? `token_${res.status}`, res.status, json.error); // "invalid_grant" => connection broken
  return json.access_token as string;
}

const b64url = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function sendMessage(accessToken: string, p: { from: string; to: string; subject: string; body: string }) {
  const raw = [`From: ${p.from}`, `To: ${p.to}`, `Subject: ${p.subject}`, "Content-Type: text/plain; charset=UTF-8", "", p.body].join("\r\n");
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: b64url(raw) }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new GmailError(`gmail_${res.status}`, res.status, j?.error?.errors?.[0]?.reason ?? j?.error?.status);
  }
  return (await res.json()) as { id: string; threadId: string };
}

export async function getThread(accessToken: string, id: string) {
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/threads/${id}?format=metadata`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`gmail_${res.status}`);
  return await res.json();
}

export async function searchMessages(accessToken: string, q: string) {
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new Error(`gmail_${res.status}`);
  return await res.json();
}

export async function revoke(token: string) {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" });
}
