// Only "send" and "read" are wired in the MVP; "modify" (reply for me) is shown as "later" in the UI.
export const GMAIL_SCOPE = {
  send: "https://www.googleapis.com/auth/gmail.send",
  read: "https://www.googleapis.com/auth/gmail.readonly",
} as const;
export type ScopeKey = keyof typeof GMAIL_SCOPE;

/** `?scopes=send,read` -> keys. Send is always included; unknown values are dropped. */
export function parseScopeKeys(param: string | null): ScopeKey[] {
  const wanted = new Set((param ?? "").split(",").map((s) => s.trim()));
  const keys: ScopeKey[] = ["send"];
  if (wanted.has("read")) keys.push("read");
  return keys;
}

export const oauthScopes = (keys: ScopeKey[]) => ["openid", "email", ...keys.map((k) => GMAIL_SCOPE[k])];
export const hasScope = (granted: string[], key: ScopeKey) => granted.includes(GMAIL_SCOPE[key]);
export const gmailScopesOnly = (granted: string[]) =>
  granted.filter((s) => (Object.values(GMAIL_SCOPE) as string[]).includes(s));
