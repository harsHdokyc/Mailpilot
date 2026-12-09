import { ChatAnthropic } from "@langchain/anthropic";
import type { z } from "zod";
import { MODELS } from "../config";
import type { LLM } from "./state";

type Usage = { input_tokens?: number; output_tokens?: number } | undefined;
// Log counts only, never prompt or email text.
const logUsage = (tag: string, model: string, u: Usage) =>
  console.log(JSON.stringify({ tag: "llm_usage", node: tag, model, in: u?.input_tokens ?? 0, out: u?.output_tokens ?? 0 }));

function wrap(model: string, maxTokens: number): LLM {
  const chat = new ChatAnthropic({ model, maxTokens, temperature: 0.4 });
  const m = (system: string, user: string) => [{ role: "system", content: system }, { role: "user", content: user }];
  return {
    async structured<T>(schema: z.ZodType<T>, system: string, user: string, tag: string) {
      // ponytail: cast, langchain's generic types are too deep for tsc here
      const r = (await (chat as any).withStructuredOutput(schema, { includeRaw: true }).invoke(m(system, user))) as {
        raw: { usage_metadata?: Usage }; parsed: T;
      };
      logUsage(tag, model, r.raw?.usage_metadata);
      return r.parsed;
    },
    async text(system: string, user: string, tag: string, config?: unknown) {
      const r = await chat.invoke(m(system, user) as never, config as never); // config lets graph.stream("messages") emit tokens
      logUsage(tag, model, r.usage_metadata as Usage);
      return typeof r.content === "string" ? r.content : r.content.map((b) => ("text" in b ? b.text : "")).join("");
    },
  };
}

// sonnet: chat, template choice/creation, base variants. haiku: per-recipient lines.
export function makeModels() {
  return { smart: wrap(MODELS.smart, 4096), cheap: wrap(MODELS.cheap, 4096) };
}
