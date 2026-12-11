import { queryOptions } from "@tanstack/react-query";
import { createClient } from "./supabase/client";

export const chatKeys = {
  context: (id: string) => ["campaign", id, "chat-context"] as const,
  usage: (id: string) => ["campaign", id, "regen-usage"] as const,
};

/** Rewrites-left ticks: one entry per allowed rewrite, true = already used today. */
export const rewriteTicks = (used: number, max: number) => {
  const u = Math.min(Math.max(used, 0), max);
  return { left: max - u, ticks: Array.from({ length: max }, (_, i) => i < u) };
};

/** Template fields the user has not given yet (blank values count as missing), as readable words, max 3. */
export const openFields = (required: string[], facts: Record<string, unknown>) =>
  required.filter((k) => typeof facts[k] !== "string" || !(facts[k] as string).trim()).slice(0, 3).map((k) => k.replace(/_/g, " "));

const LABELS: Record<string, string> = { sender_name: "You", persona: "You", goal: "Goal", skill: "Offer", offer: "Offer", proof: "Proof", cta: "Call to action", links: "Links" };
export const factLabel = (key: string) => LABELS[key] ?? key.replace(/_/g, " ");

export type ChatContext = { facts: [string, string][]; template: string | null; required: string[]; recipients: number };

export const chatContextOptions = (id: string) =>
  queryOptions({
    queryKey: chatKeys.context(id),
    queryFn: async (): Promise<ChatContext> => {
      const db = createClient();
      const { data: c, error } = await db.from("campaigns").select("sender_facts,template_id").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      const [t, r] = await Promise.all([
        c?.template_id ? db.from("templates").select("slug,required_fields").eq("id", c.template_id).maybeSingle() : Promise.resolve({ data: null }),
        db.from("recipients").select("id", { count: "exact", head: true }).eq("campaign_id", id),
      ]);
      const raw = (c?.sender_facts ?? {}) as Record<string, unknown>;
      const facts = Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1].trim());
      return { facts, template: t.data?.slug ?? null, required: t.data?.required_fields ?? [], recipients: r.count ?? 0 };
    },
  });

export const usageOptions = (id: string) =>
  queryOptions({
    queryKey: chatKeys.usage(id),
    queryFn: async (): Promise<{ used: number; max: number }> => {
      const res = await fetch(`/api/campaigns/${id}/usage`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  });
