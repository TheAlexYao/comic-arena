import "server-only";
import { narratorFallback } from "@/lib/narrator";
import { lastWordFor, saveComic, strip4Label } from "@/lib/server/comics";
import { judgeRoom, judgeStrips, punchUpPlayerVisual, rivalMove, writePlayerStrip, writeRivalStrip } from "@/lib/server/comedy";
import { sql, tx } from "@/lib/server/db";
import { renderDeadline, renderPanel, renderStrip, type ImageRef } from "@/lib/server/gemini";
import { fourPanelPrompt, panelPrompt, panelStory } from "@/lib/server/prompts";
import { cardText, fillOf, holdsLease, loadRoom, PRESS_ATTEMPTS, releaseLease, revealRound, roundCard, takeLease, type PlayerRow, type Snapshot, type StripMeta, type SubRow } from "@/lib/server/rooms";
import { takeDailyMatchIn } from "@/lib/server/rate-limit";
import { recordCards } from "@/lib/server/stats";
import { getJson, getObject, putMedia, readMediaUrl, SKETCH_KEY } from "@/lib/server/storage";
import { storeStrip } from "@/lib/server/strips";
import { VOTE_SECONDS } from "@/lib/rooms";
import type { ComicRecord, PanelResult, StripScript } from "@/lib/types";

// The paid steps of a room, each run by exactly one request at a time under the room's lease:
//   render:  4-panel rooms: every player's strip in parallel (the 4-Panel Showrunner writes it, Nano Banana 3 draws
//            it as one 2K 2x2 image; bots pick a card first), then one blind Critic pass over the whole strips
//            (scores, Party crowd lines, each strip's sign-off). Older 2-panel rooms: one panel each, as before.
//   publish: the winning strip (or the older rooms' 2-panel strip), S3 + the public gallery.
// A panel that rendered is saved at once, so a retry after a timeout only redraws what is missing. Every write
// carries the lease's lock_token, so a request whose lease ran out can never overwrite the one that took over.

