import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "../components/markdown";
import { parseInline, parseMarkdown, safeHref } from "./markdown";

const html = (md: string) => renderToStaticMarkup(createElement(Markdown, { source: md }));

describe("T-53: autopsy Markdown cannot execute", () => {
  const evil = [
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    "[click](javascript:alert(1))",
    "[click](JaVaScRiPt:alert(1))",
    "[x](data:text/html;base64,PHNjcmlwdD4=)",
    "[x](vbscript:msgbox)",
    "[x]( javascript:alert(1))",
    "![pixel](https://tracker.example/p.gif)",
    '<a href="javascript:alert(1)">a</a>',
    "<svg onload=alert(1)>",
    "<iframe src=https://evil.example></iframe>",
  ].join("\n\n");
  const out = html(evil + "\n\n```\n<script>in code</script>\n```\n");

  it("emits no executable markup", () => {
    expect(out).not.toMatch(/<(script|img|svg|iframe)\b/i);
    expect(out).not.toMatch(/href="(?!https?:)/i);
    expect(out).not.toMatch(/<[^>]*\son\w+=/i);
    expect(out).not.toContain("tracker.example");
  });
  it("keeps the text visible, escaped", () => {
    expect(out).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(out).toContain("&lt;script&gt;in code&lt;/script&gt;");
    expect(out).toContain("click");
  });
});

describe("Medic subset", () => {
  it("renders the autopsy layout", () => {
    const md = [
      "> AI-generated; verify before acting. Model: `claude-opus-5-5`.",
      "## Attack steps",
      "1. Calls **Do** with `150`.",
      "2. Guard reverts.",
      "````go",
      "if n > capacity { panic(\"x\") }",
      "```",
      "````",
      "- Attack tx: [`abc=`](https://scan.test/tx?h=abc%3D) at height 5",
      "- Source: [source](http://127.0.0.1:8888/r/ns/x$source)",
      "Escaped \\[not a link\\](javascript:x) &lt;b&gt;",
    ].join("\n");
    const b = parseMarkdown(md);
    expect(b.map((x) => x.t)).toEqual(["quote", "h", "list", "code", "list", "p"]);
    const code = b[3];
    expect(code.t === "code" && code.v).toBe('if n > capacity { panic("x") }\n```');
    const out = html(md);
    expect(out).toContain('<a href="https://scan.test/tx?h=abc%3D" rel="nofollow noopener noreferrer"');
    expect(out).toContain('href="http://127.0.0.1:8888/r/ns/x$source"');
    expect(out).toContain("<ol");
    expect(out).toContain("<strong>Do</strong>");
    expect(out).toContain("[not a link](javascript:x) &lt;b&gt;");
    expect(out.match(/<a /g)?.length).toBe(2);
  });
  it("safeHref", () => {
    expect(safeHref("https://a.b/c")).toBe("https://a.b/c");
    expect(safeHref("//evil.example")).toBeNull();
    expect(safeHref("/relative")).toBeNull();
    expect(safeHref("https://")).toBeNull();
  });
  it("unmatched syntax stays text", () => {
    expect(parseInline("a ** b ` c [d](")).toEqual([{ t: "text", v: "a ** b ` c [d](" }]);
  });
});
