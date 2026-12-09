import { CORE_DECK, type Deck } from "@/lib/deck";
import { QUICK_MATCH_ID } from "@/lib/server/comics";
import { isPackCard, PACK_SLUG } from "@/lib/packs";
import { cleanStyle, type StyleId } from "@/lib/styles";
import { judgeStrips, writePlayerStrip, writeRivalStrip } from "@/lib/server/comedy";
import { renderDeadline, renderStrip, type ImageRef } from "@/lib/server/gemini";
import { fourPanelPrompt } from "@/lib/server/prompts";
import { clientIp, DAILY_CAP_MESSAGE, dailyDenied, refundDaily, refundRound, takeDailyMatch, takeRound } from "@/lib/server/rate-limit";
import { countPlayOnce, deckOf, packCards } from "@/lib/server/packs";
import { recordRoundOnce } from "@/lib/server/stats";
import { getJson, putJsonOnce } from "@/lib/server/storage";
import { storeStrip } from "@/lib/server/strips";
import type { PanelResult, RoundResult } from "@/lib/types";

// The Quick Play Full 4-Panel Comic Showdown: one round, two complete strips. Everything that can run at once does:
//   player 4-panel script (Showrunner) -> player 2K strip render ─┐
//   rival 4-panel script (Showrunner) --> rival 2K strip render ──┴-> blind Comic Critic (both whole strips) -> stored result
export const maxDuration = 60;

const MAX_SKETCH_BYTES = 1_500_000;

interface Body {
  matchId?: string;
  round?: number;
  blackCardId?: string;
  whiteCardId?: string | null;
  handIds?: string[];
  bubble?: string;
  sketch?: string | null;
  packSlug?: string | null; // the Custom Deck Forge pack to play
  styleId?: string; // the Style Cartridge
}

const bad = (message: string, status = 400) => Response.json({ error: message }, { status });

