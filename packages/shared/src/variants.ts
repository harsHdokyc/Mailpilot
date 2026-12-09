function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// mulberry32
function prng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seeded shuffle, then alternate A,B,A,B: deterministic and even (differs by at most 1).
export function assignVariants(ids: string[], seed: string): Record<string, "A" | "B"> {
  const rand = prng(hashSeed(seed));
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  const out: Record<string, "A" | "B"> = {};
  a.forEach((id, i) => (out[id] = i % 2 === 0 ? "A" : "B"));
  return out;
}
