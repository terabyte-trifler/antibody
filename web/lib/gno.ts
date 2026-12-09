// Typed RPC client for Gno.land (FR-F-02): vm/qeval for JSON getters,
// vm/qrender for Render(), vm/qfile for source, and the latest block height.
// Works in Node (server components) and the browser.
import { z } from "zod";
import { envelope } from "./types";

export class GnoError extends Error {}

const enc = new TextEncoder();
const toHex = (s: string) =>
  Array.from(enc.encode(s), (b) => b.toString(16).padStart(2, "0")).join("");

function b64decode(s: string): string {
  if (typeof Buffer !== "undefined") return Buffer.from(s, "base64").toString("utf8");
  const bin = atob(s);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export async function abciQuery(rpc: string, path: string, data: string, init?: RequestInit): Promise<string> {
  const url = `${rpc}/abci_query?path=%22${encodeURIComponent(path)}%22&data=0x${toHex(data)}`;
  const res = await fetch(url, init);
  if (!res.ok) throw new GnoError(`${path}: HTTP ${res.status}`);
  const body = await res.json();
  const r = body?.result?.response?.ResponseBase;
  if (!r) throw new GnoError(`${path}: malformed response`);
  if (r.Error) throw new GnoError(r.Log || JSON.stringify(r.Error));
  return r.Data ? b64decode(r.Data) : "";
}

/**
 * vm/qeval renders values the Gno way: a string comes back as
 * `("..." string)` with Go quoting. Go quoting can contain \x.., \a, \v and
 * \U........ escapes that JSON.parse rejects, so decode it by hand.
 */
export function unquoteGnoString(raw: string): string {
  const m = raw.trim().match(/^\(("(?:[^"\\]|\\.)*")\s+string\)$/s);
  if (!m) throw new GnoError(`not a Gno string value: ${raw.slice(0, 80)}`);
  return unquoteGo(m[1]);
}

export function unquoteGo(lit: string): string {
  const body = lit.slice(1, -1);
  const bytes: number[] = [];
  const pushStr = (s: string) => bytes.push(...enc.encode(s));
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c !== "\\") {
      const cp = body.codePointAt(i)!;
      pushStr(String.fromCodePoint(cp));
      if (cp > 0xffff) i++;
      continue;
    }
    const e = body[++i];
    const simple: Record<string, string> = { a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", '"': '"', "'": "'" };
    if (e in simple) pushStr(simple[e]);
    else if (e === "x") { bytes.push(parseInt(body.slice(i + 1, i + 3), 16)); i += 2; }
    else if (e === "u") { pushStr(String.fromCodePoint(parseInt(body.slice(i + 1, i + 5), 16))); i += 4; }
    else if (e === "U") { pushStr(String.fromCodePoint(parseInt(body.slice(i + 1, i + 9), 16))); i += 8; }
    else if (e >= "0" && e <= "7") { bytes.push(parseInt(body.slice(i, i + 3), 8)); i += 2; }
    else throw new GnoError(`bad escape \\${e}`);
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

export class GnoClient {
  constructor(private rpc: string, private init?: RequestInit) {}

  /** Evaluates `<realm>.<expr>` and returns the raw Gno-formatted result. */
  qeval(realm: string, expr: string) {
    return abciQuery(this.rpc, "vm/qeval", `${realm}.${expr}`, this.init);
  }

  /** Calls a JSON getter and validates its {"height","data"} envelope. */
  async json<T extends z.ZodTypeAny>(realm: string, expr: string, data: T) {
    const text = unquoteGnoString(await this.qeval(realm, expr));
    const parsed = envelope(data).safeParse(JSON.parse(text));
    if (!parsed.success) throw new GnoError(`${realm}.${expr}: ${parsed.error.message}`);
    return parsed.data as { height: number; data: z.infer<T> };
  }

  render(realm: string, path = "") {
    return abciQuery(this.rpc, "vm/qrender", `${realm}:${path}`, this.init);
  }

  /** Lists files when given a package path, or returns one file's source. */
  file(pathOrFile: string) {
    return abciQuery(this.rpc, "vm/qfile", pathOrFile, this.init);
  }

  async height(): Promise<number> {
    const res = await fetch(`${this.rpc}/status`, this.init);
    const body = await res.json();
    return Number(body.result.sync_info.latest_block_height);
  }
}
