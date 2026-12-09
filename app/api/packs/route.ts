import { cleanSort } from "@/lib/packs";
import { hasDb } from "@/lib/server/db";
import { listPacks } from "@/lib/server/packs";

// The Community Packs grid: featured, popular or new.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!hasDb()) return Response.json({ packs: [] });
  const sort = cleanSort(new URL(req.url).searchParams.get("sort"));
  try {
    return Response.json({ sort, packs: await listPacks(sort) }, { headers: { "cache-control": "public, max-age=10, s-maxage=15" } });
  } catch (e) {
    console.error("[packs] list failed:", (e as Error).message);
    return Response.json({ error: "The pack shelf collapsed. Try again." }, { status: 500 });
  }
}
