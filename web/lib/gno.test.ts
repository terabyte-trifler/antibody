import { describe, expect, it } from "vitest";
import { unquoteGnoString, unquoteGo } from "./gno";
import { parseRejection } from "./types";

describe("unquoteGnoString", () => {
  it("decodes the T-05 probe returned by gnodev", () => {
    const raw = String.raw`("{\"height\":29,\"data\":{\"count\":0,\"note\":\"TEST ONLY \\\"gate\\\" realm\"}}" string)`;
    expect(JSON.parse(unquoteGnoString(raw))).toEqual({
      height: 29,
      data: { count: 0, note: 'TEST ONLY "gate" realm' },
    });
  });

  it("handles Go-only escapes that JSON.parse rejects", () => {
    expect(unquoteGo(String.raw`"a\x41\a\vé\U0001F600\101"`)).toBe("aA\x07\vé😀A");
  });

  it("decodes \\u escapes (backslash built at runtime so no tool can pre-decode it)", () => {
    const bs = String.fromCharCode(92);
    expect(unquoteGo(`"${bs}u00e9${bs}u0041"`)).toBe("\u00e9A");
  });

  it("decodes \\x-escaped UTF-8 bytes", () => {
    expect(unquoteGo(String.raw`"\xc3\xa9"`)).toBe("é");
  });

  it("rejects non-string values", () => {
    expect(() => unquoteGnoString("(0 int)")).toThrow();
  });
});

describe("parseRejection", () => {
  it("extracts code, rule and detail", () => {
    expect(parseRejection("VM panic: ANTIBODY:INVARIANT:vault-solvency:assets<liabilities")).toEqual({
      code: "INVARIANT",
      ruleID: "vault-solvency",
      detail: "assets<liabilities",
    });
  });
  it("ignores unrelated errors", () => {
    expect(parseRejection("out of gas")).toBeNull();
  });
});
