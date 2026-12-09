import { describe, expect, it } from "vitest";
import { parseRecipientsInput } from "./recipients";

describe("parseRecipientsInput", () => {
  it("parses plain lists with mixed separators, flags invalid", () => {
    const r = parseRecipientsInput("a@x.com, b@x.com;c@x.com\nnope d@x.com");
    expect(r.kept.map((k) => k.email)).toEqual(["a@x.com", "b@x.com", "c@x.com", "d@x.com"]);
    expect(r.invalid).toEqual(["nope"]);
  });
  it("is case-insensitive and drops duplicates incl. existing", () => {
    const r = parseRecipientsInput("A@x.com a@X.com b@x.com", { existing: new Set(["b@x.com"]) });
    expect(r.kept).toHaveLength(1);
    expect(r.duplicates).toBe(2);
  });
  it("parses quoted CSV with BOM, CRLF and commas in quotes", () => {
    const csv = '﻿First_Name,Email,Company\r\n"Ann","ann@x.com","Acme, Inc"\r\nBob,bob@x.com,\r\n';
    const r = parseRecipientsInput(csv);
    expect(r.kept).toEqual([
      { email: "ann@x.com", first_name: "Ann", company: "Acme, Inc" },
      { email: "bob@x.com", first_name: "Bob" },
    ]);
  });
  it("detects header only when it contains email", () => {
    expect(parseRecipientsInput("name,company\nx,y").kept).toHaveLength(0);
    expect(parseRecipientsInput("email\na@x.com").kept).toHaveLength(1);
  });
  it("drops blocked and caps at max", () => {
    const r = parseRecipientsInput("a@x.com b@x.com c@x.com d@x.com", { blocked: new Set(["a@x.com"]), max: 2 });
    expect(r.blocked).toBe(1);
    expect(r.kept).toHaveLength(2);
    expect(r.overLimit).toBe(1);
  });
});
