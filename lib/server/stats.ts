import "server-only";
import { isPackCard } from "@/lib/packs";
import { hasDb, sql, tx, type Db } from "@/lib/server/db";

// Live White Card win-rates (public.card_stats), counted across Quick Play, 1V1 and Party Mode.
// A play is a panel that used the card; a win is that panel becoming canon for its round.

/** The fewest plays before a card shows a win-rate, so a 1-for-1 card never claims 100%. */
export const MIN_PLAYS = 3;

/** Add plays and wins. Null ids (freestyle panels) and pack cards are skipped. Never throws: stats must not break a round. */
export async function recordCards(plays: (string | null | undefined)[], wins: (string | null | undefined)[], db?: Db): Promise<void> {
  // Custom Deck Forge cards (pk-...) stay out: the win-rates describe the core deck.
  const p = plays.filter((x): x is string => Boolean(x) && !isPackCard(x));
  const w = wins.filter((x): x is string => Boolean(x) && !isPackCard(x));
  if (!p.length && !w.length) return;
  const run = (q: string, v: unknown[]) => (db ? db.query(q, v) : sql(q, v));
  try {
    if (!db && !hasDb()) return;
    await run(
      `insert into public.card_stats (card_id, plays, wins)
       select id, count(*) filter (where k = 'p'), count(*) filter (where k = 'w')
       from (select unnest($1::text[]) as id, 'p' as k union all select unnest($2::text[]), 'w') t
       group by id
       on conflict (card_id) do update set plays = public.card_stats.plays + excluded.plays, wins = public.card_stats.wins + excluded.wins`,
      [p, w],
    );
  } catch (e) {
    if (db) throw e; // inside a transaction the caller decides
    console.warn("[stats] could not record card results:", (e as Error).message);
  }
}

/**
 * Count one Quick Play round exactly once: `eventKey` (match and round) goes into public.stat_events in the same
 * transaction as the counts, so two racing requests for the same round never count its cards twice.
 */
export async function recordRoundOnce(eventKey: string, plays: (string | null | undefined)[], wins: (string | null | undefined)[]): Promise<void> {
  if (!hasDb()) return;
  try {
    await tx(async (db) => {
      const { rowCount } = await db.query("insert into public.stat_events (event_key) values ($1) on conflict do nothing", [eventKey]);
      if (rowCount) await recordCards(plays, wins, db);
    });
  } catch (e) {
    console.warn("[stats] could not record card results:", (e as Error).message);
  }
}

/** Every card with at least MIN_PLAYS plays: { cardId: [plays, wins] }. */
export async function cardStats(): Promise<Record<string, [number, number]>> {
  if (!hasDb()) return {};
  const rows = await sql<{ card_id: string; plays: number; wins: number }>("select card_id, plays, wins from public.card_stats where plays >= $1", [MIN_PLAYS]);
  return Object.fromEntries(rows.map((r) => [r.card_id, [r.plays, r.wins]]));
}
