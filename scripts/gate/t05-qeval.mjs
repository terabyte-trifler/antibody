// T-05: call a JSON-returning read function through vm/qeval from Node and
// check the JSON survives intact. Usage: node t05-qeval.mjs <rpc> <realmPath>
const [rpc = "http://127.0.0.1:26657", realm] = process.argv.slice(2);
if (!realm) { console.error("usage: t05-qeval.mjs <rpc> <realmPath>"); process.exit(2); }

async function qeval(expr) {
  const data = Buffer.from(`${realm}.${expr}`).toString("hex");
  const res = await fetch(`${rpc}/abci_query?path="vm/qeval"&data=0x${data}`);
  const r = (await res.json()).result.response.ResponseBase;
  if (r.Error) throw new Error(r.Log || JSON.stringify(r.Error));
  return Buffer.from(r.Data, "base64").toString();
}

// qeval returns Gno-formatted values: ("..." string). Unquote the Go literal.
export function unquoteGnoString(raw) {
  const m = raw.trim().match(/^\((".*")\s+string\)$/s);
  if (!m) throw new Error(`not a Gno string value: ${raw.slice(0, 80)}`);
  return JSON.parse(m[1]); // Go-quoted ASCII strings are valid JSON strings
}

const raw = await qeval("InfoJSON()");
const parsed = JSON.parse(unquoteGnoString(raw));
const ok = Number.isInteger(parsed.height) && parsed.height > 0 &&
  parsed.data?.note === 'TEST ONLY "gate" realm';
console.log(JSON.stringify({ raw, parsed, ok }));
process.exit(ok ? 0 : 1);
