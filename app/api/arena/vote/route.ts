import { hasDb } from "@/lib/server/db";
import { ArenaError, arenaVote } from "@/lib/server/arena";
import { clientIp, takeArenaVote, tooMany } from "@/lib/server/rate-limit";
import { voterOf, withVoter } from "@/lib/server/voter";

// One crowd vote per spectator per round, only while the round's vote is open. The spectator is the signed voter
// cookie, which must already have a heartbeat on this match; each IP also has an hourly vote budget.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: "The AI Arena needs the Amplify backend database." }, { status: 503 });
  const voter = voterOf(req);
  const body = (await req.json().catch(() => null)) as { matchId?: unknown; round?: unknown; choice?: unknown } | null;
  const round = body?.round === 1 ? 1 : body?.round === 2 ? 2 : null;
  const choice = body?.choice === "a" ? "a" : body?.choice === "b" ? "b" : null;
  if (typeof body?.matchId !== "string" || !UUID.test(body.matchId) || !round || !choice) return withVoter(voter, { error: "Pick LEFT or RIGHT." }, { status: 400 });
  if (!voter.fromCookie) return withVoter(voter, { error: "Tune in to the live battle before you vote." }, { status: 403 });
  const budget = await takeArenaVote(clientIp(req));
  if (!budget.ok) return tooMany(budget, "That is a lot of votes from one place. Give the crowd a turn.");
  try {
    return withVoter(voter, await arenaVote(voter.hash, body.matchId, round, choice));
  } catch (e) {
    if (e instanceof ArenaError) return withVoter(voter, { error: e.message }, { status: e.status });
    console.error("[arena] vote failed:", (e as Error).message);
    return withVoter(voter, { error: "Your vote fell off the stage. Try again." }, { status: 500 });
  }
}
