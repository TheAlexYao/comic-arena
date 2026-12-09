import { cleanName } from "@/lib/rooms";
import { fail, roomRoute } from "@/lib/server/room-api";
import { clientIp, takeJoin, tooMany } from "@/lib/server/rate-limit";
import { joinRoom } from "@/lib/server/rooms";

// Join a room's lobby with a nickname. No account: the answer carries this player's token, kept only on their device.
export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/join">) {
  const { code } = await ctx.params;
  return roomRoute(code, async () => {
    const body = (await req.json().catch(() => null)) as { name?: unknown } | null;
    const name = cleanName(body?.name);
    if (!name) return fail("Pick a nickname first.");
    const budget = await takeJoin(clientIp(req));
    if (!budget.ok) return tooMany(budget, "Too many joins from here. Try again soon.");
    return Response.json(await joinRoom(code, name));
  });
}
