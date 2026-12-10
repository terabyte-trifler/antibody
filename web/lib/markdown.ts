// Safe Markdown for autopsies (FR-F-40, TH-14). Autopsy text quotes
// attacker-controlled source, so this parser knows only the subset the
// Medic writes (headings, paragraphs, lists, quotes, fenced code, inline
// code, bold, links) and produces a tree of plain data. Raw HTML is never
// interpreted: it stays text. Links survive only when they parse as
// http(s) URLs; images become their alt text.

export type Inline =
  | { t: "text"; v: string }
  | { t: "code"; v: string }
  | { t: "strong"; c: Inline[] }
  | { t: "link"; href: string; c: Inline[] };

export type Block =
  | { t: "h"; level: 1 | 2 | 3 | 4; c: Inline[] }
  | { t: "p"; c: Inline[] }
  | { t: "quote"; c: Inline[] }
  | { t: "list"; ordered: boolean; items: Inline[][] }
  | { t: "code"; lang: string; v: string };

const MAX_INPUT = 64 * 1024;

/** safeHref returns an absolute http(s) URL, or null. */
export function safeHref(raw: string): string | null {
  const s = raw.trim();
  if (!/^https?:\/\//i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&#39;": "'" };
const decode = (s: string) => s.replace(/&(lt|gt|amp|quot|#39);/g, (m) => ENTITIES[m] ?? m);

/** parseInline handles escapes, `code`, **bold**, [text](url) and ![alt](url). */
export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push({ t: "text", v: decode(text) });
    text = "";
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\" && i + 1 < src.length && /[\\`*_[\]()#!<>-]/.test(src[i + 1])) {
      text += src[i + 1];
      i += 2;
      continue;
    }
    if (ch === "`") {
      let n = 1;
      while (src[i + n] === "`") n++;
      const fence = "`".repeat(n);
      const end = src.indexOf(fence, i + n);
      if (end > 0) {
        flush();
        out.push({ t: "code", v: src.slice(i + n, end) });
        i = end + n;
        continue;
      }
    }
    if (ch === "*" && src[i + 1] === "*") {
      const end = src.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        out.push({ t: "strong", c: parseInline(src.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }
    const isImg = ch === "!" && src[i + 1] === "[";
    if (ch === "[" || isImg) {
      const open = isImg ? i + 1 : i;
      const close = matchBracket(src, open);
      if (close > 0 && src[close + 1] === "(") {
        const paren = src.indexOf(")", close + 2);
        if (paren > 0) {
          const label = src.slice(open + 1, close);
          const href = safeHref(src.slice(close + 2, paren));
          flush();
          if (isImg || !href) {
            out.push(...parseInline(label)); // image or unsafe link: keep only its text
          } else {
            out.push({ t: "link", href, c: parseInline(label) });
          }
          i = paren + 1;
          continue;
        }
      }
    }
    text += ch;
    i++;
  }
  flush();
  return out;
}

function matchBracket(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "\\") {
      i++;
      continue;
    }
    if (s[i] === "[") depth++;
    if (s[i] === "]" && --depth === 0) return i;
    if (s[i] === "\n") return -1;
  }
  return -1;
}

/** parseMarkdown splits text into blocks. */
export function parseMarkdown(md: string): Block[] {
  const lines = md.slice(0, MAX_INPUT).replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (para.length) blocks.push({ t: "p", c: parseInline(para.join(" ")) });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^(`{3,})\s*([\w+-]*)\s*$/.exec(line);
    if (fence) {
      endPara();
      const body: string[] = [];
      let j = i + 1;
      for (; j < lines.length; j++) {
        const close = /^(`{3,})\s*$/.exec(lines[j]);
        if (close && close[1].length >= fence[1].length) break;
        body.push(lines[j]);
      }
      blocks.push({ t: "code", lang: fence[2], v: body.join("\n") });
      i = j;
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      endPara();
      blocks.push({ t: "h", level: h[1].length as 1 | 2 | 3 | 4, c: parseInline(h[2].trim()) });
      continue;
    }
    if (/^>\s?/.test(line)) {
      endPara();
      const q: string[] = [];
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) q.push(lines[i].replace(/^>\s?/, ""));
      i--;
      blocks.push({ t: "quote", c: parseInline(q.join(" ")) });
      continue;
    }
    const item = /^\s*(?:(\d+)[.)]|[-*+])\s+(.*)$/.exec(line);
    if (item) {
      endPara();
      const ordered = item[1] !== undefined;
      const items: Inline[][] = [];
      for (; i < lines.length; i++) {
        const m = /^\s*(?:(\d+)[.)]|[-*+])\s+(.*)$/.exec(lines[i]);
        if (!m || (m[1] !== undefined) !== ordered) break;
        items.push(parseInline(m[2]));
      }
      i--;
      blocks.push({ t: "list", ordered, items });
      continue;
    }
    if (line.trim() === "") {
      endPara();
      continue;
    }
    para.push(line.trim());
  }
  endPara();
  return blocks;
}
