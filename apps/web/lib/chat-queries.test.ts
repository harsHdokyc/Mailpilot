import { describe, expect, it } from "vitest";
import { factLabel, openFields, rewriteTicks } from "./chat-queries";

describe("rewriteTicks", () => {
  it("marks used ticks and counts the rest", () => expect(rewriteTicks(1, 3)).toEqual({ left: 2, ticks: [true, false, false] }));
  it("clamps out-of-range values", () => {
    expect(rewriteTicks(5, 3).left).toBe(0);
    expect(rewriteTicks(-1, 3).left).toBe(3);
  });
});
describe("openFields", () => {
  it("lists required fields with no value, as words", () => expect(openFields(["sender_name", "proof", "cta"], { sender_name: "Sam", proof: "  " })).toEqual(["proof", "cta"]));
  it("is empty when everything is known", () => expect(openFields(["a"], { a: "x" })).toEqual([]));
});
it("factLabel falls back to the key in words", () => {
  expect(factLabel("skill")).toBe("Offer");
  expect(factLabel("business_name")).toBe("business name");
});
