import "server-only";
import { panelCaption } from "@/lib/narrator";
import { cleanStyle, type StyleId } from "@/lib/styles";
import { stripClosing } from "@/lib/server/comedy";
import { hasDb, sql, tx } from "@/lib/server/db";
import { panelStory } from "@/lib/server/prompts";
import { getJson, putJson, putJsonOnce, readMediaUrl } from "@/lib/server/storage";
import type { ComicMode, ComicRecord, GalleryComic, PanelResult, RoundResult, StripFormat } from "@/lib/types";

export const COMIC_ID = /^[a-z0-9-]{8,40}$/;
/** Quick Play match ids: any comic id except the room-... and arena-... names those modes publish under. */
export const QUICK_MATCH_ID = /^(?!room-|arena-)[a-z0-9-]{8,40}$/;

/** Panels stored before the yellow Narrator Caption Box existed get a caption built from their card and fill. */
const captioned = (p: PanelResult, card: string | null | undefined): PanelResult => ({ ...p, narrator: panelCaption(p, card) });

/** The Critic's one-line sign-off, looking only at the two canon panels, so it never mentions a cut panel. */
export async function lastWordFor(blackCard: string, twistCard: string, canon: PanelResult[]) {
  const images = await Promise.all(canon.map((p) => readMediaUrl(p.imageUrl).catch(() => null)));
  return stripClosing({
    blackCard,
    p1: { story: `${panelStory(blackCard, canon[0].whiteCard, "Panel 1")} (Narrator caption: ${canon[0].narrator})`, bubble: canon[0].bubble, image: images[0] },
    p2: { story: `${panelStory(twistCard, canon[1].whiteCard, "Panel 2")} (Narrator caption: ${canon[1].narrator})`, bubble: canon[1].bubble, image: images[1] },
  });
}

/**
 * Save a finished strip: the full record in S3 (read by /comic/<id>) and one row in the public gallery. Room strips
 * (`strict`) are write-once: if a record is already stored, that one wins and goes to the gallery, so a slow or
 * repeated publish can never replace it; and a failed gallery row fails the save, so the publish step retries it.
 * Returns the record that is stored.
 */
export async function saveComic(input: ComicRecord, strict = false): Promise<ComicRecord> {
  let comic = input;
  if (strict) {
    if (!(await putJsonOnce(`comics/${input.id}.json`, input))) {
      const stored = await getJson<ComicRecord>(`comics/${input.id}.json`);
      if (!stored) throw new Error(`comic ${input.id} was reported stored but could not be read back`);
      comic = stored;
    }
  } else {
    await putJson(`comics/${comic.id}.json`, comic);
  }
  if (!hasDb()) return comic;
  // A 4-panel row keeps the 1024px preview in panel1_url (what gallery cards show) and the 2K strip in panel2_url and strip_url.
  const strip4 = comic.format === "strip4" ? comic.canon[0] : null;
  try {
    await sql(
      `insert into public.published_comics (id, mode, black_card, panel1_url, panel2_url, narrator1, narrator2, winner_label, roast, style_id, pack_id, format, strip_url, strip_title, panels_meta)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, (select id from public.custom_packs where slug = $11), $12, $13, $14, $15::jsonb) on conflict (id) do nothing`,
      [
        comic.id,
        comic.mode ?? "quick",
        comic.blackCard,
        strip4 ? (strip4.thumbUrl ?? strip4.imageUrl) : comic.canon[0].imageUrl,
        strip4 ? strip4.imageUrl : comic.canon[1].imageUrl,
        // Strips stored before captions existed get the same caption the comic page shows; 4-panel strips have none.
        strip4 ? "" : panelCaption(comic.canon[0], comic.blackCard),
        strip4 ? "" : panelCaption(comic.canon[1], comic.twistCard),
        comic.winnerLabel ?? (comic.champion === "you" ? "PLAYER WINS" : comic.champion === "rival" ? "AI RIVAL WINS" : "DEAD HEAT"),
        comic.lastWord ?? comic.roasts[comic.roasts.length - 1] ?? "",
        cleanStyle(comic.styleId),
        comic.packSlug ?? null,
        strip4 ? "strip4" : "strip2",
        strip4?.imageUrl ?? null,
        strip4 ? (comic.title ?? strip4.script?.title ?? null) : null,
        strip4?.script ? JSON.stringify(strip4.script.panels) : null,
      ],
    );
  } catch (e) {
    if (strict) throw e;
    console.warn(`[comic] ${comic.id} saved, but the gallery row failed: ${(e as Error).message}`);
  }
  return comic;
}

/** Ribbon text for a 4-panel showdown. */
export const strip4Label = (name: string, mode: ComicMode) => (mode === "party" ? `${name} IS THE PARTY CHAMPION!` : `${name} WINS!`);

