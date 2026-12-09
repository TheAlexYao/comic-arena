import { CORE_DECK, type Deck } from "@/lib/deck";
import { QUICK_MATCH_ID } from "@/lib/server/comics";
import { isPackCard, PACK_SLUG } from "@/lib/packs";
import { cleanStyle, type StyleId } from "@/lib/styles";
import { judge, punchUpPlayerVisual, rivalMove } from "@/lib/server/comedy";
import { renderPanel, type ImageRef } from "@/lib/server/gemini";
import { NEXT_FALLBACK, narratorFallback } from "@/lib/narrator";
import { panelStory, panelPrompt } from "@/lib/server/prompts";
import { clientIp, refundRound, takeRound } from "@/lib/server/rate-limit";
import { countPlayOnce, deckOf, packCards } from "@/lib/server/packs";
import { recordRoundOnce } from "@/lib/server/stats";
import { getJson, putJsonOnce, putMedia, readMediaUrl } from "@/lib/server/storage";
import type { PanelResult, RoundResult } from "@/lib/types";

// One round of the Comedy Showdown. Everything that can run at once does:
//   "Yes, And..." boost -> player panel render ─┐
//   rival move ---------> rival panel render ───┴-> Comic Critic (vision, blind A/B: scores, captions, Round 2 continuation) -> stored round result
export const maxDuration = 60;

