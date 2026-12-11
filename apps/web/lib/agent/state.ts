import type { z } from "zod";
import { Annotation } from "@langchain/langgraph";
import type { Template } from "@mailpilot/shared";

export type StoredTemplate = Template & { id: string; is_system: boolean };
export type ChatMsg = { role: "user" | "assistant"; content: string };
export type BaseText = { A: { subject: string; body: string }; B: { subject: string; body: string } };
export type Item = {
  id: string; email: string; variant: "A" | "B"; subject: string; body: string; line: string;
  first_name: string | null; company: string | null; issues: string[];
};
export type RecipientRow = {
  id: string; email: string; first_name: string | null; company: string | null; role: string | null; custom_note: string | null;
};

// Everything the nodes need from outside; tests inject fakes.
export interface LLM {
  structured<T>(schema: z.ZodType<T>, system: string, user: string, tag: string): Promise<T>;
  text(system: string, user: string, tag: string, config?: unknown): Promise<string>;
}
export interface Db {
  listTemplates(userId: string): Promise<StoredTemplate[]>; // user's own first, then system
  insertTemplate(userId: string, t: Template): Promise<string>; // returns id
  getCampaign(id: string): Promise<{ template_id: string | null; sender_facts: Record<string, unknown> }>;
  updateCampaign(id: string, patch: { template_id?: string; sender_facts?: Record<string, unknown> }): Promise<void>;
  // Atomic per-campaign daily counter the user cannot write; true = allowed (and counted), false = limit reached.
  bumpUsage(campaignId: string, kind: "regen" | "personalise" | "chat", limit: number): Promise<boolean>;
  listRecipients(campaignId: string): Promise<RecipientRow[]>; // status pending and edited=false, stable order
  savePreview(rows: { id: string; subject: string; body: string; variant: "A" | "B"; issues: string[] }[]): Promise<void>;
}
export interface Deps { models: { smart: LLM; cheap: LLM }; db: Db; chunkSize?: number }

// Plain "last write wins" channel with a default.
const val = <T>(init: () => T) => Annotation<T>({ reducer: (_old: T, next: T) => next, default: init });

export const AgentState = Annotation.Root({
  mode: val<"chat" | "personalise" | "revise">(() => "chat"),
  campaignId: val(() => ""),
  userId: val(() => ""),
  instruction: val(() => ""),
  messages: Annotation<ChatMsg[]>({ reducer: (a, b) => [...a, ...b], default: () => [] }),
  senderFacts: val<Record<string, string>>(() => ({})),
  persona: val(() => ""),
  goal: val(() => ""),
  template: val<StoredTemplate | null>(() => null),
  confidence: val(() => 0),
  different: val(() => false),
  askRounds: val(() => 0),
  needsIntake: val(() => false),
  intent: val<"outreach" | "skip" | "off_topic">(() => "outreach"),
  skipped: val(() => false), // the user declined to give more details: never ask again
  base: val<BaseText | null>(() => null),
  offset: val(() => 0),
  results: val<Item[]>(() => []),
  retryIds: val<string[]>(() => []),
  retried: val(() => false),
  blocked: val(() => false),
  nextOffset: val(() => 0),
  total: val(() => 0),
  done: val(() => false),
  flagged: val(() => 0),
  generate: val(() => false),
  reply: val(() => ""),
});
export type AgentState = typeof AgentState.State;
export type AgentUpdate = typeof AgentState.Update;
