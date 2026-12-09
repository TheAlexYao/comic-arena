import { PACK_SLUG } from "@/lib/packs";
import { hasDb } from "@/lib/server/db";
import { upvotePack } from "@/lib/server/packs";
import { clientIp, refundPackBallot, takePackBallot, takeUpvote, tooMany } from "@/lib/server/rate-limit";
import { ipHash, voterOf } from "@/lib/server/voter";

const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

// Upvote a pack once. The voter is the signed httpOnly voter cookie (handed out by the pack page's GET); a caller
// without one is counted by a hash of its IP instead. This answer never hands out a cookie itself, so a cookieless
// caller keeps the same IP identity on every try. public.pack_upvotes refuses a second vote from either.
export async function POST(req: Request, ctx: RouteContext<"/api/packs/[slug]/upvote">) {
  const { slug } = await ctx.params;
  if (!hasDb()) return Response.json({ error: "Upvotes need the Amplify backend database." }, { status: 503 });
  if (!PACK_SLUG.test(slug)) return Response.json({ error: "No pack with that name." }, { status: 404 });
  const voter = voterOf(req);
  const ip = clientIp(req);
  const budget = await takeUpvote(ip);
  if (!budget.ok) return tooMany(budget, "Easy on the upvotes. Try again later.");
  // At most BALLOT_CAP counted upvotes per pack from one network, ever, whichever identity (cookie or IP) they use.
  const seat = await takePackBallot(ip, slug);
  if (!seat.ok) return tooMany(seat, "This pack already has plenty of upvotes from your network.");
  try {
    const out = await upvotePack(slug, voter.fromCookie ? voter.hash : ipHash(req));
    if (!out?.counted) void refundPackBallot(ip, slug);
    if (!out) return answer({ error: "No pack with that name." }, 404);
    return answer({ upvotes: out.upvotes, counted: out.counted, upvoted: true }, out.counted ? 200 : 409);
  } catch (e) {
    console.error("[packs] upvote failed:", (e as Error).message);
    return answer({ error: "The upvote slipped. Try again." }, 500);
  }
}
