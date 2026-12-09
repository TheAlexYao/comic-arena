import { cardStats, MIN_PLAYS } from "@/lib/server/stats";

// Live White Card win-rates for the badges on the cards: only cards played at least MIN_PLAYS times.
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json({ minPlays: MIN_PLAYS, cards: await cardStats() }, { headers: { "cache-control": "public, max-age=30, s-maxage=60" } });
  } catch (e) {
    console.warn("[stats] read failed:", (e as Error).message);
    return Response.json({ minPlays: MIN_PLAYS, cards: {} }, { headers: { "cache-control": "no-store" } });
  }
}
