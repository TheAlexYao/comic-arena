import "server-only";
import { panelCaption } from "@/lib/narrator";
import { stripClosing } from "@/lib/server/comedy";
import { panelStory } from "@/lib/server/prompts";
import { getJson, putJson, readMediaUrl } from "@/lib/server/storage";
import type { ComicRecord, PanelResult, RoundResult } from "@/lib/types";

export const COMIC_ID = /^[a-z0-9-]{8,40}$/;

/** Panels stored before the yellow Narrator Caption Box existed get a caption built from their card and fill. */
const captioned = (p: PanelResult, card: string | null | undefined): PanelResult => ({ ...p, narrator: panelCaption(p, card) });

/** Build the shareable 2-panel strip from the two stored round results and save it to S3. */
export async function publishComic(matchId: string): Promise<ComicRecord | null> {
  const [r1, r2] = await Promise.all([getJson<RoundResult>(`rounds/${matchId}/r1.json`), getJson<RoundResult>(`rounds/${matchId}/r2.json`)]);
  if (!r1 || !r2) return null;
  const lose = (r: RoundResult) => captioned(r.winner === "a" ? r.b : r.a, r.round === 1 ? r.blackCard : r.twistCard);
  const canon = [captioned(r1[r1.winner], r1.blackCard), captioned(r2[r2.winner], r2.twistCard)];
  const you = r1.a.scores.total + Math.round(r2.a.scores.total * r2.multiplier);
  const rival = r1.b.scores.total + Math.round(r2.b.scores.total * r2.multiplier);
  // The Critic signs off looking only at the two canon panels, so the line never mentions a cut panel.
  const images = await Promise.all(canon.map((p) => readMediaUrl(p.imageUrl).catch(() => null)));
  const sign = await stripClosing({
    blackCard: r1.blackCard,
    p1: { story: `${panelStory(r1.blackCard, canon[0].whiteCard, "Panel 1")} (Narrator caption: ${canon[0].narrator})`, bubble: canon[0].bubble, image: images[0] },
    p2: { story: `${panelStory(r2.twistCard ?? "", canon[1].whiteCard, "Panel 2")} (Narrator caption: ${canon[1].narrator})`, bubble: canon[1].bubble, image: images[1] },
  });
  const comic: ComicRecord = {
    id: matchId,
    createdAt: new Date().toISOString(),
    blackCard: r1.blackCard,
    twistCard: r2.twistCard ?? "",
    canon,
    cut: [lose(r1), lose(r2)],
    roasts: [r1.roast, r2.roast],
    lastWord: sign.text,
    finalScore: { you, rival },
    champion: you > rival ? "you" : rival > you ? "rival" : "tie",
  };
  console.info(`[comic] ${matchId} lastWord=${sign.degraded ? "fallback" : "critic"} model=${sign.model ?? "canned"}`);
  await putJson(`comics/${matchId}.json`, comic);
  return comic;
}

export async function getComic(id: string): Promise<ComicRecord | null> {
  if (!COMIC_ID.test(id)) return null;
  const comic = await getJson<ComicRecord>(`comics/${id}.json`);
  if (!comic) return null;
  // Older strips have no captions: panel 1 (canon and cut) filled the Black Card, panel 2 the Twist Card.
  const cards = [comic.blackCard, comic.twistCard];
  return { ...comic, canon: comic.canon.map((p, i) => captioned(p, cards[i])), cut: comic.cut.map((p, i) => captioned(p, cards[i])) };
}
