import { dealHand, findBlack, findWhite } from "@/lib/deck";
import { judge, punchUpPlayerVisual, rivalMove } from "@/lib/server/comedy";
import { renderPanel, type ImageRef } from "@/lib/server/gemini";
import { NEXT_FALLBACK, narratorFallback } from "@/lib/narrator";
import { panelStory, panelPrompt } from "@/lib/server/prompts";
import { clientIp, refundRound, takeRound } from "@/lib/server/rate-limit";
import { recordRoundOnce } from "@/lib/server/stats";
import { getJson, putJson, putMedia, readMediaUrl } from "@/lib/server/storage";
import type { PanelResult, RoundResult } from "@/lib/types";

// One round of the Comedy Showdown. Everything that can run at once does:
//   "Yes, And..." boost -> player panel render ─┐
//   rival move ---------> rival panel render ───┴-> Comic Critic (vision, blind A/B: scores, captions, Round 2 continuation) -> stored round result
export const maxDuration = 60;

const MATCH_ID = /^[a-z0-9-]{8,40}$/;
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
  if (!MATCH_ID.test(matchId) || !round) return bad("Missing match id or round.");
  const bubble = String(body.bubble ?? "").replace(/\s+/g, " ").trim().slice(0, 70);
  if (body.whiteCardId != null && typeof body.whiteCardId !== "string") return bad("Unknown White Card.");
  const white = body.whiteCardId ? findWhite(body.whiteCardId) : undefined;
  if (body.whiteCardId && !white) return bad("Unknown White Card.");
  // The player's hand only steers which cards the Rival may draw; it must be a short list of real card ids.
  const handIds = body.handIds ?? [];
  if (!Array.isArray(handIds) || handIds.length > 6 || !handIds.every((id) => typeof id === "string" && findWhite(id))) {
    return bad("Unknown hand.");
  }
  if (body.bubble != null && typeof body.bubble !== "string") return bad("Speech bubble must be text.");
  if (body.sketch != null && typeof body.sketch !== "string") return bad("Sketch must be a data URL.");

  // A finished round is never regenerated or overwritten: asking again returns the stored result,
  // and a published comic is closed for good.
  if (await getJson(`comics/${matchId}.json`)) return bad("This comic is already published. Start a new match.", 409);
  const existing = await getJson<RoundResult>(`rounds/${matchId}/r${round}.json`);
  if (existing) return Response.json(existing);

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
  if (round === 1) {
    const card = body.blackCardId ? findBlack(body.blackCardId, 1) : undefined;
    if (!card) return bad("Unknown Black Card.");
    blackCard = card.text;
  } else {
    const r1 = await getJson<RoundResult>(`rounds/${matchId}/r1.json`);
    if (!r1) return bad("Round 1 for this match was not found. Start a new match.", 409);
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
        panelPrompt({ round, card, panelOne: story, fill, bubble, hasSketch: Boolean(sketch), boost: b.visualBoost ?? undefined }),
        sketch ? [...canonRefs, sketch] : canonRefs,
      ).then((p) => (mark("playerPanel"), p)),
    );

    // Rival picks from its own hand (never the player's cards), or now and then goes freestyle, then renders.
    const rivalHand = dealHand([...handIds, ...(white ? [white.id] : [])]);
    const rivalPromise = rivalMove({ card, panelOne, hand: rivalHand }).then((m) => (mark("rivalMove"), m));
    const rivalRender = rivalPromise.then((m) =>
      renderPanel(panelPrompt({ round, card, panelOne: story, fill: m.fill, bubble: m.bubble, hasSketch: false, gag: m.gag }), canonRefs).then(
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
    };
    await putJson(`rounds/${matchId}/r${round}.json`, result);
    await recordRoundOnce(`quick:${matchId}:r${round}`, [white?.id, rival.card?.id], [winner === "a" ? white?.id : rival.card?.id]);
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
