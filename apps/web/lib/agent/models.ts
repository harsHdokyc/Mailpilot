import { ChatAnthropic } from "@langchain/anthropic";
import type { z } from "zod";
import { MODELS } from "../config";
import { logger } from "../log";
import type { LLM } from "./state";

type Usage = { input_tokens?: number; output_tokens?: number } | undefined;
const log = logger("llm");
// Log counts only, never prompt or email text.
const logUsage = (tag: string, model: string, u: Usage, ms: number) =>
  log.info("usage", { node: tag, model, in: u?.input_tokens ?? 0, out: u?.output_tokens ?? 0, ms });
// Name the node and model on failure so "401 invalid x-api-key" or "credit balance too low" is traceable to a step.
const failed = (e: unknown, tag: string, model: string, ms: number): never => {
  log.error("call.failed", { err: e, node: tag, model, ms });
  throw e;
};

function wrap(model: string, maxTokens: number): LLM {
  // No temperature: Claude 5 models reject any non-default value ("temperature is deprecated for this model").
  const chat = new ChatAnthropic({ model, maxTokens });
  const m = (system: string, user: string) => [{ role: "system", content: system }, { role: "user", content: user }];
  return {
    async structured<T>(schema: z.ZodType<T>, system: string, user: string, tag: string) {
      // includeRaw makes langchain return `parsed: null` (instead of throwing) when the reply does not match the schema; callers
      // dereference the result, so retry once (usually transient) and then fail with a clear, named error rather than a null crash later.
      for (let attempt = 1; ; attempt++) {
        const t0 = Date.now();
        // ponytail: cast, langchain's generic types are too deep for tsc here
        const r = (await (chat as any).withStructuredOutput(schema, { includeRaw: true }).invoke(m(system, user)).catch((e: unknown) => failed(e, tag, model, Date.now() - t0))) as {
          raw: { usage_metadata?: Usage }; parsed: T | null;
        };
        logUsage(tag, model, r.raw?.usage_metadata, Date.now() - t0);
        if (r.parsed != null) return r.parsed;
        log.warn("structured.empty", { node: tag, model, attempt });
        if (attempt >= 2) throw new Error(`model returned no valid structured output (${tag})`);
      }
    },
    async text(system: string, user: string, tag: string, config?: unknown) {
      const t0 = Date.now();
      const r = await chat.invoke(m(system, user) as never, config as never).catch((e: unknown) => failed(e, tag, model, Date.now() - t0)); // config lets graph.stream("messages") emit tokens
      logUsage(tag, model, r.usage_metadata as Usage, Date.now() - t0);
      return typeof r.content === "string" ? r.content : r.content.map((b) => ("text" in b ? b.text : "")).join("");
    },
  };
}

// sonnet: chat, template choice/creation, base variants. haiku: per-recipient lines.
export function makeModels() {
  return { smart: wrap(MODELS.smart, 4096), cheap: wrap(MODELS.cheap, 4096) };
}
