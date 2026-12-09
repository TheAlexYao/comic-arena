import { MAX_PLAYERS } from "@/lib/rooms";
import { roomRoute, tokenOf } from "@/lib/server/room-api";
import { buildView, tick, touch, whoIs } from "@/lib/server/rooms";

// The room as the caller sees it, polled every 1.5 seconds. Each poll also applies any step that is due
// (the draw clock, the vote clock, the Quick Match AI Rival). Without a valid token it answers only whether the
// room exists and can be joined, for the join screen; with a token that matches nobody it answers 401.
export async function GET(req: Request, ctx: RouteContext<"/api/rooms/[code]">) {
  const { code } = await ctx.params;
  return roomRoute(code, async () => {
    const snap = await tick(code);
    if (!snap) return Response.json({ error: "No room with that code." }, { status: 404 });
    const token = tokenOf(req);
    const who = whoIs(snap, token);
    if (!who.player && !who.isHost) {
      // No token: the join screen asking what this room is (200). A token that matches nobody here: 401.
      return Response.json(
        { code, mode: snap.room.mode, status: snap.room.status, players: snap.players.length, joinable: snap.room.status === "lobby" && snap.players.length < MAX_PLAYERS[snap.room.mode], ...(token ? { error: "You are not in this room." } : {}) },
        { status: token ? 401 : 200, headers: { "cache-control": "no-store" } },
      );
    }
    if (who.player) void touch(who.player.id);
    return Response.json(buildView(snap, who), { headers: { "cache-control": "no-store" } });
  });
}
