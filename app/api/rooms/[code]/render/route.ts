import { DAILY_CAP_MESSAGE, dailyMatchesLeft, PRESS_BUSY_MESSAGE } from "@/lib/server/rate-limit";
import { keepalive, roomRoute, tokenOf } from "@/lib/server/room-api";
import { renderRound } from "@/lib/server/room-press";
import { loadRoom, whoIs } from "@/lib/server/rooms";

// Render and judge the current round. Every screen in the room calls this when it sees a render step; the room's
// lease lets exactly one call do the paid work and the rest answer { busy: true } at once. If the call doing the
// work dies, its lease runs out and the next call takes over, redrawing only the panels that are still missing.
// The first lease of each render step spends one match from the site's daily budget (DAILY_MATCH_CAP, shared with
// Quick Play) in the same transaction as the lease; once that is spent, every call answers 429 and the room waits
// without making any AI call. If Postgres cannot check the budget, the call answers 503 and no AI call is made.
export const maxDuration = 60;

const capped = () => Response.json({ error: DAILY_CAP_MESSAGE, capped: true }, { status: 429 });
const pressBusy = () => Response.json({ error: PRESS_BUSY_MESSAGE }, { status: 503, headers: { "retry-after": "15" } });

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/render">) {
  const started = Date.now();
  const { code } = await ctx.params;
  return roomRoute(code, async () => {
    const snap = await loadRoom(code);
    if (!snap) return Response.json({ error: "No room with that code." }, { status: 404 });
    const who = whoIs(snap, tokenOf(req));
    if (!who.player && !who.isHost) return Response.json({ error: "You are not in this room." }, { status: 401 });
    if (snap.room.status !== "r1_render" && snap.room.status !== "r2_render") return Response.json({ busy: true });
    if (snap.room.lock_until && snap.room.lock_until.getTime() > Date.now()) return Response.json({ busy: true });
    // A render step that has not started yet needs room in today's budget; this peek spends nothing. The atomic
    // take happens inside renderRound(), in the lease's own transaction, which also covers a race past this check.
    if (snap.room.press_attempts === 0) {
      const left = await dailyMatchesLeft();
      if (left === "spent") return capped();
      if (left === "unavailable") return pressBusy();
    }
    return keepalive(
      async () => {
        const result = await renderRound(code, started);
        if (result === "capped") return { error: DAILY_CAP_MESSAGE, capped: true };
        if (result === "unavailable") return { error: PRESS_BUSY_MESSAGE, unavailable: true };
        return { result };
      },
      (e) => {
        console.error(`[room] ${code} render failed:`, (e as Error).message);
        return { error: "The printing press jammed. Retrying..." };
      },
    );
  });
}
