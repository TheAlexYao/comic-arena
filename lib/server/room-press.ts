import "server-only";
import { narratorFallback } from "@/lib/narrator";
import { lastWordFor, saveComic } from "@/lib/server/comics";
import { judgeRoom, punchUpPlayerVisual, rivalMove } from "@/lib/server/comedy";
import { sql, tx } from "@/lib/server/db";
import { renderPanel, type ImageRef } from "@/lib/server/gemini";
import { panelPrompt, panelStory } from "@/lib/server/prompts";
import { cardText, fillOf, holdsLease, loadRoom, PRESS_ATTEMPTS, releaseLease, revealRound, roundCard, takeLease, type PlayerRow, type Snapshot, type SubRow } from "@/lib/server/rooms";
import { recordCards } from "@/lib/server/stats";
import { getJson, getObject, putMedia, readMediaUrl, SKETCH_KEY } from "@/lib/server/storage";
import { VOTE_SECONDS } from "@/lib/rooms";
import type { ComicRecord, PanelResult } from "@/lib/types";

// The paid steps of a room, each run by exactly one request at a time under the room's lease:
//   render:  every panel of the round in parallel ("Yes, And..." staging + Nano Banana 3; bots pick a move first),
//            then one blind Critic pass (scores, narrator captions, Round 2 continuations, Party crowd lines).
//   publish: the final 2-panel strip, the Critic's last word, S3 + the public gallery.
// A panel that rendered is saved at once, so a retry after a timeout only redraws what is missing. Every write
// carries the lease's lock_token, so a request whose lease ran out can never overwrite the one that took over.