/** Build and publish the shareable comic from the stored Quick Play result(s): one 4-panel round, or the two rounds of an older 2-panel match. */
export async function publishComic(matchId: string): Promise<ComicRecord | null> {
  // Already printed: re-run the idempotent gallery insert (a failed one is retried here) and return the stored record.
  const stored = await getJson<ComicRecord>(`comics/${matchId}.json`);
  if (stored) return saveComic(stored, true);
  const [r1, r2] = await Promise.all([getJson<RoundResult>(`rounds/${matchId}/r1.json`), getJson<RoundResult>(`rounds/${matchId}/r2.json`)]);
  if (r1?.format === "strip4") {
    // The Critic already wrote each strip's sign-off while judging, so publishing makes no AI call.
    const win = r1[r1.winner];
    const lose = r1.winner === "a" ? r1.b : r1.a;
    const comic: ComicRecord = {
      id: matchId,
      createdAt: new Date().toISOString(),
      format: "strip4",
      title: win.script?.title,
      blackCard: r1.blackCard,
      twistCard: "",
      canon: [win],
      cut: [lose],
      roasts: [r1.roast],
      lastWord: r1.lastWords?.[r1.winner === "a" ? 0 : 1],
      finalScore: { you: r1.a.scores.total, rival: r1.b.scores.total },
      champion: r1.winner === "a" ? "you" : "rival",
      winnerLabel: r1.winner === "a" ? "YOUR COMIC WINS!" : "AI RIVAL WINS!",
      mode: "quick",
      styleId: cleanStyle(r1.styleId),
      packSlug: r1.packSlug ?? null,
    };
    return saveComic(comic, true);
  }
  if (!r1 || !r2) return null;
  const lose = (r: RoundResult) => captioned(r.winner === "a" ? r.b : r.a, r.round === 1 ? r.blackCard : r.twistCard);
  const canon = [captioned(r1[r1.winner], r1.blackCard), captioned(r2[r2.winner], r2.twistCard)];
  const you = r1.a.scores.total + Math.round(r2.a.scores.total * r2.multiplier);
  const rival = r1.b.scores.total + Math.round(r2.b.scores.total * r2.multiplier);
  const sign = await lastWordFor(r1.blackCard, r2.twistCard ?? "", canon);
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
    mode: "quick",
    styleId: cleanStyle(r1.styleId),
    packSlug: r1.packSlug ?? null,
  };
  console.info(`[comic] ${matchId} lastWord=${sign.degraded ? "fallback" : "critic"} model=${sign.model ?? "canned"}`);
  return saveComic(comic, true);
}

// Comics published before the "comic" wording stored headlines like "YOUR STRIP WINS!"; show them with today's word.
const comicWording = (label: string) => label.replace(/\bSTRIP(S?)\b/g, "COMIC$1");

export async function getComic(id: string): Promise<ComicRecord | null> {
  if (!COMIC_ID.test(id)) return null;
  const stored = await getJson<ComicRecord>(`comics/${id}.json`);
  if (!stored) return null;
  const comic = stored.winnerLabel ? { ...stored, winnerLabel: comicWording(stored.winnerLabel) } : stored;
  if (comic.format === "strip4") return comic; // 4-panel strips never show a narrator caption
  // Older strips have no captions: panel 1 (canon and cut) filled the Black Card, panel 2 the Twist Card.
  const cards = [comic.blackCard, comic.twistCard];
  const cutCard = (i: number) => (comic.mode && comic.mode !== "quick" ? undefined : cards[i]);
  return { ...comic, canon: comic.canon.map((p, i) => captioned(p, cards[i])), cut: comic.cut.map((p, i) => (p.narrator ? p : captioned(p, cutCard(i)))) };
}

/**
 * The comic the title screen links to as "Read a finished comic": the newest 4-panel comic a person won (not the AI
 * Rival, not an AI Arena battle), else the newest 4-panel comic. Null without a backend or a 4-panel comic.
 *
 * It runs in a read-only transaction with `SET LOCAL statement_timeout`, so a stalled `published_comics` read is
 * cancelled by Postgres itself after `timeoutMs` (it throws, the transaction rolls back and the connection goes back
 * to the pool clean) instead of holding one of the pool's four connections while the title page has moved on.
 */
export async function showcaseComicId(timeoutMs = 1500): Promise<string | null> {
  if (!hasDb()) return null;
  return tx(async (db) => {
    await db.query("set transaction read only");
    await db.query(`set local statement_timeout = ${Math.max(1, Math.floor(timeoutMs))}`);
    const { rows } = await db.query<{ id: string }>(
      `select id from public.published_comics where format = 'strip4'
       order by (mode <> 'arena' and winner_label not ilike '%AI RIVAL%' and winner_label <> 'DEAD HEAT') desc, created_at desc
       limit 1`,
    );
    return rows[0]?.id ?? null;
  });
}

/** The newest published strips for the gallery, from Postgres. Empty without a backend. */
export async function recentComics(limit = 24): Promise<GalleryComic[]> {
  if (!hasDb()) return [];
  const rows = await sql<{
    id: string;
    mode: ComicMode;
    black_card: string;
    panel1_url: string;
    panel2_url: string;
    narrator1: string;
    narrator2: string;
    winner_label: string;
    roast: string;
    style_id: StyleId;
    format: StripFormat | null;
    strip_title: string | null;
    created_at: Date;
  }>("select * from public.published_comics order by created_at desc limit $1", [limit]);
  return rows.map((r) => ({
    id: r.id,
    mode: r.mode,
    blackCard: r.black_card,
    panel1Url: r.panel1_url,
    panel2Url: r.panel2_url,
    narrator1: r.narrator1,
    narrator2: r.narrator2,
    winnerLabel: comicWording(r.winner_label),
    roast: r.roast,
    createdAt: r.created_at.toISOString(),
    styleId: cleanStyle(r.style_id),
    format: r.format === "strip4" ? "strip4" : "strip2",
    stripTitle: r.strip_title ?? null,
  }));
}