export async function POST(req: Request) {
  const started = Date.now(); // the 60-second function limit counts from here, storage reads included
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return bad("Send JSON.");
  }

  const matchId = String(body.matchId ?? "");
  // room-... and arena-... ids belong to 1V1/Party and the AI Arena, so Quick Play can never write under them.
  if (!QUICK_MATCH_ID.test(matchId)) return bad("Missing match id.");
  // A match is one 4-panel round now; the old Round 2 is gone for every new match.
  if (body.round != null && body.round !== 1) return bad("Matches are one 4-panel round now. Start a new match.", 409);
  const bubble = String(body.bubble ?? "").replace(/\s+/g, " ").trim().slice(0, 70);
  if (body.whiteCardId != null && typeof body.whiteCardId !== "string") return bad("Unknown White Card.");
  if (body.bubble != null && typeof body.bubble !== "string") return bad("Speech bubble must be text.");
  if (body.sketch != null && typeof body.sketch !== "string") return bad("Sketch must be a data URL.");
  if (body.packSlug != null && (typeof body.packSlug !== "string" || !PACK_SLUG.test(body.packSlug))) return bad("Unknown pack.");

  // A finished round is never regenerated or overwritten: asking again returns the stored result,
  // and a published comic is closed for good.
  if (await getJson(`comics/${matchId}.json`)) return bad("This comic is already published. Start a new match.", 409);
  const existing = await getJson<RoundResult>(`rounds/${matchId}/r1.json`);
  if (existing) return Response.json(existing);

  const packSlug = body.packSlug ?? null;
  const styleId: StyleId = cleanStyle(body.styleId);
  const pack = packSlug ? await packCards(packSlug) : null;
  if (packSlug && !pack) return bad("That pack was not found.", 404);
  const deck: Deck = pack ? deckOf(pack) : CORE_DECK;
  const white = body.whiteCardId ? deck.findWhite(body.whiteCardId) : undefined;
  if (body.whiteCardId && !white) return bad("Unknown White Card.");
  // The player's hand only steers which cards the Rival may draw; it must be a short list of real card ids.
  const handIds = body.handIds ?? [];
  if (!Array.isArray(handIds) || handIds.length > 6 || !handIds.every((id) => typeof id === "string" && deck.findWhite(id))) {
    return bad("Unknown hand.");
  }
  // The client names its Black Card by id and never sends prompt text.
  const black = body.blackCardId ? deck.findBlack(body.blackCardId) : undefined;
  if (!black) return bad("Unknown Black Card.");
  const card = black.text;

  let sketch: ImageRef | null = null;
  if (body.sketch) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.sketch);
    if (!m) return bad("Sketch must be a PNG, JPEG or WebP data URL.");
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > MAX_SKETCH_BYTES) return bad("Sketch is too large.", 413);
    sketch = { type: `image/${m[1]}`, body: buf };
  }

  const ip = clientIp(req);
  const budget = await takeRound(ip);
  if (!budget.ok) {
    return Response.json(
      { error: `The presses need a breather. You can play another round in about ${Math.ceil(budget.retryAfterSec / 60)} min.` },
      { status: 429, headers: { "retry-after": String(budget.retryAfterSec) } },
    );
  }
  // The site-wide daily budget, shared with 1V1/Party renders. Taken last, after every check that could reject the
  // request, so a malformed or cached request never spends it; if it is spent, the player keeps their hourly round.
  // If Postgres cannot be reached the take fails closed (503) and no paid call runs.
  const daily = await takeDailyMatch();
  if (!daily.ok) {
    await refundRound(ip); // never throws, so the 429/503 below always goes out
    return dailyDenied(daily, DAILY_CAP_MESSAGE);
  }

  const t0 = Date.now();
  const timings: Record<string, number> = {};
  const degraded: string[] = [];
  const mark = (k: string) => (timings[k] = Date.now() - t0);
  const nonce = crypto.randomUUID().slice(0, 8); // each attempt writes fresh keys, so a retry never replaces a strip another record points at
  const until = renderDeadline(started);
  let drawing = false; // once an image render has started, the round stays spent even if the match fails

  const play = async (): Promise<RoundResult> => {
    const fill = white?.text ?? null;
    // The player's strip: the Showrunner writes four beats around their card, sketch and bubble, then Nano Banana 3 draws it.
    const playerScript = writePlayerStrip({ card, fill, bubble, sketch }).then((s) => (mark("playerScript"), s));
    const playerStrip = playerScript.then(({ script }) =>
      ((drawing = true), renderStrip(fourPanelPrompt({ script, styleId, hasSketch: Boolean(sketch) }), sketch ? [sketch] : [], until))
        .then((img) => (mark("playerRender"), storeStrip(`panels/${matchId}/r1-a-${nonce}`, img).then((s) => ({ ...s, model: img.model }))))
        .then((s) => (mark("playerStored"), s)),
    );
    // The Rival picks from its own hand (never the player's cards), or now and then goes freestyle, then draws.
    const rivalHand = deck.dealHand([...handIds, ...(white ? [white.id] : [])]);
    const rivalScript = writeRivalStrip({ card, hand: rivalHand }).then((s) => (mark("rivalScript"), s));
    const rivalStrip = rivalScript.then(({ script }) =>
      ((drawing = true), renderStrip(fourPanelPrompt({ script, styleId, hasSketch: false }), [], until))
        .then((img) => (mark("rivalRender"), storeStrip(`panels/${matchId}/r1-b-${nonce}`, img).then((s) => ({ ...s, model: img.model }))))
        .then((s) => (mark("rivalStored"), s)),
    );
    // If one render fails, Promise.all rejects at once; keep the other from surfacing as an unhandled rejection.
    playerStrip.catch(() => {});
    rivalStrip.catch(() => {});
    const [pa, pb, mine, rival] = await Promise.all([playerStrip, rivalStrip, playerScript, rivalScript]);

    // Blind judging happens inside judgeStrips(): the entries are shuffled and nothing says who made either.
    const verdict = await judgeStrips({
      card,
      entries: [
        { image: pa.preview, fill, bubble: mine.script.panels[3].dialogue, title: mine.script.title },
        { image: pb.preview, fill: rival.card?.text ?? null, bubble: rival.script.panels[3].dialogue, title: rival.script.title },
      ],
      crowd: false,
      deadlineMs: 54_000 - (Date.now() - started), // leaves time to save inside the 60-second limit; too little left gets the canned verdict
    });
    mark("critic");
    if (!mine.model) degraded.push("playerScript");
    if (!rival.model) degraded.push("rivalScript");
    if (verdict.degraded) degraded.push("critic");
    mark("total");

    const rivalCard = rival.card?.text ?? null;
    const strip = (side: "a" | "b", who: string, s: typeof pa, script: typeof mine.script, whiteCard: string | null, i: 0 | 1, gag?: string): PanelResult => ({
      side,
      who,
      format: "strip4",
      imageUrl: s.imageUrl,
      thumbUrl: s.thumbUrl,
      script,
      bubble: script.panels[3].dialogue,
      whiteCard,
      ...(gag ? { gag } : {}),
      narrator: "", // 4-panel strips have no narrator bar: the reader meets the strip cold at Panel 1
      scores: verdict.scores[i],
    });
    const a = strip("a", "YOU", pa, mine.script, fill, 0);
    const b = strip("b", "AI RIVAL", pb, rival.script, rivalCard, 1, rival.card ? undefined : `FREESTYLE: ${rival.fill}`);
    // Ties go to the human.
    const winner = a.scores.total >= b.scores.total ? "a" : "b";
    const models = {
      playerScript: mine.model ?? "canned",
      rivalScript: rival.model ?? "canned",
      critic: verdict.model ?? "canned",
      playerStrip: pa.model,
      rivalStrip: pb.model,
    };
    const result: RoundResult = {
      matchId,
      round: 1,
      format: "strip4",
      multiplier: 1,
      blackCard: card,
      twistCard: null,
      a,
      b,
      winner,
      roast: verdict.roast,
      canonImageUrl: null,
      timings,
      models,
      degraded,
      blindOrder: verdict.order[0] === 0 ? "ab" : "ba",
      styleId,
      packSlug,
      lastWords: verdict.lastWords as [string, string],
    };
    // Write-once: if a racing request for the same match stored its result first, that one stands and is returned.
    if (!(await putJsonOnce(`rounds/${matchId}/r1.json`, result))) {
      const stored = await getJson<RoundResult>(`rounds/${matchId}/r1.json`);
      if (stored) return stored;
      throw new Error("round result was reported stored but could not be read back");
    }
    // Pack cards stay out of the core deck's win-rates; a pack match counts once toward its play count.
    const core = (id: string | null | undefined) => (isPackCard(id) ? null : id);
    await recordRoundOnce(`quick:${matchId}:r1`, [core(white?.id), core(rival.card?.id)], [core(winner === "a" ? white?.id : rival.card?.id)]);
    if (pack) await countPlayOnce(pack.id, `pack:quick:${matchId}`);
    console.info(`[round] ${matchId} strip4 timings=${JSON.stringify(timings)} models=${JSON.stringify(models)} archetypes=${mine.script.archetype ?? "canned"},${rival.script.archetype ?? "canned"} rivalFreestyle=${!rival.card} blind=${result.blindOrder} degraded=${degraded.join(",") || "none"}`);
    return result;
  };

  // The hosting gateway cuts off a response that sends nothing for about 25 seconds, and a showdown takes longer.
  // So the answer streams: a space every few seconds (JSON allows leading whitespace), then the result, or
  // `{ "error" }` if the round failed after the stream started.
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      const write = (s: string) => {
        try {
          c.enqueue(enc.encode(s));
        } catch {} // the player closed the page; the round still finishes and is stored
      };
      write(" ");
      const beat = setInterval(() => write(" "), 4_000);
      try {
        write(JSON.stringify(await play()));
      } catch (e) {
        if (!drawing) {
          // nothing was drawn yet, so the player keeps the round and the site keeps its daily budget
          // Both refunds never throw; the daily one gives back to the exact UTC-day bucket that was charged.
          await Promise.all([refundRound(ip), refundDaily(daily)]);
        }
        console.error("[round] failed:", (e as Error).message);
        write(JSON.stringify({ error: "The printing press jammed while inking your comic. Hit TRY AGAIN." }));
      } finally {
        clearInterval(beat);
        try {
          c.close();
        } catch {}
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/json", "cache-control": "no-store", "x-rounds-remaining": String(budget.remaining) } });
}
