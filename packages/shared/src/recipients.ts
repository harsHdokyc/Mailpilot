import { RecipientInput } from "./index";

export type ParseResult = {
  kept: RecipientInput[];
  invalid: string[];
  duplicates: number;
  blocked: number;
  overLimit: number;
};

const COLS = ["email", "first_name", "company", "role", "custom_note"] as const;

// RFC-4180-ish CSV: quoted fields, "" escapes, commas/newlines inside quotes, CRLF.
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += c;
  }
  row.push(field);
  rows.push(row);
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

type Raw = Record<string, string | undefined> & { email: string };

function extract(text: string): Raw[] {
  const rows = parseCsv(text);
  const header = rows[0]?.map((h) => h.trim().toLowerCase());
  if (header && header.includes("email")) {
    const idx = Object.fromEntries(COLS.map((c) => [c, header.indexOf(c)]));
    return rows.slice(1).map((r) => {
      const o: Raw = { email: (r[idx.email] ?? "").trim() };
      for (const c of COLS.slice(1)) {
        const v = idx[c] >= 0 ? r[idx[c]]?.trim() : undefined;
        if (v) o[c] = v;
      }
      return o;
    });
  }
  return text.split(/[\s,;]+/).filter(Boolean).map((email) => ({ email }));
}

export function parseRecipientsInput(
  text: string,
  opts: { max?: number; existing?: Set<string>; blocked?: Set<string> } = {},
): ParseResult {
  const { max = 500, existing, blocked } = opts;
  const out: ParseResult = { kept: [], invalid: [], duplicates: 0, blocked: 0, overLimit: 0 };
  const seen = new Set<string>();
  for (const raw of extract(text.replace(/^﻿/, ""))) {
    const email = raw.email.trim().toLowerCase();
    if (!email) continue;
    const parsed = RecipientInput.safeParse({ ...raw, email });
    if (!parsed.success) { out.invalid.push(raw.email.trim()); continue; }
    if (seen.has(email) || existing?.has(email)) { out.duplicates++; continue; }
    seen.add(email);
    if (blocked?.has(email)) { out.blocked++; continue; }
    if (out.kept.length >= max) { out.overLimit++; continue; }
    out.kept.push(parsed.data);
  }
  return out;
}
