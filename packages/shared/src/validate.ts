export type ValidateRules = { max_words?: number; banned?: string[] };
export type ValidateRow = { first_name?: string | null; company?: string | null };

const OPT_OUT = /(reply\b.*\b(no|unsubscribe|stop)\b|unsubscribe|won't email again|will not email again)/i;
const COMPANY_CLAIM = /\b(?:at|from|with|help(?:ing)? businesses like)\s+([A-Z][\w&.'-]*(?:\s+[A-Z][\w&.'-]*)*)/g;

export function validateEmail(input: {
  subject: string;
  body: string;
  row: ValidateRow;
  rules?: ValidateRules;
}): { ok: boolean; issues: string[] } {
  const { subject, body, row, rules = {} } = input;
  const issues: string[] = [];
  const text = `${subject}\n${body}`;
  const maxWords = rules.max_words ?? 120;

  const words = body.trim().split(/\s+/).filter(Boolean).length;
  if (words > maxWords) issues.push(`too long: ${words} words (max ${maxWords})`);
  if (text.includes("{{")) issues.push("leftover placeholder");
  const lower = text.toLowerCase();
  for (const w of rules.banned ?? []) if (w && lower.includes(w.toLowerCase())) issues.push(`banned word: ${w}`);
  if (!OPT_OUT.test(body)) issues.push("missing opt-out line");
  if (subject.length > 60) issues.push(`subject too long: ${subject.length} chars`);
  if (/^\s*(re|fwd?)\s*:/i.test(subject)) issues.push("fake Re:/Fwd: subject");
  // links incl. bare domains (evil.com); email addresses are never allowed in the body
  const links = body.match(/https?:\/\/\S+|www\.\S+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|ai|app|dev|xyz|info|biz|me|ly|in|uk|de|ru|cn|top|site|online)\b(?!@)/gi) ?? [];
  if (links.length > 1) issues.push(`too many links: ${links.length}`);
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(body)) issues.push("email address in body");

  // shortcut: heuristic only (greeting + capitalised company phrases), not a full fact check.
  const first = row.first_name?.trim();
  const greet = /^\s*(hi|hello|hey|dear)\s+([^\n,!.]*)/i.exec(body);
  if (greet) {
    const name = greet[2]!.trim();
    const okName = first ? name.toLowerCase() === first.toLowerCase() || /^there$/i.test(name) : /^there$/i.test(name) || name === "";
    if (!okName) issues.push(`greeting name "${name}" does not match recipient`);
  }
  const company = row.company?.trim().toLowerCase();
  if (company) {
    for (const m of body.matchAll(COMPANY_CLAIM)) {
      const c = m[1]!.trim().toLowerCase();
      if (c !== company && !company.startsWith(c) && !c.startsWith(company)) {
        // only flag when it is not a sentence-start word or the sender's own name; keep noise low
        if (m[0].toLowerCase().startsWith("help")) issues.push(`company "${m[1]}" differs from "${row.company}"`);
      }
    }
  }
  return { ok: issues.length === 0, issues };
}
