const RE = /\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi;

export function findPlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(RE)].map((m) => m[1]!))];
}

// Unknown or empty keys are left as {{key}} so validate() can flag them.
export function fillTemplate(text: string, values: Record<string, string | undefined | null>): string {
  return text.replace(RE, (whole, key: string) => {
    const v = values[key];
    return v === undefined || v === null || v === "" ? whole : v;
  });
}
