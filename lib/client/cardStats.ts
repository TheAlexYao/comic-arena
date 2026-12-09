"use client";

import { useEffect, useState } from "react";

// Live White Card win-rates from /api/deck/stats, fetched once per page load and shared by every card.
// The server only lists cards with enough plays, so a badge never shows a made-up or one-game percentage.

type Stats = Record<string, [number, number]>; // cardId -> [plays, wins]
let job: Promise<Stats> | null = null;

const load = () =>
  (job ??= fetch("/api/deck/stats")
    .then((r) => (r.ok ? r.json() : { cards: {} }))
    .then((j: { cards?: Stats; minPlays?: number }) => {
      const min = j.minPlays ?? 3;
      return Object.fromEntries(Object.entries(j.cards ?? {}).filter(([, [plays]]) => plays >= min));
    })
    .catch(() => ({})));

export function useCardStats(): Stats {
  const [stats, setStats] = useState<Stats>({});
  useEffect(() => {
    let live = true;
    void load().then((s) => live && setStats(s));
    return () => {
      live = false;
    };
  }, []);
  return stats;
}

/** "68% WIN" for a card with enough plays, else null. */
export function winRate(stats: Stats, id: string): string | null {
  const s = stats[id];
  return s && s[0] > 0 ? `${Math.round((s[1] / s[0]) * 100)}% WIN` : null;
}
