import { hasDb } from "@/lib/server/db";
import { keepalive } from "@/lib/server/room-api";
import { planAdvance } from "@/lib/server/arena";
import { voterOf, withVoter } from "@/lib/server/voter";

// Move the shared AI Arena match one step: start the next battle, render a round, lock a crowd vote, or publish
// the strip. Called by spectators' screens when /api/arena/state says a step is due. Exactly one call wins each
// step's lease and does the paid work (streaming keepalive spaces so the ~25s gateway cutoff never fires); every
// other call answers { result: "busy" } at once. A new battle needs a spectator on /watch and the global cooldown.
export const maxDuration = 60;

export async function POST(req: Request) {
  const started = Date.now();
  if (!hasDb()) return Response.json({ error: "The AI Arena needs the Amplify backend database." }, { status: 503 });
  const voter = voterOf(req);
  try {
    const plan = await planAdvance(voter.hash, voter.fromCookie);
    if ("now" in plan) return withVoter(voter, { result: plan.now });
    return keepalive(
      async () => ({ result: await plan.run(started) }),
      (e) => {
        console.error("[arena] advance failed:", (e as Error).message);
        return { error: "The printing press jammed. The next spectator ping retries it." };
      },
    );
  } catch (e) {
    console.error("[arena] advance failed:", (e as Error).message);
    return withVoter(voter, { error: "The broadcast truck lost signal. Retrying..." }, { status: 500 });
  }
}
