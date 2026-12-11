import { z } from "zod";
import { Template } from "@mailpilot/shared";

// Intake: facts keyed by the template's required_fields (sender_name, skill, proof, cta, ...).
export const IntakeOut = z.object({
  intent: z.enum(["outreach", "skip", "off_topic"]).describe("classification of the LATEST user message only"),
  persona: z.string().describe("who the sender is, in their own words"),
  goal: z.string().describe("what the sender wants from these emails"),
  facts: z.record(z.string(), z.string()).describe("sender facts by field name; omit anything the user did not say"),
});
export type IntakeOut = z.infer<typeof IntakeOut>;
export const IntentOut = IntakeOut.pick({ intent: true });

export const TemplateChoice = z.object({
  slug: z.string(),
  confidence: z.number().min(0).max(1),
  reason: z.string(),
  different: z.boolean().describe("true if the user asked for a different format than any listed template"),
});
export type TemplateChoice = z.infer<typeof TemplateChoice>;

export const CreateTemplateOut = Template;

const BaseVariant = z.object({ subject: z.string().min(1), body: z.string().min(1) });
export const BaseVariants = z.object({
  variant_a: BaseVariant, variant_b: BaseVariant,
  facts: z.record(z.string(), z.string()).optional().describe("sender facts the instruction newly states, by snake_case name"),
});
export type BaseVariants = z.infer<typeof BaseVariants>;

export const PersonaliseOut = z.object({
  items: z.array(z.object({
    recipientId: z.string(),
    subject: z.string().describe("personalised subject, max 60 chars, in the variant's style"),
    personalLine: z.string().max(200),
  })),
});
export type PersonaliseOut = z.infer<typeof PersonaliseOut>;
