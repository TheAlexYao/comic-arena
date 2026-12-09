import { dealHand, findBlack, findWhite } from "@/lib/deck";
import { judge, rivalMove, type CriticEntry } from "@/lib/server/bedrock";
import { renderPanel, type ImageRef } from "@/lib/server/gemini";
import { NEXT_FALLBACK, narratorFallback } from "@/lib/narrator";
import { judgeLine, panelStory, panelPrompt } from "@/lib/server/prompts";
import { clientIp, refundRound, takeRound } from "@/lib/server/rate-limit";
import { getJson, putJson, putMedia, readMediaUrl } from "@/lib/server/storage";
import type { PanelResult, RoundResult, Scores } from "@/lib/types";

// One round of the Comedy Showdown. Everything that can run at once does:
//   player panel render ──────────────┐
//   rival move -> rival panel render ─┴-> Comic Critic (vision, blind A/B: scores, captions, Round 2 continuation) -> stored round result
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
  const budget = takeRound(ip);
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

  try {
    // Player panel starts right away.
    const playerRender = renderPanel(
      panelPrompt({ round, card, panelOne: story, fill: white?.text ?? null, bubble, hasSketch: Boolean(sketch) }),
      sketch ? [...canonRefs, sketch] : canonRefs,
    ).then((p) => (mark("playerPanel"), p));

    // Rival picks from its own hand (never the player's cards), then renders.
    const rivalHand = dealHand([...handIds, ...(white ? [white.id] : [])]);
    const rivalPromise = rivalMove({ card, panelOne, hand: rivalHand }).then((m) => (mark("rivalMove"), m));
    const rivalRender = rivalPromise.then((m) =>
      renderPanel(panelPrompt({ round, card, panelOne: story, fill: m.card.text, bubble: m.bubble, hasSketch: false, gag: m.gag }), canonRefs).then(
        (p) => (mark("rivalPanel"), p),
      ),
    );

    // If one render fails, Promise.all rejects at once; keep the other from surfacing as an unhandled rejection.
    playerRender.catch(() => {});
    rivalRender.catch(() => {});
    const [pa, pb, rival] = await Promise.all([playerRender, rivalRender, rivalPromise]);

    // Each attempt writes to fresh keys, so a retry can never replace a panel another strip points at.
    const base = `${matchId}/r${round}`;
    const nonce = crypto.randomUUID().slice(0, 8);

    // Blind judging: a coin flip decides which panel the Critic sees as ENTRY 1. Neither entry says who made it,
    // and the scores are mapped back to the right side afterwards. Cards earn no bonus over freestyle.
    const entryA: CriticEntry = { image: pa, joke: judgeLine(card, white?.text ?? null), fill: white?.text ?? null, bubble };
    const entryB: CriticEntry = { image: pb, joke: judgeLine(card, rival.card.text), fill: rival.card.text, bubble: rival.bubble };
    const blindOrder = Math.random() < 0.5 ? "ab" : "ba";
    const setup = panelOne
      ? `Round 2, the final panel. Panel 1 of the strip (the same for both entries) showed: "${panelOne}". Each entry is a Panel 2 that fills this narrator continuation: "${twist}".`
      : `Round 1. Each entry fills this card: "${blackCard}".`;
    const [[urlA, urlB], verdict] = await Promise.all([
      Promise.all([
        putMedia(`panels/${base}-a-${nonce}.${ext(pa.type)}`, pa.body, pa.type),
        putMedia(`panels/${base}-b-${nonce}.${ext(pb.type)}`, pb.body, pb.type),
      ]),
      judge({ setup, entries: blindOrder === "ab" ? [entryA, entryB] : [entryB, entryA], continuation: round === 1 }).then((v) => (mark("critic"), v)),
    ]);
    if (verdict.degraded) degraded.push("critic");
    mark("total");
    // Everything the Critic wrote comes back in blind order; map each pair back to the player (a) and the Rival (b).
    const unswap = <T,>(pair: [T, T]): [T, T] => (blindOrder === "ab" ? pair : [pair[1], pair[0]]);
    const [scoresA, scoresB]: Scores[] = unswap(verdict.scores);
    const [narratorA, narratorB] = unswap(verdict.narrators);
    if (!verdict.degraded && (!narratorA || !narratorB)) degraded.push("narrator");

    const multiplier = round === 2 ? 1.5 : 1;
    const a: PanelResult = { side: "a", who: "YOU", imageUrl: urlA, bubble, whiteCard: white?.text ?? null, narrator: narratorA ?? narratorFallback(card, white?.text ?? null), scores: scoresA };
    const b: PanelResult = { side: "b", who: "AI RIVAL", imageUrl: urlB, bubble: rival.bubble, whiteCard: rival.card.text, gag: rival.gag, narrator: narratorB ?? narratorFallback(card, rival.card.text), scores: scoresB };
    const winner = a.scores.total >= b.scores.total ? "a" : "b";
    // Round 2 continues from whichever panel became canon, using that panel's own continuation line.
    const nextPrompt = verdict.nextPrompts ? unswap(verdict.nextPrompts)[winner === "a" ? 0 : 1] : undefined;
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
      degraded,
      blindOrder,
    };
    await putJson(`rounds/${matchId}/r${round}.json`, result);
    console.info(`[round] ${matchId} r${round} ${JSON.stringify(timings)} models=${pa.model},${pb.model} blind=${blindOrder} degraded=${degraded.join(",") || "none"}`);
    return Response.json(result, { headers: { "x-rounds-remaining": String(budget.remaining) } });
  } catch (e) {
    refundRound(ip);
    console.error("[round] failed:", (e as Error).message);
    return bad("The printing press jammed while inking your panel. Hit TRY AGAIN.", 502);
  }
}
