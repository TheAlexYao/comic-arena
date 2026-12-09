import { getPack, hasUpvoted } from "@/lib/server/packs";
import { voterOf } from "@/lib/server/voter";

// One pack with all 16 cards, for ?pack=<slug> in Quick Play and the pack page.
export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: RouteContext<"/api/packs/[slug]">) {
  const { slug } = await ctx.params;
  try {
    const pack = await getPack(slug);
    if (!pack) return Response.json({ error: "No pack with that name." }, { status: 404 });
    const voter = voterOf(req);
    const upvoted = voter.fromCookie ? await hasUpvoted(pack.id, voter.hash) : false;
    return Response.json({ pack, upvoted }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("[packs] read failed:", (e as Error).message);
    return Response.json({ error: "The pack shelf collapsed. Try again." }, { status: 500 });
  }
}
