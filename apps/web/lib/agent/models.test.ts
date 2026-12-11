import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const invoke = vi.fn();
vi.mock("@langchain/anthropic", () => ({ ChatAnthropic: class { withStructuredOutput() { return { invoke }; } } }));

import { makeModels } from "./models";

const schema = z.object({ ok: z.boolean() });
const raw = { usage_metadata: { input_tokens: 1, output_tokens: 1 } };

describe("structured()", () => {
  beforeEach(() => invoke.mockReset());

  it("returns the parsed result", async () => {
    invoke.mockResolvedValueOnce({ raw, parsed: { ok: true } });
    expect(await makeModels().smart.structured(schema, "s", "u", "t")).toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("retries once when the model returns nothing parseable, then succeeds", async () => {
    invoke.mockResolvedValueOnce({ raw, parsed: null }).mockResolvedValueOnce({ raw, parsed: { ok: true } });
    expect(await makeModels().smart.structured(schema, "s", "u", "t")).toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("throws a named error instead of returning null when it is still empty", async () => {
    invoke.mockResolvedValue({ raw, parsed: null });
    await expect(makeModels().smart.structured(schema, "s", "u", "fill_base")).rejects.toThrow(/no valid structured output.*fill_base/);
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});
