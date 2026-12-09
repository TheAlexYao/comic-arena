import { hasDb } from "@/lib/server/db";
import { arenaState } from "@/lib/server/arena";
import { voterOf, withVoter } from "@/lib/server/voter";

// The shared live AI Arena match, polled every 2 seconds by each open /watch tab. Records the spectator's
// heartbeat (the live WATCHING count) and answers whether a step is due. It never calls an AI model.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!hasDb()) return Response.json({ error: "The AI Arena needs the Amplify backend database." }, { status: 503 });
  const voter = voterOf(req);
  try {
    return withVoter(voter, await arenaState(voter.hash, voter.fromCookie));
  } catch (e) {
    console.error("[arena] state failed:", (e as Error).message);
    return withVoter(voter, { error: "The broadcast truck lost signal. Retrying..." }, { status: 500 });
  }
}
