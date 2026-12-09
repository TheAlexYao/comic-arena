import { fail, roomRoute, tokenOf } from "@/lib/server/room-api";
import { act, GRACE_SECONDS, loadRoom, whoIs } from "@/lib/server/rooms";
import { putObject } from "@/lib/server/storage";

// Player and host actions. Every one is checked against the caller's hashed token and the room's current step
// inside one locked transaction (lib/server/rooms.ts), so a client can never act for another player, vote twice,
// vote for itself, play a card it was not dealt or lock in after the clock.
export const maxDuration = 20;

const MAX_SKETCH_BYTES = 1_500_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Body = { type?: unknown; round?: unknown; whiteCardId?: unknown; bubble?: unknown; sketch?: unknown; submissionId?: unknown };

export async function POST(req: Request, ctx: RouteContext<"/api/rooms/[code]/action">) {
  const { code } = await ctx.params;
  return roomRoute(code, async () => {
    const body = (await req.json().catch(() => null)) as Body | null;
    const token = tokenOf(req);
    const type = body?.type;
    if (type === "start" || type === "add_bot" || type === "ready" || type === "next") {
      await act(code, token, { type });
      return Response.json({ ok: true });
    }
    if (type === "vote") {
      if (typeof body?.submissionId !== "string" || !UUID.test(body.submissionId)) return fail("Pick a panel.");
      await act(code, token, { type, submissionId: body.submissionId });
      return Response.json({ ok: true });
    }
    if (type !== "submit") return fail("Unknown action.");

    const round = body?.round === 2 ? 2 : body?.round === 1 ? 1 : null;
    if (!round) return fail("Missing round.");
    // The card must be one this player was dealt (checked below and again under the room lock), pack cards included.
    if (body?.whiteCardId != null && (typeof body.whiteCardId !== "string" || body.whiteCardId.length > 40)) return fail("Unknown White Card.");
    if (body?.bubble != null && typeof body.bubble !== "string") return fail("Speech bubble must be text.");
    if (body?.sketch != null && typeof body.sketch !== "string") return fail("Sketch must be a data URL.");
    const bubble = String(body?.bubble ?? "").replace(/\s+/g, " ").trim().slice(0, 70);

    let sketch: { type: string; body: Buffer; ext: string } | null = null;
    if (body?.sketch) {
      const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.sketch as string);
      if (!m) return fail("Sketch must be a PNG, JPEG or WebP data URL.");
      const buf = Buffer.from(m[2], "base64");
      if (buf.length > MAX_SKETCH_BYTES) return fail("Sketch is too large.", 413);
      sketch = { type: `image/${m[1]}`, body: buf, ext: m[1] === "jpeg" ? "jpg" : m[1] };
    }

    // Every check runs before anything is stored; act() checks again under the room lock.
    const snap = await loadRoom(code);
    if (!snap) return fail("No room with that code.", 404);
    const { player } = whoIs(snap, token);
    if (!player || player.is_bot) return fail("You are not in this room.", 401);
    const { room } = snap;
    if (room.status !== `r${round}_draw`) return fail("This round is not taking panels any more.", 409);
    if (room.round_deadline_at && Date.now() > room.round_deadline_at.getTime() + GRACE_SECONDS * 1000) return fail("Time ran out for this round.", 409);
    if (snap.subs.some((x) => x.round === round && x.player_id === player.id)) return fail("You already locked in this round.", 409);
    if (body?.whiteCardId && !player.hand_ids.includes(body.whiteCardId as string)) return fail("That card is not in your hand.");

    // A fresh key per attempt, so two racing LOCK INs can never overwrite the sketch of the one that is accepted.
    // The checks above stop repeated uploads once a panel is locked in.
    let sketchKey: string | null = null;
    if (sketch) {
      sketchKey = `sketches/${room.match_id}/r${round}-${player.id.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}.${sketch.ext}`;
      await putObject(sketchKey, sketch.body, sketch.type);
    }
    await act(code, token, { type: "submit", round, whiteCardId: (body?.whiteCardId as string | null) ?? null, bubble, sketchKey });
    return Response.json({ ok: true });
  });
}