const ext = (type: string) => (type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png");
const BUDGET_MS = 54_000; // inside the 60-second function limit, with time left to save

type Rendered = { sub: SubRow; image: ImageRef };
type RenderedStrip = Rendered & { script: StripScript };

/** Keep paid work only while this request still holds the room's lease. */
const LEASED = "exists (select 1 from public.rooms where code = $3 and lock_token = $4)";

/**
 * One player's 4-panel strip. The script is saved before the render, so a retry after a timeout draws the same
 * story; a strip that already rendered is reused as is.
 */
async function drawStrip(snap: Snapshot, p: PlayerRow, existing: SubRow | undefined, token: string, card: string, until: number): Promise<RenderedStrip | null> {
  const { room } = snap;
  try {
    const have = existing?.strip_meta?.script;
    if (existing?.panel_url && have) {
      const image = await readMediaUrl(existing.strip_meta?.thumbUrl ?? existing.panel_url);
      return image ? { sub: existing, image, script: have } : null;
    }
    let sub = existing;
    let script: StripScript | null = have ?? null;
    let sketch: ImageRef | null = null;
    if (p.is_bot) {
      if (!sub) {
        const hand = p.hand_ids.map((id) => snap.deck.findWhite(id)).filter((c) => c !== undefined);
        const strip = await writeRivalStrip({ card, hand });
        // A retry after a timeout keeps the strip a previous attempt already saved.
        [sub] = await sql<SubRow>(
          `insert into public.room_submissions (room_code, round, player_id, white_card_id, bubble, freestyle_idea, strip_meta) values ($1, 1, $2, $3, $4, $5, $6::jsonb)
           on conflict (room_code, round, player_id) do update set room_code = excluded.room_code returning *`,
          [room.code, p.id, strip.card?.id ?? null, strip.script.panels[3].dialogue.slice(0, 70), strip.card ? null : strip.fill, JSON.stringify({ script: strip.script } satisfies StripMeta)],
        );
        script = sub.strip_meta?.script ?? strip.script;
      }
    } else {
      if (!sub) return null;
      sketch = sub.sketch_url && SKETCH_KEY.test(sub.sketch_url) ? await getObject(sub.sketch_url) : null;
      if (!script) {
        script = (await writePlayerStrip({ card, fill: cardText(snap, sub.white_card_id), bubble: sub.bubble, sketch })).script;
        await sql(`update public.room_submissions set strip_meta = $2::jsonb where id = $1 and strip_meta is null and ${LEASED}`, [sub.id, JSON.stringify({ script } satisfies StripMeta), room.code, token]);
      }
    }
    if (!sub || !script) return null;
    const img = await renderStrip(fourPanelPrompt({ script, styleId: room.style_id, hasSketch: Boolean(sketch) }), sketch ? [sketch] : [], until);
    const stored = await storeStrip(`panels/${room.match_id}/r1-${sub.id.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}`, img);
    const meta: StripMeta = { script, thumbUrl: stored.thumbUrl };
    const saved = await sql(`update public.room_submissions set panel_url = $2, strip_meta = $5::jsonb where id = $1 and ${LEASED} returning id`, [sub.id, stored.imageUrl, room.code, token, JSON.stringify(meta)]);
    if (!saved.length) return null; // the lease moved to another request; its own render saves this strip
    return { sub: { ...sub, panel_url: stored.imageUrl, strip_meta: meta }, image: stored.preview, script };
  } catch (e) {
    console.error(`[room] ${room.code} strip for ${p.id.slice(0, 8)} failed: ${(e as Error).message}`);
    return null;
  }
}

/** Render every player's 4-panel strip, then judge the whole strips blind in one pass. */
async function renderStrips(snap: Snapshot, leased: { lock_token: string; press_attempts: number }, started: number): Promise<"done" | "failed"> {
  const { room } = snap;
  const code = room.code;
  const token = leased.lock_token;
  const final = leased.press_attempts >= PRESS_ATTEMPTS; // the last try goes ahead with any 2+ strips
  const card = roundCard(snap, 1);
  const subs = snap.subs.filter((x) => x.round === 1);
  const t0 = Date.now();
  const until = renderDeadline(started);
  const results = await Promise.all(snap.players.map((p) => drawStrip(snap, p, subs.find((x) => x.player_id === p.id), token, card, until)));
  const done = results.filter((r): r is RenderedStrip => r !== null);
  console.info(`[room] ${code} strip4 attempt ${leased.press_attempts}: rendered ${done.length}/${snap.players.length} in ${Date.now() - t0}ms`);
  // Wait for every player's strip (the next call redraws only the missing ones); the last attempt settles for 2+.
  if (done.length < 2 || (done.length < snap.players.length && !final)) {
    await releaseLease(code, token);
    return "failed";
  }

  const verdict = await judgeStrips({
    card,
    entries: done.map((r) => ({ image: r.image, fill: cardText(snap, r.sub.white_card_id), bubble: r.script.panels[3].dialogue, title: r.script.title })),
    crowd: room.mode === "party",
    deadlineMs: BUDGET_MS - (Date.now() - started),
  });
  console.info(`[room] ${code} strip4 critic=${verdict.model ?? "canned"} degraded=${verdict.degraded} total=${Date.now() - started}ms`);

  await tx(async (db) => {
    const locked = await loadRoom(code, db, true);
    if (!locked || locked.room.status !== room.status || locked.room.lock_token !== token) return; // the lease moved on: another request owns this round now
    const judged = done.map((r, i) => ({
      ...r.sub,
      narrator: r.script.narrator ?? "", // 4-panel strips have no narrator bar (older scripts still carry one)
      crowd_line: verdict.crowdLines[i],
      critic_score: verdict.scores[i].total,
      critic_breakdown: verdict.scores[i],
      strip_meta: { ...(r.sub.strip_meta ?? { script: r.script }), lastWord: verdict.lastWords[i] },
    }));
    for (const s of judged) {
      await db.query("update public.room_submissions set narrator = $2, crowd_line = $3, critic_score = $4, critic_breakdown = $5::jsonb, strip_meta = $6::jsonb where id = $1", [
        s.id,
        s.narrator,
        s.crowd_line,
        s.critic_score,
        JSON.stringify(s.critic_breakdown),
        JSON.stringify(s.strip_meta),
      ]);
    }
    await recordCards(judged.map((s) => s.white_card_id), [], db);
    if (room.mode === "party") {
      await db.query(
        "update public.rooms set status = 'r1_vote', r1_roast = $2, vote_deadline_at = now() + make_interval(secs => $3), lock_until = null, updated_at = now() where code = $1",
        [code, verdict.roast, VOTE_SECONDS],
      );
      return;
    }
    // 1V1: the blind Critic decides. A tie goes to a human over the AI Rival, then to the earlier LOCK IN.
    const bot = new Set(locked.players.filter((p) => p.is_bot).map((p) => p.id));
    const winner = [...judged].sort(
      (a, b) => (b.critic_score ?? 0) - (a.critic_score ?? 0) || Number(bot.has(a.player_id)) - Number(bot.has(b.player_id)) || a.submitted_at.getTime() - b.submitted_at.getTime(),
    )[0];
    for (const s of judged) await db.query("update public.room_players set score = score + $2 where id = $1", [s.player_id, s.critic_score ?? 0]);
    await db.query("update public.room_submissions set is_winner = true where id = $1", [winner.id]);
    await recordCards([], [winner.white_card_id], db);
    await revealRound(db, room, 1, winner, verdict.roast);
  });
  return "done";
}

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

/** Thrown inside the lease transaction to roll it back when today's match budget is spent. */
class DailyCapSpent extends Error {}

/**
 * Take a render lease, and for the first lease of a render step also charge one match to today's shared budget, in
 * ONE transaction: either both commit, or (budget spent, or any database error) neither the lease nor press_attempts
 * changes. A retry of a step that already paid (press_attempts > 0 before this lease) does not charge again.
 */
async function takeRenderLease(code: string): Promise<NonNullable<Awaited<ReturnType<typeof takeLease>>> | null | "capped" | "unavailable"> {
  try {
    return await tx(async (db) => {
      const leased = await takeLease(code, ["r1_render", "r2_render"], db);
      if (leased && leased.press_attempts === 1 && !(await takeDailyMatchIn(db)).ok) throw new DailyCapSpent();
      return leased;
    });
  } catch (e) {
    if (e instanceof DailyCapSpent) return "capped";
    console.warn(`[room] ${code} render lease/daily budget unavailable, failing closed: ${(e as Error).message}`);
    return "unavailable";
  }
}

/**
 * Render and judge the current round. "busy" when another request holds the lease or the room is not rendering;
 * "capped" when today's shared match budget (DAILY_MATCH_CAP) is spent, and "unavailable" when Postgres could not
 * take the lease and the budget; in both of those no AI call is made and the room is left exactly as it was.
 */
export async function renderRound(code: string, started = Date.now()): Promise<"done" | "busy" | "failed" | "capped" | "unavailable"> {
  const leased = await takeRenderLease(code);
  if (leased === "capped" || leased === "unavailable") return leased;
  if (!leased) return "busy";
  const token = leased.lock_token;
  const final = leased.press_attempts >= PRESS_ATTEMPTS; // the last try goes ahead with any 2+ panels
  const snap = (await loadRoom(code))!;
  const { room } = snap;
  const round = room.status === "r2_render" ? 2 : 1;
  try {
    if (room.format === "strip4") return await renderStrips(snap, leased, started);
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
      const script = s.strip_meta?.script;
      return {
        side: p?.is_bot ? "b" : "a",
        who: p?.display_name ?? "?",
        imageUrl: s.panel_url ?? "",
        ...(script ? { format: "strip4" as const, script, thumbUrl: s.strip_meta?.thumbUrl ?? s.panel_url ?? "" } : {}),
        bubble: script ? script.panels[3].dialogue : s.bubble,
        whiteCard: fillOf(snap, s),
        narrator: s.narrator ?? script?.narrator ?? narratorFallback(roundCard(snap, s.round), fillOf(snap, s)),
        scores: s.critic_breakdown ?? { concept: 0, comedy: 0, wildcard: 0, bonus: 0, total: 0 },
      };
    };
    const critic = (id: string) => snap.subs.filter((s) => s.player_id === id).reduce((n, s) => n + (s.critic_score ?? 0), 0);
    const podium = [...players].sort((a, b) => b.score - a.score || critic(b.id) - critic(a.id)).map((p) => ({ name: p.display_name, color: p.color, score: p.score }));
    if (room.format === "strip4") {
      // One round: the winning strip is the comic; the Critic wrote its sign-off while judging, so no AI call here.
      const w = snap.subs.find((x) => x.id === room.r1_winner_submission_id);
      if (!w?.panel_url || !w.strip_meta?.script) throw new Error("the winning strip is missing");
      const winnerName = nameOf(w.player_id)?.display_name ?? "?";
      const comic: ComicRecord = {
        id: room.match_id,
        createdAt: new Date().toISOString(),
        format: "strip4",
        title: w.strip_meta.script.title,
        blackCard: roundCard(snap, 1),
        twistCard: "",
        canon: [toPanel(w)],
        cut: snap.subs.filter((s) => s.round === 1 && s.panel_url && s.strip_meta?.script && s.id !== w.id).map(toPanel),
        roasts: [room.r1_roast ?? ""],
        lastWord: w.strip_meta.lastWord,
        finalScore: { you: podium[0]?.score ?? 0, rival: podium[1]?.score ?? 0 },
        champion: "tie",
        mode: room.mode,
        winnerLabel: strip4Label(winnerName, room.mode),
        podium,
        styleId: room.style_id,
        packSlug: snap.pack?.slug ?? null,
      };
      if (!(await holdsLease(code, token))) return "busy";
      console.info(`[room] ${code} publishing strip4 ${comic.id}`);
      return await finishPublish(code, token, await saveComic(comic, true));
    }
    const w1 = snap.subs.find((x) => x.id === room.r1_winner_submission_id);
    const w2 = snap.subs.find((x) => x.id === room.r2_winner_submission_id);
    if (!w1?.panel_url || !w2?.panel_url) throw new Error("a canon panel is missing");
    const canon = [toPanel(w1), toPanel(w2)];
    const cut = snap.subs.filter((s) => s.panel_url && s.id !== w1.id && s.id !== w2.id).map(toPanel);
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