const ext = (type: string) => (type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png");
const BUDGET_MS = 54_000; // inside the 60-second function limit, with time left to save

type Rendered = { sub: SubRow; image: ImageRef };

async function drawPanel(snap: Snapshot, p: PlayerRow, existing: SubRow | undefined, round: 1 | 2, ctx: { token: string; card: string; panelOne: string | null; story?: string; canon: ImageRef | null }): Promise<Rendered | null> {
  const { room } = snap;
  try {
    if (existing?.panel_url) {
      const image = await readMediaUrl(existing.panel_url);
      return image ? { sub: existing, image } : null;
    }
    const canonRefs = ctx.canon ? [ctx.canon] : [];
    let sub = existing;
    let prompt: string;
    let refs = canonRefs;
    if (p.is_bot) {
      if (!sub) {
        const hand = p.hand_ids.map((id) => snap.deck.findWhite(id)).filter((c) => c !== undefined);
        const move = await rivalMove({ card: ctx.card, panelOne: ctx.panelOne, hand });
        // A retry after a timeout keeps the move a previous attempt already saved.
        [sub] = await sql<SubRow>(
          `insert into public.room_submissions (room_code, round, player_id, white_card_id, bubble, gag, freestyle_idea) values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (room_code, round, player_id) do update set room_code = excluded.room_code returning *`,
          [room.code, round, p.id, move.card?.id ?? null, move.bubble.slice(0, 70), move.gag, move.card ? null : move.fill],
        );
      }
      prompt = panelPrompt({ round, card: ctx.card, panelOne: ctx.story, fill: fillOf(snap, sub), bubble: sub.bubble, hasSketch: false, gag: sub.gag ?? undefined, styleId: room.style_id });
    } else {
      if (!sub) return null;
      const sketch = sub.sketch_url && SKETCH_KEY.test(sub.sketch_url) ? await getObject(sub.sketch_url) : null;
      const fill = cardText(snap, sub.white_card_id);
      const boost = await punchUpPlayerVisual({ card: ctx.card, panelOne: ctx.panelOne, fill, bubble: sub.bubble, sketch });
      prompt = panelPrompt({ round, card: ctx.card, panelOne: ctx.story, fill, bubble: sub.bubble, hasSketch: Boolean(sketch), boost: boost.visualBoost ?? undefined, styleId: room.style_id });
      if (sketch) refs = [...canonRefs, sketch];
    }
    const panel = await renderPanel(prompt, refs);
    const url = await putMedia(`panels/${room.match_id}/r${round}-${sub.id.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}.${ext(panel.type)}`, panel.body, panel.type);
    const saved = await sql("update public.room_submissions set panel_url = $2 where id = $1 and exists (select 1 from public.rooms where code = $3 and lock_token = $4) returning id", [sub.id, url, room.code, ctx.token]);
    if (!saved.length) return null; // the lease moved to another request; its own render saves this panel
    return { sub: { ...sub, panel_url: url }, image: panel };
  } catch (e) {
    console.error(`[room] ${room.code} r${round} panel for ${p.id.slice(0, 8)} failed: ${(e as Error).message}`);
    return null;
  }
}

/** Render and judge the current round. "busy" when another request holds the lease or the room is not rendering. */
export async function renderRound(code: string, started = Date.now()): Promise<"done" | "busy" | "failed"> {
  const leased = await takeLease(code, ["r1_render", "r2_render"]);
  if (!leased) return "busy";
  const token = leased.lock_token;
  const final = leased.press_attempts >= PRESS_ATTEMPTS; // the last try goes ahead with any 2+ panels
  const snap = (await loadRoom(code))!;
  const { room } = snap;
  const round = room.status === "r2_render" ? 2 : 1;
  try {
    const card = roundCard(snap, round);
    let panelOne: string | null = null;
    let story: string | undefined;
    let canon: ImageRef | null = null;
    if (round === 2) {
      const c = snap.subs.find((x) => x.id === room.r1_winner_submission_id);
      if (!c?.panel_url) throw new Error("Canon Panel 1 is missing");
      story = panelStory(roundCard(snap, 1), fillOf(snap, c));
      panelOne = `${story} (Narrator caption: ${c.narrator ?? narratorFallback(roundCard(snap, 1), fillOf(snap, c))})`;
      canon = await readMediaUrl(c.panel_url);
      if (!canon) throw new Error("Canon Panel 1 could not be loaded");
    }
    const subs = snap.subs.filter((x) => x.round === round);
    const t0 = Date.now();
    const results = await Promise.all(snap.players.map((p) => drawPanel(snap, p, subs.find((x) => x.player_id === p.id), round, { token, card, panelOne, story, canon })));
    const done = results.filter((r): r is Rendered => r !== null);
    console.info(`[room] ${code} r${round} attempt ${leased.press_attempts}: rendered ${done.length}/${snap.players.length} in ${Date.now() - t0}ms`);
    // Wait for every player's panel (the next call redraws only the missing ones); the last attempt settles for 2+.
    if (done.length < 2 || (done.length < snap.players.length && !final)) {
      await releaseLease(code, token);
      return "failed";
    }

    const verdict = await judgeRoom({
      card,
      panelOne,
      round,
      entries: done.map((r) => ({ image: r.image, fill: cardText(snap, r.sub.white_card_id), bubble: r.sub.bubble })),
      crowd: room.mode === "party",
      deadlineMs: BUDGET_MS - (Date.now() - started),
    });
    console.info(`[room] ${code} r${round} critic=${verdict.model ?? "canned"} degraded=${verdict.degraded} total=${Date.now() - started}ms`);

    await tx(async (db) => {
      const locked = await loadRoom(code, db, true);
      if (!locked || locked.room.status !== room.status || locked.room.lock_token !== token) return; // the lease moved on: another request owns this round now
      const judged = done.map((r, i) => ({
        ...r.sub,
        narrator: verdict.narrators[i] ?? narratorFallback(card, fillOf(snap, r.sub)),
        next_prompt: verdict.nextPrompts?.[i] ?? null,
        crowd_line: verdict.crowdLines[i],
        critic_score: verdict.scores[i].total,
        critic_breakdown: verdict.scores[i],
      }));
      for (const s of judged) {
        await db.query("update public.room_submissions set narrator = $2, next_prompt = $3, crowd_line = $4, critic_score = $5, critic_breakdown = $6::jsonb where id = $1", [
          s.id,
          s.narrator,
          s.next_prompt,
          s.crowd_line,
          s.critic_score,
          JSON.stringify(s.critic_breakdown),
        ]);
      }
      await recordCards(judged.map((s) => s.white_card_id), [], db);
      if (room.mode === "party") {
        await db.query(
          `update public.rooms set status = $2, ${round === 1 ? "r1_roast" : "r2_roast"} = $3, vote_deadline_at = now() + make_interval(secs => $4), lock_until = null, updated_at = now() where code = $1`,
          [code, `r${round}_vote`, verdict.roast, VOTE_SECONDS],
        );
        return;
      }
      // 1V1: the blind Critic decides. A tie goes to a human over the AI Rival, then to the earlier LOCK IN.
      const bot = new Set(locked.players.filter((p) => p.is_bot).map((p) => p.id));
      const winner = [...judged].sort(
        (a, b) => (b.critic_score ?? 0) - (a.critic_score ?? 0) || Number(bot.has(a.player_id)) - Number(bot.has(b.player_id)) || a.submitted_at.getTime() - b.submitted_at.getTime(),
      )[0];
      const mult = round === 2 ? 1.5 : 1;
      for (const s of judged) await db.query("update public.room_players set score = score + $2 where id = $1", [s.player_id, Math.round((s.critic_score ?? 0) * mult)]);
      await db.query("update public.room_submissions set is_winner = true where id = $1", [winner.id]);
      await recordCards([], [winner.white_card_id], db);
      await revealRound(db, room, round, winner, verdict.roast);
    });
    return "done";
  } catch (e) {
    await releaseLease(code, token).catch(() => {});
    throw e;
  }
}

/** Point the room at its stored strip, only while this request still holds the lease. */
async function finishPublish(code: string, token: string, comic: ComicRecord): Promise<"done" | "busy"> {
  const moved = await sql("update public.rooms set comic_id = $2, status = 'done', lock_until = null, lock_token = null, updated_at = now() where code = $1 and status = 'publishing' and lock_token = $3 returning code", [code, comic.id, token]);
  return moved.length ? "done" : "busy";
}

/** Publish the room's final strip. "busy" when another request holds the lease or the room is not publishing. */
export async function publishRoom(code: string): Promise<"done" | "busy"> {
  const leased = await takeLease(code, ["publishing"]);
  if (!leased) return "busy";
  const token = leased.lock_token;
  try {
    const snap = (await loadRoom(code))!;
    const { room, players } = snap;
    // A previous attempt already stored the strip: finish with that one instead of asking the Critic again.
    const stored = await getJson<ComicRecord>(`comics/${room.match_id}.json`);
    if (stored) return await finishPublish(code, token, await saveComic(stored, true));
    const nameOf = (id: string) => players.find((p) => p.id === id);
    const toPanel = (s: SubRow): PanelResult => {
      const p = nameOf(s.player_id);
      return {
        side: p?.is_bot ? "b" : "a",
        who: p?.display_name ?? "?",
        imageUrl: s.panel_url ?? "",
        bubble: s.bubble,
        whiteCard: fillOf(snap, s),
        narrator: s.narrator ?? narratorFallback(roundCard(snap, s.round), fillOf(snap, s)),
        scores: s.critic_breakdown ?? { concept: 0, comedy: 0, wildcard: 0, bonus: 0, total: 0 },
      };
    };
    const w1 = snap.subs.find((x) => x.id === room.r1_winner_submission_id);
    const w2 = snap.subs.find((x) => x.id === room.r2_winner_submission_id);
    if (!w1?.panel_url || !w2?.panel_url) throw new Error("a canon panel is missing");
    const canon = [toPanel(w1), toPanel(w2)];
    const cut = snap.subs.filter((s) => s.panel_url && s.id !== w1.id && s.id !== w2.id).map(toPanel);
    const critic = (id: string) => snap.subs.filter((s) => s.player_id === id).reduce((n, s) => n + (s.critic_score ?? 0), 0);
    const podium = [...players].sort((a, b) => b.score - a.score || critic(b.id) - critic(a.id)).map((p) => ({ name: p.display_name, color: p.color, score: p.score }));
    const tied = podium.length > 1 && podium[0].score === podium[1].score;
    const winnerLabel = tied ? "DEAD HEAT!" : room.mode === "party" ? `${podium[0].name} IS THE PARTY CHAMPION!` : `${podium[0].name} WINS!`;
    const twist = roundCard(snap, 2);
    const sign = await lastWordFor(roundCard(snap, 1), twist, canon);
    const comic: ComicRecord = {
      id: room.match_id,
      createdAt: new Date().toISOString(),
      blackCard: roundCard(snap, 1),
      twistCard: twist,
      canon,
      cut,
      roasts: [room.r1_roast ?? "", room.r2_roast ?? ""],
      lastWord: sign.text,
      finalScore: { you: podium[0]?.score ?? 0, rival: podium[1]?.score ?? 0 },
      champion: "tie",
      mode: room.mode,
      winnerLabel,
      podium,
      styleId: room.style_id,
      packSlug: snap.pack?.slug ?? null,
    };
    if (!(await holdsLease(code, token))) return "busy"; // the lease moved on while the Critic wrote
    console.info(`[room] ${code} publishing ${comic.id} lastWord=${sign.model ?? "canned"}`);
    return await finishPublish(code, token, await saveComic(comic, true));
  } catch (e) {
    await releaseLease(code, token).catch(() => {});
    throw e;
  }
}
