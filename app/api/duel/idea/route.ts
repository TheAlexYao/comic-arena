import { CORE_DECK } from "@/lib/deck";
import { PACK_SLUG } from "@/lib/packs";
import { NEXT_FALLBACK } from "@/lib/narrator";
import { ROOM_CODE } from "@/lib/rooms";
import { suggestBubble } from "@/lib/server/comedy";
import { hasDb } from "@/lib/server/db";
import { panelStory } from "@/lib/server/prompts";
import { clientIp, dailyDenied, refundIdea, takeDailyIdea, takeIdea, tooMany } from "@/lib/server/rate-limit";
import { fillOf, loadRoom, roundCard } from "@/lib/server/rooms";
import { deckOf, packCards } from "@/lib/server/packs";
import { getJson } from "@/lib/server/storage";
import type { RoundResult } from "@/lib/types";

// The optional ✨ IDEA chip on Step 2: one deadpan speech bubble the player can keep, edit or ignore.
// The client sends only card ids and a match id or room code; the server looks up every word of the prompt.
export const maxDuration = 20;

const MATCH_ID = /^[a-z0-9-]{8,40}$/;
const bad = (message: string, status = 400) => Response.json({ error: message }, { status });

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { round?: unknown; blackCardId?: unknown; whiteCardId?: unknown; matchId?: unknown; roomCode?: unknown; packSlug?: unknown } | null;
  if (!body) return bad("Send JSON.");
  const round = body.round === 2 ? 2 : body.round === 1 ? 1 : null;
  if (!round) return bad("Missing round.");
  if (body.whiteCardId != null && typeof body.whiteCardId !== "string") return bad("Unknown White Card.");
  if (body.packSlug != null && (typeof body.packSlug !== "string" || !PACK_SLUG.test(body.packSlug))) return bad("Unknown pack.");

  let card: string;
  let panelOne: string | null = null;
  let deck = CORE_DECK;
  let strip4 = true; // Quick Play and every new room write a Panel 4 punchline; older 2-panel rooms keep the panel line
  if (typeof body.roomCode === "string") {
    // 1V1 and Party Mode: both rounds' lines live on the room row.
    if (!ROOM_CODE.test(body.roomCode) || !hasDb()) return bad("Unknown room.");
    const snap = await loadRoom(body.roomCode);
    if (!snap) return bad("Unknown room.", 404);
    deck = snap.deck;
    strip4 = snap.room.format === "strip4";
    card = roundCard(snap, round);
    if (!card) return bad("This room has no card yet.", 409);
    if (round === 2) {
      const canon = snap.subs.find((s) => s.id === snap.room.r1_winner_submission_id);
      if (!canon) return bad("Round 1 is not finished yet.", 409);
      panelOne = panelStory(roundCard(snap, 1), fillOf(snap, canon));
    }
  } else if (round === 1) {
    if (typeof body.packSlug === "string") {
      const pack = await packCards(body.packSlug);
      if (!pack) return bad("That pack was not found.", 404);
      deck = deckOf(pack);
    }
    const black = typeof body.blackCardId === "string" ? deck.findBlack(body.blackCardId) : undefined;
    if (!black) return bad("Unknown Black Card.");
    card = black.text;
  } else {
    // An older 2-panel match's Round 2: its line was written by the Critic and stored with Round 1, never sent.
    strip4 = false;
    const matchId = typeof body.matchId === "string" ? body.matchId : "";
    if (!MATCH_ID.test(matchId)) return bad("Missing match id.");
    const r1 = await getJson<RoundResult>(`rounds/${matchId}/r1.json`);
    if (!r1) return bad("Round 1 for this match was not found.", 409);
    const canon = r1[r1.winner];
    if (r1.packSlug) {
      const pack = await packCards(r1.packSlug);
      if (pack) deck = deckOf(pack);
    }
    card = r1.nextPrompt ?? NEXT_FALLBACK;
    panelOne = panelStory(r1.blackCard, canon.whiteCard);
  }

  const white = typeof body.whiteCardId === "string" ? deck.findWhite(body.whiteCardId) : undefined;
  if (body.whiteCardId && !white) return bad("Unknown White Card.");

  const ip = clientIp(req);
  const budget = await takeIdea(ip);
  if (!budget.ok) return tooMany(budget, "The idea department is on a smoke break. Write your own for now.");
  // The site-wide daily budget, taken after every validation; if it is spent (or Postgres is unreachable, which
  // fails closed with a 503), the player keeps their hourly idea.
  const daily = await takeDailyIdea();
  if (!daily.ok) {
    await refundIdea(ip); // never throws
    return dailyDenied(daily, "The idea department hit today's daily limit. Write your own bubble, or come back tomorrow!");
  }

  const t0 = Date.now();
  const idea = await suggestBubble({ card, fill: white?.text ?? null, panelOne, strip4 });
  console.info(`[idea] r${round} ${Date.now() - t0}ms model=${idea.model ?? "canned"}`);
  return Response.json({ bubble: idea.bubble }, { headers: { "x-ideas-remaining": String(budget.remaining), "x-comedy-model": idea.model ?? "canned" } });
}
