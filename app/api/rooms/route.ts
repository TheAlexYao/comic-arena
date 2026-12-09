import { PACK_SLUG } from "@/lib/packs";
import { cleanName } from "@/lib/rooms";
import { cleanStyle } from "@/lib/styles";
import { packCards } from "@/lib/server/packs";
import { fail, roomRoute } from "@/lib/server/room-api";
import { clientIp, refundRoom, takeJoin, takeRoom, tooMany } from "@/lib/server/rate-limit";
import { createRoom, quickMatch } from "@/lib/server/rooms";

// Open a room: { kind: "1v1" } (private duel), { kind: "quick" } (Quick Match) or { kind: "party" } (a TV host),
// with an optional Style Cartridge (styleId) and Custom Deck Forge pack (pack: slug, checked against the database).
// Answers the caller's room token once; the server keeps only its SHA-256.
export async function POST(req: Request) {
  return roomRoute(null, async () => {
    const body = (await req.json().catch(() => null)) as { kind?: unknown; name?: unknown; styleId?: unknown; pack?: unknown } | null;
    const kind = body?.kind;
    if (kind !== "1v1" && kind !== "quick" && kind !== "party") return fail("Pick 1v1, quick or party.");
    const name = cleanName(body?.name);
    if (kind !== "party" && !name) return fail("Pick a nickname first.");
    const styleId = cleanStyle(body?.styleId);
    if (body?.pack != null && (typeof body.pack !== "string" || !PACK_SLUG.test(body.pack))) return fail("Unknown pack.");
    const pack = typeof body?.pack === "string" ? await packCards(body.pack) : null;
    if (body?.pack && !pack) return fail("That pack was not found.", 404);
    const ip = clientIp(req);

    if (kind === "quick") {
      const join = await takeJoin(ip);
      if (!join.ok) return tooMany(join, "Easy, champ. Too many matches from here. Try again soon.");
      const room = await takeRoom(ip); // spent only if no open lobby takes this player
      if (!room.ok) return tooMany(room, "Too many new rooms from here. Try again in a bit.");
      const out = await quickMatch(name, { styleId, packId: pack?.id ?? null });
      if (!out.created) await refundRoom(ip);
      return Response.json({ code: out.code, token: out.token, playerId: out.playerId, matched: !out.created });
    }

    const budget = await takeRoom(ip);
    if (!budget.ok) return tooMany(budget, "Too many new rooms from here. Try again in a bit.");
    const out = await createRoom({ mode: kind, name, styleId, packId: pack?.id ?? null });
    return Response.json(out);
  });
}
