// Pure reply / bounce / opt-out logic. No imports: shared by Node tests and the Deno Edge Function.

export type ThreadMessage = { id: string; from: string; snippet: string };

export const OPT_OUT_PHRASES = ["unsubscribe", "remove me", "not interested"] as const;

/** "Jane Doe <Jane@Example.com>" -> "jane@example.com" */
export function emailOf(from: string): string {
  const m = from.match(/<([^>]+)>/);
  return (m ? m[1] : from).trim().toLowerCase();
}

export function isBounceSender(from: string): boolean {
  const local = emailOf(from).split("@")[0];
  return local === "mailer-daemon" || local === "postmaster";
}

export function isOptOut(text: string): boolean {
  const t = text.toLowerCase();
  return OPT_OUT_PHRASES.some((p) => t.includes(p));
}

/**
 * Looks at one sent thread. A message from the mailbox owner is ours; from mailer-daemon/postmaster is a
 * bounce (Gmail threads the failure notice with the original mail); anything else is a reply.
 * Bounce wins over reply.
 */
export function classifyThread(
  messages: ThreadMessage[],
  userAddress: string,
): { bounce?: ThreadMessage; reply?: ThreadMessage } {
  const me = userAddress.trim().toLowerCase();
  const bounce = messages.find((m) => isBounceSender(m.from));
  if (bounce) return { bounce };
  const reply = messages.find((m) => emailOf(m.from) !== me);
  return reply ? { reply } : {};
}

/** Which of our recipients does a bounce notice mention? (snippet is short, so match by address) */
export function bouncedAddresses(snippet: string, candidates: Iterable<string>): string[] {
  // whole-address match: candidate "ob@x.com" must not match inside "bob@x.com"
  return [...candidates].filter((c) => new RegExp(`(?<![\\w.+%-])${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, "i").test(snippet));
}

/** PRD: auto-pause a campaign if bounce rate passes 5%. Rate = bounced / everything that was sent. */
export function bounceRateExceeded(c: { sent: number; replied: number; bounced: number }, threshold = 0.05): boolean {
  const total = c.sent + c.replied + c.bounced;
  return total >= 20 && c.bounced / total > threshold; // too few sends: one bounce is noise, not a 5% rate
}
