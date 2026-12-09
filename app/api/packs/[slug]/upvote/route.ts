import { PACK_SLUG } from "@/lib/packs";
import { hasDb } from "@/lib/server/db";
import { upvotePack } from "@/lib/server/packs";
import { clientIp, takeUpvote, tooMany } from "@/lib/server/rate-limit";
import { ipHash, voterOf, withVoter } from "@/lib/server/voter";

// Upvote a pack once. The voter is the signed httpOnly voter cookie; a caller without one is counted by a hash
// of its IP instead (and gets a cookie for next time). public.pack_upvotes refuses a second vote from either.
export async function POST(req: Request, ctx: RouteContext<"/api/packs/[slug]/upvote">) {
  const { slug } = await ctx.params;
  if (!hasDb()) return Response.json({ error: "Upvotes need the Amplify backend database." }, { status: 503 });
  if (!PACK_SLUG.test(slug)) return Response.json({ error: "No pack with that name." }, { status: 404 });
  const voter = voterOf(req);
  const budget = await takeUpvote(clientIp(req));
  if (!budget.ok) return tooMany(budget, "Easy on the upvotes. Try again later.");
  try {
    const out = await upvotePack(slug, voter.fromCookie ? voter.hash : ipHash(req));
    if (!out) return withVoter(voter, { error: "No pack with that name." }, { status: 404 });
    return withVoter(voter, { upvotes: out.upvotes, counted: out.counted, upvoted: true }, out.counted ? {} : { status: 409 });
  } catch (e) {
    console.error("[packs] upvote failed:", (e as Error).message);
    return withVoter(voter, { error: "The upvote slipped. Try again." }, { status: 500 });
  }
}
