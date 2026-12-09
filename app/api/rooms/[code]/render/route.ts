import { keepalive, roomRoute, tokenOf } from "@/lib/server/room-api";
import { renderRound } from "@/lib/server/room-press";
import { loadRoom, whoIs } from "@/lib/server/rooms";

// Render and judge the current round. Every screen in the room calls this when it sees a render step; the room's
// lease lets exactly one call do the paid work and the rest answer { busy: true } at once. If the call doing the
// work dies, its lease runs out and the next call takes over, redrawing only the panels that are still missing.
export const maxDuration = 60;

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
    return keepalive(
      async () => ({ result: await renderRound(code, started) }),
      (e) => {
        console.error(`[room] ${code} render failed:`, (e as Error).message);
        return { error: "The printing press jammed. Retrying..." };
      },
    );
  });
}
