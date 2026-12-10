// GET /api/lab?addr=g1...: Attack Lab state for the client runner to poll
// (FR-F-23, FR-F-24). Public chain data only.
import { getLabState } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const addr = new URL(req.url).searchParams.get("addr") ?? "";
  return Response.json(await getLabState(addr), { headers: { "Cache-Control": "no-store" } });
}
