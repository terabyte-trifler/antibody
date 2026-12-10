import { createElement, Fragment, type ReactNode } from "react";
import { parseMarkdown, type Block, type Inline } from "../lib/markdown";

// Renders lib/markdown's tree as React elements only: no innerHTML, so text
// is always escaped (FR-F-40). External links open without a referrer.

function inline(nodes: Inline[], key = "i"): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}.${i}`;
    switch (n.t) {
      case "text":
        return createElement(Fragment, { key: k }, n.v);
      case "code":
        return createElement("code", { key: k, className: "rounded bg-line/40 px-1 font-mono text-[0.85em]" }, n.v);
      case "strong":
        return createElement("strong", { key: k }, ...inline(n.c, k));
      case "link":
        return createElement(
          "a",
          { key: k, href: n.href, rel: "nofollow noopener noreferrer", target: "_blank", className: "text-accent underline break-all" },
          ...inline(n.c, k),
        );
    }
  });
}

const H = ["h2", "h2", "h3", "h4", "h4"] as const;
const HCLS = ["", "mt-6 text-lg font-semibold", "mt-5 text-base font-semibold", "mt-4 text-sm font-semibold", "mt-4 text-sm font-semibold"];

function block(b: Block, i: number): ReactNode {
  const k = `b${i}`;
  switch (b.t) {
    case "h":
      return createElement(H[b.level], { key: k, className: HCLS[b.level] }, ...inline(b.c, k));
    case "p":
      return createElement("p", { key: k, className: "my-3 leading-relaxed" }, ...inline(b.c, k));
    case "quote":
      return createElement("blockquote", { key: k, className: "my-3 border-l-2 border-accent pl-3 text-muted" }, ...inline(b.c, k));
    case "list":
      return createElement(
        b.ordered ? "ol" : "ul",
        { key: k, className: `my-3 space-y-1 pl-6 ${b.ordered ? "list-decimal" : "list-disc"}` },
        ...b.items.map((it, j) => createElement("li", { key: `${k}.${j}` }, ...inline(it, `${k}.${j}`))),
      );
    case "code":
      return createElement(
        "pre",
        { key: k, className: "my-3 overflow-x-auto rounded border border-line bg-black/30 p-3 text-xs" },
        createElement("code", { className: "font-mono", "data-lang": b.lang || undefined }, b.v),
      );
  }
}

export function Markdown({ source }: { source: string }) {
  return createElement("div", { className: "text-sm break-words" }, ...parseMarkdown(source).map(block));
}
