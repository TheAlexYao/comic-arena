import { keepalive, roomRoute, tokenOf } from "@/lib/server/room-api";
import { publishRoom } from "@/lib/server/room-press";
import { loadRoom, whoIs } from "@/lib/server/rooms";

// Print the room's final 2-panel strip (the Critic's last word, S3, the public gallery). Lease-guarded like render.
export const maxDuration = 30;

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/publish">) {
  const { code } = await ctx.params;
  return roomRoute(code, async () => {
    const snap = await loadRoom(code);
    if (!snap) return Response.json({ error: "No room with that code." }, { status: 404 });
    const who = whoIs(snap, tokenOf(req));
    if (!who.player && !who.isHost) return Response.json({ error: "You are not in this room." }, { status: 401 });
    if (snap.room.comic_id) return Response.json({ result: "done", comicId: snap.room.comic_id });
    if (snap.room.status !== "publishing" || (snap.room.lock_until && snap.room.lock_until.getTime() > Date.now())) return Response.json({ busy: true });
    return keepalive(
      async () => ({ result: await publishRoom(code) }),
      (e) => {
        console.error(`[room] ${code} publish failed:`, (e as Error).message);
        return { error: "The comic would not print. Retrying..." };
      },
    );
  });
}