const MAX_SKETCH_BYTES = 1_500_000;
const ext = (type: string) => (type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png");

interface Body {
  matchId?: string;
  round?: number;
  blackCardId?: string;
  whiteCardId?: string | null;
  handIds?: string[];
  bubble?: string;
  sketch?: string | null;
  packSlug?: string | null; // Round 1: the Custom Deck Forge pack to play (Round 2 reads it from Round 1)
  styleId?: string; // Round 1: the Style Cartridge (Round 2 reads it from Round 1)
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
  const round = body.round === 2 ? 2 : body.round === 1 ? 1 : null;
  // room-... and arena-... ids belong to 1V1/Party and the AI Arena, so Quick Play can never write under them.
  if (!QUICK_MATCH_ID.test(matchId) || !round) return bad("Missing match id or round.");
  const bubble = String(body.bubble ?? "").replace(/\s+/g, " ").trim().slice(0, 70);
  if (body.whiteCardId != null && typeof body.whiteCardId !== "string") return bad("Unknown White Card.");
  if (body.bubble != null && typeof body.bubble !== "string") return bad("Speech bubble must be text.");
  if (body.sketch != null && typeof body.sketch !== "string") return bad("Sketch must be a data URL.");
  if (body.packSlug != null && (typeof body.packSlug !== "string" || !PACK_SLUG.test(body.packSlug))) return bad("Unknown pack.");

  // A finished round is never regenerated or overwritten: asking again returns the stored result,
  // and a published comic is closed for good.
  if (await getJson(`comics/${matchId}.json`)) return bad("This comic is already published. Start a new match.", 409);
  const existing = await getJson<RoundResult>(`rounds/${matchId}/r${round}.json`);
  if (existing) return Response.json(existing);

  // The pack and the Style Cartridge are chosen once, in Round 1; Round 2 reads both from the stored Round 1
  // record, so a client cannot switch decks or styles halfway through a strip.
  const r1 = round === 2 ? await getJson<RoundResult>(`rounds/${matchId}/r1.json`) : null;
  if (round === 2 && !r1) return bad("Round 1 for this match was not found. Start a new match.", 409);
  const packSlug = round === 1 ? (body.packSlug ?? null) : (r1!.packSlug ?? null);
  const styleId: StyleId = cleanStyle(round === 1 ? body.styleId : r1!.styleId);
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

  let sketch: ImageRef | null = null;
  if (body.sketch) {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.sketch);
    if (!m) return bad("Sketch must be a PNG, JPEG or WebP data URL.");
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > MAX_SKETCH_BYTES) return bad("Sketch is too large.", 413);
    sketch = { type: `image/${m[1]}`, body: buf };
  }

  // Round 1 names its Black Card; Round 2 builds on the stored Round 1 result, so neither the canon nor the
  // continuation line can be faked: the client never sends prompt text.
  let blackCard: string;
  let twist: string | null = null;
  let panelOne: string | null = null;
  let canonUrl: string | null = null;
  let canon: ImageRef | null = null;
  if (round === 1 || !r1) {
    const card = body.blackCardId ? deck.findBlack(body.blackCardId) : undefined;
    if (!card) return bad("Unknown Black Card.");
    blackCard = card.text;
  } else {
    const canonPanel = r1[r1.winner];
    blackCard = r1.blackCard;
    twist = r1.nextPrompt ?? NEXT_FALLBACK; // Round 1 records stored before continuations get the fallback line
    const story = panelStory(r1.blackCard, canonPanel.whiteCard);
    panelOne = canonPanel.narrator ? `${story} (Narrator caption: ${canonPanel.narrator})` : story;
    canonUrl = canonPanel.imageUrl;
    canon = await readMediaUrl(canonUrl);
    if (!canon) return bad("Canon Panel 1 could not be loaded. Start a new match.", 409);
  }

  const ip = clientIp(req);
  const budget = await takeRound(ip);
  if (!budget.ok) {
    return Response.json(
      { error: `The presses need a breather. You can play another round in about ${Math.ceil(budget.retryAfterSec / 60)} min.` },
      { status: 429, headers: { "retry-after": String(budget.retryAfterSec) } },
    );
  }

  const t0 = Date.now();
  const timings: Record<string, number> = {};
  const degraded: string[] = [];
  const mark = (k: string) => (timings[k] = Date.now() - t0);
  const canonRefs = canon ? [canon] : [];
  const card = twist ?? blackCard; // the card whose blank this round fills
  const story = panelOne ?? undefined;

  const play = async (): Promise<RoundResult> => {
    // The "Yes, And..." boost and the Rival's move run side by side; each panel renders as soon as its brief is ready.
    const fill = white?.text ?? null;
    const boostPromise = punchUpPlayerVisual({ card, panelOne, fill, bubble, sketch }).then((b) => (mark("playerBoost"), b));
    const playerRender = boostPromise.then((b) =>
      renderPanel(
        panelPrompt({ round, card, panelOne: story, fill, bubble, hasSketch: Boolean(sketch), boost: b.visualBoost ?? undefined, styleId }),
        sketch ? [...canonRefs, sketch] : canonRefs,
      ).then((p) => (mark("playerPanel"), p)),
    );

    // Rival picks from its own hand (never the player's cards), or now and then goes freestyle, then renders.
    const rivalHand = deck.dealHand([...handIds, ...(white ? [white.id] : [])]);
    const rivalPromise = rivalMove({ card, panelOne, hand: rivalHand }).then((m) => (mark("rivalMove"), m));
    const rivalRender = rivalPromise.then((m) =>
      renderPanel(panelPrompt({ round, card, panelOne: story, fill: m.fill, bubble: m.bubble, hasSketch: false, gag: m.gag, styleId }), canonRefs).then(
        (p) => (mark("rivalPanel"), p),
      ),
    );

    // If one render fails, Promise.all rejects at once; keep the other from surfacing as an unhandled rejection.
    playerRender.catch(() => {});
    rivalRender.catch(() => {});
    const [pa, pb, rival, boost] = await Promise.all([playerRender, rivalRender, rivalPromise, boostPromise]);

    // Each attempt writes to fresh keys, so a retry can never replace a panel another strip points at.
    const base = `${matchId}/r${round}`;
    const nonce = crypto.randomUUID().slice(0, 8);

    // Blind judging happens inside judge(): neither entry says who made it, and a Rival freestyle reads exactly
    // like a player freestyle. Cards earn no bonus over freestyle.
    const [[urlA, urlB], verdict] = await Promise.all([
      Promise.all([
        putMedia(`panels/${base}-a-${nonce}.${ext(pa.type)}`, pa.body, pa.type),
        putMedia(`panels/${base}-b-${nonce}.${ext(pb.type)}`, pb.body, pb.type),
      ]),
      judge({
        card,
        panelOne,
        round,
        a: { image: pa, fill, bubble },
        b: { image: pb, fill: rival.card?.text ?? null, bubble: rival.bubble },
        deadlineMs: 54_000 - (Date.now() - started), // leaves time to save the round inside the 60-second limit; too little left gets the canned verdict
      }).then((v) => (mark("critic"), v)),
    ]);
    if (!boost.model) degraded.push("boost");
    if (!rival.model) degraded.push("rival");
    if (verdict.degraded) degraded.push("critic");
    mark("total");
    const [scoresA, scoresB] = verdict.scores;
    const [narratorA, narratorB] = verdict.narrators;
    if (!verdict.degraded && (!narratorA || !narratorB)) degraded.push("narrator");

    const multiplier = round === 2 ? 1.5 : 1;
    const rivalCard = rival.card?.text ?? null;
    const a: PanelResult = { side: "a", who: "YOU", imageUrl: urlA, bubble, whiteCard: fill, ...(boost.visualBoost ? { boost: boost.visualBoost } : {}), narrator: narratorA ?? narratorFallback(card, fill), scores: scoresA };
    const b: PanelResult = { side: "b", who: "AI RIVAL", imageUrl: urlB, bubble: rival.bubble, whiteCard: rivalCard, gag: rival.card ? rival.gag : `${rival.fill}: ${rival.gag}`, narrator: narratorB ?? narratorFallback(card, rivalCard ?? rival.fill), scores: scoresB };
    const winner = a.scores.total >= b.scores.total ? "a" : "b";
    // Round 2 continues from whichever panel became canon, using that panel's own continuation line.
    const nextPrompt = verdict.nextPrompts ? verdict.nextPrompts[winner === "a" ? 0 : 1] : undefined;
    const models = {
      playerBoost: boost.model ?? "none",
      rivalMove: rival.model ?? "canned",
      critic: verdict.model ?? "canned",
      playerPanel: pa.model,
      rivalPanel: pb.model,
    };
    const result: RoundResult = {
      matchId,
      round,
      multiplier,
      blackCard,
      twistCard: twist,
      ...(nextPrompt ? { nextPrompt } : {}),
      a,
      b,
      winner,
      roast: verdict.roast,
      canonImageUrl: canonUrl,
      timings,
      models,
      degraded,
      blindOrder: verdict.blindOrder,
      styleId,
      packSlug,
    };
    // Write-once: if a racing request for the same round stored its result first, that one stands and is returned,
    // so one strip can never mix two packs, styles or Round 1 results.
    if (!(await putJsonOnce(`rounds/${matchId}/r${round}.json`, result))) {
      const stored = await getJson<RoundResult>(`rounds/${matchId}/r${round}.json`);
      if (stored) return stored;
      throw new Error("round result was reported stored but could not be read back");
    }
    // Pack cards stay out of the core deck's win-rates; a pack match counts once toward its play count.
    const core = (id: string | null | undefined) => (isPackCard(id) ? null : id);
    await recordRoundOnce(`quick:${matchId}:r${round}`, [core(white?.id), core(rival.card?.id)], [core(winner === "a" ? white?.id : rival.card?.id)]);
    if (pack && round === 1) await countPlayOnce(pack.id, `pack:quick:${matchId}`);
    console.info(`[round] ${matchId} r${round} timings=${JSON.stringify(timings)} models=${JSON.stringify(models)} rivalFreestyle=${!rival.card} blind=${verdict.blindOrder} degraded=${degraded.join(",") || "none"}`);
    return result;
  };

  // The hosting gateway cuts off a response that sends nothing for about 25 seconds, and a round with the Gemini
  // Critic can take longer. So the answer streams: a space every few seconds (JSON allows leading whitespace),
  // then the result, or `{ "error" }` if the round failed after the stream started.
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
        void refundRound(ip);
        console.error("[round] failed:", (e as Error).message);
        write(JSON.stringify({ error: "The printing press jammed while inking your panel. Hit TRY AGAIN." }));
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
