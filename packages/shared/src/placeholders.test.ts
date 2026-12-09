import { describe, expect, it } from "vitest";
import { fillTemplate, findPlaceholders } from "./placeholders";

describe("placeholders", () => {
  it("fills known keys only", () => {
    expect(fillTemplate("Hi {{first_name}}, {{ company }} {{x}}", { first_name: "Ann", company: "Acme" })).toBe("Hi Ann, Acme {{x}}");
  });
  it("leaves null and undefined values", () => {
    expect(fillTemplate("{{a}}{{b}}", { a: null })).toBe("{{a}}{{b}}");
  });
  it("lists remaining placeholders", () => {
    expect(findPlaceholders("{{a}} {{b}} {{a}}")).toEqual(["a", "b"]);
    expect(findPlaceholders("none")).toEqual([]);
  });
});
