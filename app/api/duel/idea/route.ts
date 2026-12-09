import { findBlack, findWhite } from "@/lib/deck";
import { NEXT_FALLBACK } from "@/lib/narrator";
import { suggestBubble } from "@/lib/server/comedy";
import { panelStory } from "@/lib/server/prompts";
import { clientIp, takeIdea } from "@/lib/server/rate-limit";
import { getJson } from "@/lib/server/storage";
import type { RoundResult } from "@/lib/types";

// The optional ✨ IDEA chip on Step 2: one deadpan speech bubble the player can keep, edit or ignore.
// The client sends only card ids (and, in Round 2, its match id); the server looks up every word of the prompt.
export const maxDuration = 15;

const MATCH_ID = /^[a-z0-9-]{8,40}$/;
const bad = (message: string, status = 400) => Response.json({ error: message }, { status });

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { round?: unknown; blackCardId?: unknown; whiteCardId?: unknown; matchId?: unknown } | null;
  if (!body) return bad("Send JSON.");
  const round = body.round === 2 ? 2 : body.round === 1 ? 1 : null;
  if (!round) return bad("Missing round.");
  if (body.whiteCardId != null && typeof body.whiteCardId !== "string") return bad("Unknown White Card.");
  const white = body.whiteCardId ? findWhite(body.whiteCardId) : undefined;
  if (body.whiteCardId && !white) return bad("Unknown White Card.");

  let card: string;
  let panelOne: string | null = null;
  if (round === 1) {
    const black = typeof body.blackCardId === "string" ? findBlack(body.blackCardId, 1) : undefined;
    if (!black) return bad("Unknown Black Card.");
    card = black.text;
  } else {
    // Round 2's line was written by the Critic and stored with Round 1, so it is read from there, never sent.
    const matchId = typeof body.matchId === "string" ? body.matchId : "";
    if (!MATCH_ID.test(matchId)) return bad("Missing match id.");
    const r1 = await getJson<RoundResult>(`rounds/${matchId}/r1.json`);
    if (!r1) return bad("Round 1 for this match was not found.", 409);
    const canon = r1[r1.winner];
    card = r1.nextPrompt ?? NEXT_FALLBACK;
    panelOne = panelStory(r1.blackCard, canon.whiteCard);
  }

  const budget = takeIdea(clientIp(req));
  if (!budget.ok) {
    return Response.json(
      { error: "The idea department is on a smoke break. Write your own for now." },
      { status: 429, headers: { "retry-after": String(budget.retryAfterSec) } },
    );
  }

  const t0 = Date.now();
  const idea = await suggestBubble({ card, fill: white?.text ?? null, panelOne });
  console.info(`[idea] r${round} ${Date.now() - t0}ms model=${idea.model ?? "canned"}`);
  return Response.json({ bubble: idea.bubble }, { headers: { "x-ideas-remaining": String(budget.remaining), "x-comedy-model": idea.model ?? "canned" } });
}
