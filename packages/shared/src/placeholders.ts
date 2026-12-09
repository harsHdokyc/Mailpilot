const RE = /\{\{\s*([\w.-]+)\s*\}\}/g;

// Replace {{key}} for keys present in values only; unknown placeholders stay visible.
export function fillTemplate(text: string, values: Record<string, string | null | undefined>): string {
  return text.replace(RE, (m, k: string) => {
    const v = values[k];
    return v == null ? m : v;
  });
}

// Keys of {{x}} still in the text (unique, in order of first appearance).
export function findPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(RE)].map((m) => m[1]!))];
}
