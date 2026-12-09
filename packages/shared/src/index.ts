import { z } from "zod";

export const Variant = z.object({
  style: z.string(),
  subject: z.string().min(1),
  body: z.string().min(1),
});

export const TemplateRules = z.object({
  max_words: z.number().int().positive().default(120),
  tone: z.string().default("friendly, plain"),
  banned: z.array(z.string()).default([]),
});

export const Template = z.object({
  slug: z.string().min(1),
  description: z.string().min(1),
  required_fields: z.array(z.string()),
  variant_a: Variant,
  variant_b: Variant,
  rules: TemplateRules,
});
export type Template = z.infer<typeof Template>;

export const RecipientInput = z.object({
  email: z.string().email(),
  first_name: z.string().optional(),
  company: z.string().optional(),
  role: z.string().optional(),
  custom_note: z.string().optional(),
});
export type RecipientInput = z.infer<typeof RecipientInput>;

export const PersonalLines = z.object({
  items: z.array(z.object({ recipientId: z.string(), personalLine: z.string().max(200) })),
});

export * from "./placeholders";
export * from "./validate";
export * from "./variants";
