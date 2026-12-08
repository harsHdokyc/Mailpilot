import { createHmac, timingSafeEqual } from "node:crypto";

const MAX_AGE_MS = 10 * 60 * 1000;
const sign = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

/** Signed, short-lived OAuth `state` that carries the user id. */
export function signState(userId: string, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, t: now })).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the user id, or null when the signature is wrong or the state is older than 10 minutes. */
export function verifyState(state: string | null, secret: string, now = Date.now()): string | null {
  const [payload, sig, extra] = (state ?? "").split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { u, t } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof u === "string" && typeof t === "number" && now - t >= 0 && now - t <= MAX_AGE_MS ? u : null;
  } catch {
    return null;
  }
}
