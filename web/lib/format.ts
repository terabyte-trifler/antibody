/** g1jg8m…sqf5 */
export const shortAddr = (a: string) => (a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/** gno.land/r/g1jg8m…/vaulta -> r/g1jg8m…sqf5/vaulta */
export function shortPath(p: string) {
  const m = p.match(/^gno\.land\/([pr])\/(g1[0-9a-z]+)\/(.+)$/);
  return m ? `${m[1]}/${shortAddr(m[2])}/${m[3]}` : p.replace(/^gno\.land\//, "");
}

export const shortHash = (h: string) => (h.length > 12 ? `${h.slice(0, 8)}…` : h);

/** ugnot -> "4,100 GNOT" */
export const gnot = (ugnot: number) => `${(ugnot / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 })} GNOT`;
