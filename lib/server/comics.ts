import "server-only";
import { getJson, putJson } from "@/lib/server/storage";
import type { ComicRecord, RoundResult } from "@/lib/types";

export const COMIC_ID = /^[a-z0-9-]{8,40}$/;

/** Build the shareable 2-panel strip from the two stored round results and save it to S3. */
export async function publishComic(matchId: string): Promise<ComicRecord | null> {
  const [r1, r2] = await Promise.all([getJson<RoundResult>(`rounds/${matchId}/r1.json`), getJson<RoundResult>(`rounds/${matchId}/r2.json`)]);
  if (!r1 || !r2) return null;
  const lose = (r: RoundResult) => (r.winner === "a" ? r.b : r.a);
  const you = r1.a.scores.total + Math.round(r2.a.scores.total * r2.multiplier);
  const rival = r1.b.scores.total + Math.round(r2.b.scores.total * r2.multiplier);
  const comic: ComicRecord = {
    id: matchId,
    createdAt: new Date().toISOString(),
    blackCard: r1.blackCard,
    twistCard: r2.twistCard ?? "",
    canon: [r1[r1.winner], r2[r2.winner]],
    cut: [lose(r1), lose(r2)],
    roasts: [r1.roast, r2.roast],
    finalScore: { you, rival },
    champion: you > rival ? "you" : rival > you ? "rival" : "tie",
  };
  await putJson(`comics/${matchId}.json`, comic);
  return comic;
}

export function getComic(id: string): Promise<ComicRecord | null> {
  return COMIC_ID.test(id) ? getJson<ComicRecord>(`comics/${id}.json`) : Promise.resolve(null);
}
