import "server-only";
import { CORE_DECK, type Deck } from "@/lib/deck";
import { NEXT_FALLBACK, narratorFallback } from "@/lib/narrator";
import { PERSONA_IDS, PERSONAS, isPersona, type PersonaId } from "@/lib/personas";
import { STYLE_IDS, cleanStyle, type StyleId } from "@/lib/styles";
import {
  ACTIVE_VIEWER_SECONDS,
  REVEAL_SECONDS,
  SHOWCASE_SECONDS,
  STRIP_VOTE_SECONDS,
  VOTE_SECONDS,
  roundOfStatus,
  type ArenaMatchView,
  type ArenaPanel,
  type ArenaPanelView,
  type ArenaRoundView,
  type ArenaStatus,
  type ArenaView,
  type Side,
} from "@/lib/arena";
import { judge, judgeStrips, rivalMove, writeRivalStrip } from "@/lib/server/comedy";
import { lastWordFor, saveComic } from "@/lib/server/comics";
import { sql, tx } from "@/lib/server/db";
import { renderDeadline, renderPanel, renderStrip, type ImageRef } from "@/lib/server/gemini";
import { deckOf, packCards } from "@/lib/server/packs";
import { fourPanelPrompt, panelPrompt, panelStory } from "@/lib/server/prompts";
import { putMedia, readMediaUrl } from "@/lib/server/storage";
import { storeStrip } from "@/lib/server/strips";
import type { ComicRecord, PanelResult, Scores, StripFormat } from "@/lib/types";

// The Live AI vs. AI Spectator Arena on public.arena_matches / arena_votes / arena_viewers.
//
// Spend guard, in layers:
//  1. Nothing runs on a schedule. Every step is a POST /api/arena/advance from a spectator's open, visible tab.
//  2. A new match starts only inside one transaction that holds a Postgres advisory lock and checks: no live match
//     (also a unique index on the database), at least COOLDOWN seconds since the last match started, the last
//     match's 15s showcase is over, today's match cap is not spent, and the caller is a spectator seen in the
//     last 15 seconds. So concurrent spectators share one render, and an empty /watch makes zero AI calls.
//  3. Each paid step (render a round, publish) takes a lease token on the match row; every write checks the token,
//     a lease runs out after LEASE_SECONDS, and a step gives up after MAX_ATTEMPTS leases.

const COOLDOWN_SECONDS = Math.max(30, Number(process.env.ARENA_COOLDOWN_SECONDS) || 90);
const DAILY_MATCH_CAP = Math.max(1, Number(process.env.ARENA_DAILY_MATCH_CAP) || 30); // ~$6/day worst case, about 50 min of live battles
const LEASE_SECONDS = 75; // longer than the 60-second function limit
const MAX_ATTEMPTS = 3;
const STALE_MINUTES = 10; // a live match untouched this long is abandoned (no AI call), so a new one can start
const BUDGET_MS = 54_000;
const START_LOCK = 72_026_1209; // pg_advisory_xact_lock key for "start a new arena match"

interface MatchRow {
  id: string;
  status: ArenaStatus;
  style_id: StyleId;
  pack_slug: string | null;
  persona_a: string;
  persona_b: string;
  black_card: string;
  r1_next_prompt: string | null;
  r1_panel_a: ArenaPanel | null;
  r1_panel_b: ArenaPanel | null;
  r1_winner: Side | null;
  r1_roast: string | null;
  r2_panel_a: ArenaPanel | null;
  r2_panel_b: ArenaPanel | null;
  r2_winner: Side | null;
  r2_roast: string | null;
  comic_id: string | null;
  phase_ends_at: Date | null;
  lease_token: string | null;
  lease_expires_at: Date | null;
  attempts: number;
  viewer_count: number;
  format: StripFormat;
  created_at: Date;
  updated_at: Date;
}

const LIVE = "status not in ('done', 'failed')";
const past = (d: Date | null) => Boolean(d && d.getTime() <= Date.now());
const isLive = (m: MatchRow) => m.status !== "done" && m.status !== "failed";
const leaseFree = (m: MatchRow) => !m.lease_expires_at || past(m.lease_expires_at);
const personaOf = (id: string) => PERSONAS[isPersona(id) ? id : "hr_bot"];
const ext = (type: string) => (type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png");
const mediaBase = (m: MatchRow) => `arena-${m.id.replace(/-/g, "").slice(0, 16)}`;
const comicIdOf = (m: MatchRow) => `arena-${m.id.replace(/-/g, "").slice(0, 16)}`;
const roundCard = (m: MatchRow, round: 1 | 2) => (round === 1 ? m.black_card : (m.r1_next_prompt ?? NEXT_FALLBACK));
const panelsOf = (m: MatchRow, round: 1 | 2): [ArenaPanel | null, ArenaPanel | null] => (round === 1 ? [m.r1_panel_a, m.r1_panel_b] : [m.r2_panel_a, m.r2_panel_b]);

async function latest(): Promise<MatchRow | null> {
  const [m] = await sql<MatchRow>("select * from public.arena_matches order by created_at desc limit 1");
  return m ?? null;
}

async function tally(matchId: string): Promise<Record<1 | 2, { a: number; b: number }>> {
  const rows = await sql<{ round: number; choice: Side; n: number }>(
    "select round, choice, count(*)::int as n from public.arena_votes where match_id = $1 group by round, choice",
    [matchId],
  );
  const out: Record<1 | 2, { a: number; b: number }> = { 1: { a: 0, b: 0 }, 2: { a: 0, b: 0 } };
  for (const r of rows) out[r.round as 1 | 2][r.choice] = r.n;
  return out;
}

/** The crowd's winner; a tie goes to the Cat Critic's blind score (gemini-4-neon), then to side A. */
function crowdWinner(votes: { a: number; b: number }, a: ArenaPanel | null, b: ArenaPanel | null): { winner: Side; tieBreak: boolean } {
  if (votes.a !== votes.b) return { winner: votes.a > votes.b ? "a" : "b", tieBreak: false };
  return { winner: (a?.scores?.total ?? 0) >= (b?.scores?.total ?? 0) ? "a" : "b", tieBreak: true };
}

// --- spectators --------------------------------------------------------------------------------------------

/** Record a heartbeat for this spectator on the current match (at most one write every 4 seconds). */
async function heartbeat(matchId: string, viewerHash: string): Promise<void> {
  await sql(
    `insert into public.arena_viewers (match_id, viewer_hash) values ($1, $2)
     on conflict (match_id, viewer_hash) do update set last_seen_at = now() where public.arena_viewers.last_seen_at < now() - interval '4 seconds'`,
    [matchId, viewerHash],
  );
  if (Math.random() < 0.01) void sql("delete from public.arena_viewers where last_seen_at < now() - interval '1 hour'").catch(() => {});
}

async function liveViewers(): Promise<number> {
  const [r] = await sql<{ n: number }>(
    "select count(distinct viewer_hash)::int as n from public.arena_viewers where last_seen_at > now() - make_interval(secs => $1)",
    [ACTIVE_VIEWER_SECONDS],
  );
  return r?.n ?? 0;
}

async function isActiveViewer(viewerHash: string): Promise<boolean> {
  const rows = await sql("select 1 from public.arena_viewers where viewer_hash = $1 and last_seen_at > now() - make_interval(secs => $2) limit 1", [viewerHash, ACTIVE_VIEWER_SECONDS]);
  return rows.length > 0;
}

// --- reading -----------------------------------------------------------------------------------------------

interface StartGate {
  canStart: boolean;
  cooldownSec: number;
  capped: boolean;
}

async function startGate(last: MatchRow | null): Promise<StartGate> {
  if (last && isLive(last)) return { canStart: false, cooldownSec: 0, capped: false };
  const [r] = await sql<{ today: number }>("select count(*)::int as today from public.arena_matches where created_at > now() - interval '1 day'");
  const capped = (r?.today ?? 0) >= DAILY_MATCH_CAP;
  if (!last) return { canStart: !capped, cooldownSec: 0, capped };
  const now = Date.now();
  const cooldown = Math.max(0, COOLDOWN_SECONDS - (now - last.created_at.getTime()) / 1000);
  const showcase = last.status === "done" ? Math.max(0, SHOWCASE_SECONDS - (now - last.updated_at.getTime()) / 1000) : 0;
  const wait = Math.ceil(Math.max(cooldown, showcase));
  return { canStart: !capped && wait === 0, cooldownSec: wait, capped };
}

/** Whether an advance call would find work to do right now. */
function isDue(m: MatchRow | null, gate: StartGate): boolean {
  if (!m || !isLive(m)) return gate.canStart;
  // At the retry cap a free render is still due: the next advance marks the match failed (no AI call) instead of freezing.
  if (m.status === "r1_render" || m.status === "r2_render") return leaseFree(m);
  return past(m.phase_ends_at) && leaseFree(m);
}

function panelView(p: ArenaPanel | null, showScore: boolean): ArenaPanelView | null {
  if (!p) return null;
  return {
    imageUrl: p.imageUrl,
    fill: p.fill,
    bubble: p.bubble,
    narrator: p.narrator ?? null,
    ...(p.script ? { script: p.script, thumbUrl: p.thumbUrl ?? p.imageUrl } : {}),
    ...(showScore && p.scores ? { criticScore: p.scores.total } : {}),
  };
}

function matchView(m: MatchRow, votes: Record<1 | 2, { a: number; b: number }>): ArenaMatchView {
  const rounds: ArenaRoundView[] = [];
  const r1Locked = Boolean(m.r1_winner);
  const [a1, b1] = panelsOf(m, 1);
  rounds.push({
    card: m.black_card,
    a: panelView(a1, r1Locked),
    b: panelView(b1, r1Locked),
    votesA: votes[1].a,
    votesB: votes[1].b,
    winner: m.r1_winner,
    tieBreak: r1Locked && votes[1].a === votes[1].b,
    roast: r1Locked ? m.r1_roast : null,
  });
  if (r1Locked && m.status !== "r1_reveal" && m.format !== "strip4") {
    const r2Locked = Boolean(m.r2_winner);
    const card = roundCard(m, 2);
    const [a2, b2] = panelsOf(m, 2);
    rounds.push({
      card,
      a: m.status === "r2_render" ? null : panelView(a2, r2Locked),
      b: m.status === "r2_render" ? null : panelView(b2, r2Locked),
      votesA: votes[2].a,
      votesB: votes[2].b,
      winner: m.r2_winner,
      tieBreak: r2Locked && votes[2].a === votes[2].b,
      roast: r2Locked ? m.r2_roast : null,
    });
  }
  return {
    id: m.id,
    status: m.status,
    format: m.format === "strip4" ? "strip4" : "strip2",
    round: m.format === "strip4" ? 1 : roundOfStatus(m.status),
    styleId: cleanStyle(m.style_id),
    packSlug: m.pack_slug,
    personaA: (isPersona(m.persona_a) ? m.persona_a : "hr_bot") as PersonaId,
    personaB: (isPersona(m.persona_b) ? m.persona_b : "goblin_intern") as PersonaId,
    phaseEndsAt: m.phase_ends_at?.getTime() ?? null,
    rendering: Boolean(m.lease_expires_at && !past(m.lease_expires_at)),
    rounds,
    comicId: m.comic_id,
    createdAt: m.created_at.getTime(),
  };
}

/**
 * The shared live state, plus this spectator's heartbeat. Makes no AI call. Only a caller that sent back its
 * signed voter cookie counts as a spectator (`counted`), so a script that drops cookies never inflates the count.
 */
export async function arenaState(viewerHash: string, counted: boolean): Promise<ArenaView> {
  const m = await latest();
  if (m && counted) await heartbeat(m.id, viewerHash);
  const [viewerCount, gate, votes, mine] = await Promise.all([
    liveViewers(),
    startGate(m),
    m ? tally(m.id) : Promise.resolve({ 1: { a: 0, b: 0 }, 2: { a: 0, b: 0 } } as Record<1 | 2, { a: number; b: number }>),
    m && (m.status === "r1_vote" || m.status === "r2_vote")
      ? sql<{ choice: Side }>("select choice from public.arena_votes where match_id = $1 and round = $2 and voter_hash = $3", [m.id, roundOfStatus(m.status), viewerHash])
      : Promise.resolve([] as { choice: Side }[]),
  ]);
  if (m && isLive(m) && viewerCount > m.viewer_count) void sql("update public.arena_matches set viewer_count = $2 where id = $1 and viewer_count < $2", [m.id, viewerCount]).catch(() => {});
  return {
    serverNow: Date.now(),
    viewerCount: Math.max(viewerCount, 1),
    match: m && m.status !== "failed" ? matchView(m, votes) : null,
    myVote: mine[0]?.choice ?? null,
    canStartNext: gate.canStart,
    cooldownSec: gate.cooldownSec,
    due: isDue(m, gate),
    capped: gate.capped,
  };
}

// --- voting ------------------------------------------------------------------------------------------------

export class ArenaError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/**
 * One crowd vote per spectator per round. The match row is read `for share`, so the step that closes the vote
 * (which takes the row `for update`) waits for every vote already in flight and no vote lands after the count.
 */
export async function arenaVote(viewerHash: string, matchId: string, round: 1 | 2, choice: Side): Promise<{ votesA: number; votesB: number; myVote: Side }> {
  await tx(async (db) => {
    const { rows: [m] } = await db.query<{ status: ArenaStatus; open: boolean }>(
      // clock_timestamp(), not now(): the deadline is checked after the shared lock is held, so a vote that waited
      // behind the publishing lease is refused instead of landing after the final count.
      "select status, phase_ends_at > clock_timestamp() and lease_token is null as open from public.arena_matches where id = $1 for share",
      [matchId],
    );
    if (!m) throw new ArenaError("That battle is over.", 404);
    if (m.status !== `r${round}_vote` || !m.open) throw new ArenaError("Voting is closed for this round.", 409);
    const { rows: seen } = await db.query(
      "select 1 from public.arena_viewers where match_id = $1 and viewer_hash = $2 and last_seen_at > now() - make_interval(secs => $3)",
      [matchId, viewerHash, ACTIVE_VIEWER_SECONDS * 2],
    );
    if (!seen.length) throw new ArenaError("Tune in to the live battle before you vote.", 403);
    const { rowCount } = await db.query(
      "insert into public.arena_votes (match_id, round, voter_hash, choice) values ($1, $2, $3, $4) on conflict do nothing",
      [matchId, round, viewerHash, choice],
    );
    if (!rowCount) throw new ArenaError("You already voted this round.", 409);
  });
  const votes = await tally(matchId);
  return { votesA: votes[round].a, votesB: votes[round].b, myVote: choice };
}

// --- advancing ---------------------------------------------------------------------------------------------

export type AdvanceResult = "started" | "rendered" | "locked" | "published" | "busy" | "wait" | "cooldown" | "capped" | "no_viewers" | "failed" | "abandoned";

/** Either an answer now, or paid work that already holds the lease (the route streams keepalive spaces while it runs). */
export type AdvancePlan = { now: AdvanceResult } | { run: (started: number) => Promise<AdvanceResult> };

/** Take the lease for `status`. Out of attempts: the match fails instead (no AI call). */
async function takeLease(m: MatchRow, opts: { needPhaseOver?: boolean; moveTo?: ArenaStatus } = {}): Promise<(MatchRow & { lease_token: string }) | null> {
  const [leased] = await sql<MatchRow & { lease_token: string }>(
    `update public.arena_matches set lease_token = gen_random_uuid()::text, lease_expires_at = now() + make_interval(secs => $3),
       attempts = case when $4::text is null then attempts + 1 else 1 end, status = coalesce($4::text, status), updated_at = now()
     where id = $1 and status = $2 and (lease_expires_at is null or lease_expires_at < now())
       and ($4::text is not null or attempts < $5) ${opts.needPhaseOver ? "and phase_ends_at <= now()" : ""}
     returning *`,
    [m.id, m.status, LEASE_SECONDS, opts.moveTo ?? null, MAX_ATTEMPTS],
  );
  if (leased) return leased;
  if (!opts.moveTo) {
    const [gaveUp] = await sql<{ id: string }>(
      `update public.arena_matches set status = 'failed', lease_token = null, lease_expires_at = null, updated_at = now()
       where id = $1 and status = $2 and (lease_expires_at is null or lease_expires_at < now()) and attempts >= $3 returning id`,
      [m.id, m.status, MAX_ATTEMPTS],
    );
    if (gaveUp) console.error(`[arena] ${m.id} gave up after ${MAX_ATTEMPTS} attempts at ${m.status}`);
  }
  return null;
}

const releaseLease = (id: string, token: string) =>
  sql("update public.arena_matches set lease_token = null, lease_expires_at = null where id = $1 and lease_token = $2", [id, token]).catch(() => {});

/** Close Round 1's vote: lock the crowd's Canon Panel 1 and open the 8-second reveal. Database only, no AI. */
async function closeRound1(id: string): Promise<boolean> {
  return tx(async (db) => {
    const { rows: [m] } = await db.query<MatchRow>("select * from public.arena_matches where id = $1 for update", [id]);
    if (!m || m.status !== "r1_vote" || !past(m.phase_ends_at)) return false;
    const { rows } = await db.query<{ choice: Side; n: number }>("select choice, count(*)::int as n from public.arena_votes where match_id = $1 and round = 1 group by choice", [id]);
    const votes = { a: rows.find((r) => r.choice === "a")?.n ?? 0, b: rows.find((r) => r.choice === "b")?.n ?? 0 };
    const { winner } = crowdWinner(votes, m.r1_panel_a, m.r1_panel_b);
    const next = (winner === "a" ? m.r1_panel_a : m.r1_panel_b)?.nextPrompt ?? NEXT_FALLBACK;
    await db.query(
      `update public.arena_matches set r1_winner = $2, r1_next_prompt = $3, status = 'r1_reveal', phase_ends_at = now() + make_interval(secs => $4), updated_at = now() where id = $1`,
      [id, winner, next, REVEAL_SECONDS],
    );
    return true;
  });
}

/** Pick the next battle: two different personas, the next Style Cartridge in rotation, and a Black Card. */
async function nextLineup(last: MatchRow | null): Promise<{ a: PersonaId; b: PersonaId; style: StyleId; card: string; packSlug: string | null }> {
  const shuffled = [...PERSONA_IDS].sort(() => Math.random() - 0.5);
  const style = STYLE_IDS[(STYLE_IDS.indexOf(cleanStyle(last?.style_id)) + (last ? 1 : 0)) % STYLE_IDS.length];
  let deck: Deck = CORE_DECK;
  if (Math.random() < 0.5) {
    const [featured] = await sql<{ slug: string }>("select slug from public.custom_packs where is_featured order by random() limit 1");
    const pack = featured ? await packCards(featured.slug) : null;
    if (pack) deck = deckOf(pack);
  }
  return { a: shuffled[0], b: shuffled[1], style, card: deck.drawBlack().text, packSlug: deck.packSlug };
}

/**
 * Start a new match, atomically. One transaction holds an advisory lock so two spectators can never both pass the
 * checks; the unique live-match index is the backstop. The new row is created already holding the render lease.
 */
async function tryStart(viewerHash: string, hadCookie: boolean): Promise<{ match: MatchRow & { lease_token: string } } | { now: AdvanceResult }> {
  const last = await latest();
  // A spectator must be on /watch right now: heartbeats attach to a match, so the very first match ever only needs the cookie.
  if (!hadCookie || (last && !(await isActiveViewer(viewerHash)))) return { now: "no_viewers" };
  const lineup = await nextLineup(last);
  try {
    return await tx(async (db) => {
      await db.query("select pg_advisory_xact_lock($1)", [START_LOCK]);
      const { rows: [g] } = await db.query<{ live: number; since_created: number | null; since_end: number | null; last_status: ArenaStatus | null; today: number }>(
        `select (select count(*)::int from public.arena_matches where ${LIVE}) as live,
                (select extract(epoch from now() - max(created_at))::float8 from public.arena_matches) as since_created,
                (select extract(epoch from now() - updated_at)::float8 from public.arena_matches order by created_at desc limit 1) as since_end,
                (select status from public.arena_matches order by created_at desc limit 1) as last_status,
                (select count(*)::int from public.arena_matches where created_at > now() - interval '1 day') as today`,
      );
      if (g.live > 0) return { now: "busy" as const };
      if (g.today >= DAILY_MATCH_CAP) return { now: "capped" as const };
      if (g.since_created !== null && g.since_created < COOLDOWN_SECONDS) return { now: "cooldown" as const };
      if (g.last_status === "done" && g.since_end !== null && g.since_end < SHOWCASE_SECONDS) return { now: "cooldown" as const };
      const viewers = (await db.query<{ n: number }>("select count(distinct viewer_hash)::int as n from public.arena_viewers where last_seen_at > now() - make_interval(secs => $1)", [ACTIVE_VIEWER_SECONDS])).rows[0]?.n ?? 0;
      const { rows: [m] } = await db.query<MatchRow & { lease_token: string }>(
        `insert into public.arena_matches (status, style_id, pack_slug, persona_a, persona_b, black_card, lease_token, lease_expires_at, attempts, viewer_count, format)
         values ('r1_render', $1, $2, $3, $4, $5, gen_random_uuid()::text, now() + make_interval(secs => $6), 1, $7, 'strip4') returning *`,
        [lineup.style, lineup.packSlug, lineup.a, lineup.b, lineup.card, LEASE_SECONDS, Math.max(1, viewers)],
      );
      return { match: m };
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return { now: "busy" }; // the live-match index caught a racing start
    throw e;
  }
}

/** Plan one advance: cheap checks answer at once; paid work is returned already holding its lease. */
export async function planAdvance(viewerHash: string, hadCookie: boolean): Promise<AdvancePlan> {
  const m = await latest();
  // Every paid step (and every new match) needs the caller to be a spectator on /watch right now.
  const watching = async () => hadCookie && (await isActiveViewer(viewerHash));
  if (m && isLive(m)) {
    if (m.updated_at.getTime() < Date.now() - STALE_MINUTES * 60_000 && leaseFree(m)) {
      await sql(`update public.arena_matches set status = 'failed', lease_token = null, lease_expires_at = null, updated_at = now() where id = $1 and ${LIVE} and updated_at < now() - make_interval(mins => $2)`, [m.id, STALE_MINUTES]);
      return { now: "abandoned" };
    }
    if (!leaseFree(m)) return { now: "busy" };
    switch (m.status) {
      case "r1_render":
      case "r2_render": {
        if (!(await watching())) return { now: "no_viewers" };
        const leased = await takeLease(m);
        return leased ? { run: (started) => renderRound(leased, roundOfStatus(m.status), started) } : { now: "busy" };
      }
      case "r1_vote": {
        if (!past(m.phase_ends_at)) return { now: "wait" };
        if (m.format !== "strip4") return { now: (await closeRound1(m.id)) ? "locked" : "busy" };
        // A 4-panel battle is one round: the crowd's pick is published straight away.
        if (!(await watching())) return { now: "no_viewers" };
        const leased = await takeLease(m, { needPhaseOver: true });
        return leased ? { run: () => publishStrips(leased) } : { now: "busy" };
      }
      case "r1_reveal": {
        if (!past(m.phase_ends_at)) return { now: "wait" };
        if (!(await watching())) return { now: "no_viewers" };
        const leased = await takeLease(m, { needPhaseOver: true, moveTo: "r2_render" });
        return leased ? { run: (started) => renderRound(leased, 2, started) } : { now: "busy" };
      }
      case "r2_vote": {
        if (!past(m.phase_ends_at)) return { now: "wait" };
        if (!(await watching())) return { now: "no_viewers" };
        const leased = await takeLease(m, { needPhaseOver: true });
        return leased ? { run: () => publish(leased) } : { now: "busy" };
      }
    }
  }
  const started = await tryStart(viewerHash, hadCookie);
  if ("now" in started) return started;
  console.info(`[arena] ${started.match.id} started: ${started.match.persona_a} vs ${started.match.persona_b}, style ${started.match.style_id}, pack ${started.match.pack_slug ?? "core"}`);
  return { run: (t) => renderRound(started.match, 1, t).then((r) => (r === "rendered" ? "started" : r)) };
}

// --- the paid steps ----------------------------------------------------------------------------------------

/** Draw both personas' panels for `round` (in parallel), then one blind Critic pass for captions and scores. */
async function renderRound(m: MatchRow & { lease_token: string }, round: 1 | 2, started: number): Promise<AdvanceResult> {
  if (m.format === "strip4") return renderStrips(m, started);
  const token = m.lease_token;
  const status: ArenaStatus = round === 1 ? "r1_render" : "r2_render";
  try {
    const deck = m.pack_slug ? deckOf(await packCards(m.pack_slug)) : CORE_DECK;
    const card = roundCard(m, round);
    let panelOne: string | null = null;
    let story: string | undefined;
    let canonRefs: ImageRef[] = [];
    if (round === 2) {
      const canon = m.r1_winner === "b" ? m.r1_panel_b : m.r1_panel_a;
      if (!canon) throw new Error("Canon Panel 1 is missing");
      story = panelStory(m.black_card, canon.fill);
      panelOne = `${story} (Narrator caption: ${canon.narrator ?? narratorFallback(m.black_card, canon.fill)})`;
      const img = await readMediaUrl(canon.imageUrl);
      if (!img) throw new Error("Canon Panel 1 could not be loaded");
      canonRefs = [img];
    }
    const existing = panelsOf(m, round);
    const handA = deck.dealHand();
    const hands = { a: handA, b: deck.dealHand(handA.map((c) => c.id)) };
    const draw = async (side: Side, have: ArenaPanel | null): Promise<{ panel: ArenaPanel; image: ImageRef } | null> => {
      try {
        if (have) {
          const image = await readMediaUrl(have.imageUrl);
          if (image) return { panel: have, image };
        }
        const persona = personaOf(side === "a" ? m.persona_a : m.persona_b);
        const move = await rivalMove({ card, panelOne, hand: hands[side], persona, freestyleOdds: 0.35 });
        const img = await renderPanel(panelPrompt({ round, card, panelOne: story, fill: move.fill, bubble: move.bubble, hasSketch: false, gag: move.gag, styleId: m.style_id }), canonRefs);
        const imageUrl = await putMedia(`panels/${mediaBase(m)}/r${round}-${side}-${crypto.randomUUID().slice(0, 8)}.${ext(img.type)}`, img.body, img.type);
        const panel: ArenaPanel = { imageUrl, fill: move.fill, cardId: move.card?.id ?? null, bubble: move.bubble, gag: move.gag, model: img.model };
        // Keep a finished panel at once, so a retry after a timeout only redraws what is missing.
        const saved = await sql(`update public.arena_matches set r${round}_panel_${side} = $2::jsonb, updated_at = now() where id = $1 and lease_token = $3 returning id`, [m.id, JSON.stringify(panel), token]);
        return saved.length ? { panel, image: img } : null;
      } catch (e) {
        console.error(`[arena] ${m.id} r${round} panel ${side} failed: ${(e as Error).message}`);
        return null;
      }
    };
    const [A, B] = await Promise.all([draw("a", existing[0]), draw("b", existing[1])]);
    if (!A || !B) {
      await releaseLease(m.id, token);
      return "failed";
    }
    const verdict = await judge({
      card,
      panelOne,
      round,
      a: { image: A.image, fill: A.panel.fill, bubble: A.panel.bubble },
      b: { image: B.image, fill: B.panel.fill, bubble: B.panel.bubble },
      deadlineMs: BUDGET_MS - (Date.now() - started),
    });
    const finish = (p: ArenaPanel, i: 0 | 1): ArenaPanel => ({
      ...p,
      narrator: verdict.narrators[i] ?? narratorFallback(card, p.fill),
      scores: verdict.scores[i],
      ...(verdict.nextPrompts ? { nextPrompt: verdict.nextPrompts[i] } : {}),
    });
    const done = await sql(
      `update public.arena_matches set r${round}_panel_a = $2::jsonb, r${round}_panel_b = $3::jsonb, r${round}_roast = $4, status = $5,
         phase_ends_at = now() + make_interval(secs => $6), lease_token = null, lease_expires_at = null, attempts = 0, updated_at = now()
       where id = $1 and lease_token = $7 and status = $8 returning id`,
      [m.id, JSON.stringify(finish(A.panel, 0)), JSON.stringify(finish(B.panel, 1)), verdict.roast, `r${round}_vote`, VOTE_SECONDS, token, status],
    );
    console.info(`[arena] ${m.id} r${round} rendered in ${Date.now() - started}ms critic=${verdict.model ?? "canned"} saved=${done.length > 0}`);
    return done.length ? "rendered" : "busy";
  } catch (e) {
    await releaseLease(m.id, token);
    throw e;
  }
}

/** A 4-panel battle: both personas write and draw a whole strip in parallel, then one blind Critic pass over both. */
async function renderStrips(m: MatchRow & { lease_token: string }, started: number): Promise<AdvanceResult> {
  const token = m.lease_token;
  try {
    const deck = m.pack_slug ? deckOf(await packCards(m.pack_slug)) : CORE_DECK;
    const card = m.black_card;
    const handA = deck.dealHand();
    const hands = { a: handA, b: deck.dealHand(handA.map((c) => c.id)) };
    const draw = async (side: Side, have: ArenaPanel | null): Promise<{ panel: ArenaPanel; image: ImageRef } | null> => {
      try {
        if (have?.script) {
          const image = await readMediaUrl(have.thumbUrl ?? have.imageUrl);
          if (image) return { panel: have, image };
        }
        const persona = personaOf(side === "a" ? m.persona_a : m.persona_b);
        const strip = await writeRivalStrip({ card, hand: hands[side], persona, freestyleOdds: 0.35 });
        const img = await renderStrip(fourPanelPrompt({ script: strip.script, styleId: m.style_id, hasSketch: false }), [], renderDeadline(started));
        const stored = await storeStrip(`panels/${mediaBase(m)}/r1-${side}-${crypto.randomUUID().slice(0, 8)}`, img);
        const panel: ArenaPanel = {
          imageUrl: stored.imageUrl,
          thumbUrl: stored.thumbUrl,
          fill: strip.fill,
          cardId: strip.card?.id ?? null,
          bubble: strip.script.panels[3].dialogue,
          gag: "",
          narrator: "", // 4-panel strips have no narrator bar
          script: strip.script,
          model: img.model,
        };
        // Keep a finished strip at once, so a retry after a timeout only redraws what is missing.
        const saved = await sql(`update public.arena_matches set r1_panel_${side} = $2::jsonb, updated_at = now() where id = $1 and lease_token = $3 returning id`, [m.id, JSON.stringify(panel), token]);
        return saved.length ? { panel, image: stored.preview } : null;
      } catch (e) {
        console.error(`[arena] ${m.id} strip ${side} failed: ${(e as Error).message}`);
        return null;
      }
    };
    const [A, B] = await Promise.all([draw("a", m.r1_panel_a), draw("b", m.r1_panel_b)]);
    if (!A || !B) {
      await releaseLease(m.id, token);
      return "failed";
    }
    const verdict = await judgeStrips({
      card,
      entries: [A, B].map((x) => ({ image: x.image, fill: x.panel.cardId ? x.panel.fill : null, bubble: x.panel.bubble, title: x.panel.script?.title ?? "" })),
      crowd: false,
      deadlineMs: BUDGET_MS - (Date.now() - started),
    });
    const finish = (p: ArenaPanel, i: 0 | 1): ArenaPanel => ({ ...p, scores: verdict.scores[i], lastWord: verdict.lastWords[i] });
    const done = await sql(
      `update public.arena_matches set r1_panel_a = $2::jsonb, r1_panel_b = $3::jsonb, r1_roast = $4, status = 'r1_vote',
         phase_ends_at = now() + make_interval(secs => $5), lease_token = null, lease_expires_at = null, attempts = 0, updated_at = now()
       where id = $1 and lease_token = $6 and status = 'r1_render' returning id`,
      [m.id, JSON.stringify(finish(A.panel, 0)), JSON.stringify(finish(B.panel, 1)), verdict.roast, STRIP_VOTE_SECONDS, token],
    );
    console.info(`[arena] ${m.id} strip4 rendered in ${Date.now() - started}ms critic=${verdict.model ?? "canned"} saved=${done.length > 0}`);
    return done.length ? "rendered" : "busy";
  } catch (e) {
    await releaseLease(m.id, token);
    throw e;
  }
}

/** Close a 4-panel battle's vote and publish the crowd's strip to S3 and the gallery (the Critic's sign-off is already written). */
async function publishStrips(m: MatchRow & { lease_token: string }): Promise<AdvanceResult> {
  const token = m.lease_token;
  try {
    // Taking the lease was an UPDATE on the match row, so every vote in flight has committed: this count is final.
    const votes = await tally(m.id);
    const { winner, tieBreak } = crowdWinner(votes[1], m.r1_panel_a, m.r1_panel_b);
    const zero: Scores = { concept: 0, comedy: 0, wildcard: 0, bonus: 0, total: 0 };
    const toPanel = (side: Side): PanelResult => {
      const p = side === "a" ? m.r1_panel_a : m.r1_panel_b;
      return {
        side,
        who: personaOf(side === "a" ? m.persona_a : m.persona_b).name,
        imageUrl: p?.imageUrl ?? "",
        format: "strip4",
        ...(p?.thumbUrl ? { thumbUrl: p.thumbUrl } : {}),
        ...(p?.script ? { script: p.script } : {}),
        bubble: p?.bubble ?? "",
        whiteCard: p?.fill ?? null,
        narrator: p?.narrator ?? p?.script?.narrator ?? "",
        scores: p?.scores ?? zero,
      };
    };
    const canon = toPanel(winner);
    if (!canon.imageUrl || !canon.script) throw new Error("the winning strip is missing");
    const A = personaOf(m.persona_a);
    const B = personaOf(m.persona_b);
    const podium = [
      { name: A.name, color: A.color, score: votes[1].a },
      { name: B.name, color: B.color, score: votes[1].b },
    ].sort((x, y) => y.score - x.score);
    const champ = personaOf(winner === "a" ? m.persona_a : m.persona_b).name;
    const comic: ComicRecord = {
      id: comicIdOf(m),
      createdAt: new Date().toISOString(),
      format: "strip4",
      title: canon.script.title,
      blackCard: m.black_card,
      twistCard: "",
      canon: [canon],
      cut: [toPanel(winner === "a" ? "b" : "a")],
      roasts: [m.r1_roast ?? ""],
      lastWord: (winner === "a" ? m.r1_panel_a : m.r1_panel_b)?.lastWord,
      finalScore: { you: podium[0].score, rival: podium[1].score },
      champion: "tie",
      mode: "arena",
      winnerLabel: tieBreak ? `${champ} WINS ON THE CRITIC'S TIEBREAK!` : `${champ} WINS THE CROWD!`,
      podium,
      styleId: cleanStyle(m.style_id),
      packSlug: m.pack_slug,
    };
    const [still] = await sql("select 1 from public.arena_matches where id = $1 and lease_token = $2", [m.id, token]);
    if (!still) return "busy";
    const stored = await saveComic(comic, true);
    // Write-once adopts whatever is already stored under this id; only an AI Arena strip may stand for this match.
    if (stored.mode !== "arena") throw new Error(`comic ${stored.id} is stored but is not an AI Arena strip`);
    const moved = await sql(
      `update public.arena_matches set status = 'done', r1_winner = $2, comic_id = $3, phase_ends_at = now() + make_interval(secs => $4),
         lease_token = null, lease_expires_at = null, attempts = 0, updated_at = now()
       where id = $1 and lease_token = $5 and status = 'r1_vote' returning id`,
      [m.id, winner, stored.id, SHOWCASE_SECONDS, token],
    );
    console.info(`[arena] ${m.id} published strip4 ${stored.id} votes ${votes[1].a}-${votes[1].b}`);
    return moved.length ? "published" : "busy";
  } catch (e) {
    await releaseLease(m.id, token);
    throw e;
  }
}

/** Close Round 2's vote, get the Critic's last word, and publish the 2-panel strip to S3 and the gallery. */
async function publish(m: MatchRow & { lease_token: string }): Promise<AdvanceResult> {
  const token = m.lease_token;
  try {
    // Taking the lease was an UPDATE on the match row, so every vote in flight has committed: this count is final.
    const votes = await tally(m.id);
    const r1 = m.r1_winner ?? "a";
    const { winner: r2 } = crowdWinner(votes[2], m.r2_panel_a, m.r2_panel_b);
    const zero: Scores = { concept: 0, comedy: 0, wildcard: 0, bonus: 0, total: 0 };
    const toPanel = (p: ArenaPanel | null, side: Side, card: string): PanelResult => ({
      side,
      who: personaOf(side === "a" ? m.persona_a : m.persona_b).name,
      imageUrl: p?.imageUrl ?? "",
      bubble: p?.bubble ?? "",
      whiteCard: p?.fill ?? null,
      gag: p?.gag,
      narrator: p?.narrator ?? narratorFallback(card, p?.fill ?? null),
      scores: p?.scores ?? zero,
    });
    const card1 = m.black_card;
    const card2 = roundCard(m, 2);
    const other = (s: Side): Side => (s === "a" ? "b" : "a");
    const pick = (round: 1 | 2, s: Side) => toPanel(round === 1 ? (s === "a" ? m.r1_panel_a : m.r1_panel_b) : s === "a" ? m.r2_panel_a : m.r2_panel_b, s, round === 1 ? card1 : card2);
    const canon = [pick(1, r1), pick(2, r2)];
    if (!canon[0].imageUrl || !canon[1].imageUrl) throw new Error("a canon panel is missing");
    const A = personaOf(m.persona_a);
    const B = personaOf(m.persona_b);
    const podium = [
      { name: A.name, color: A.color, score: votes[1].a + votes[2].a },
      { name: B.name, color: B.color, score: votes[1].b + votes[2].b },
    ].sort((x, y) => y.score - x.score);
    const sweep = r1 === r2 ? personaOf(r1 === "a" ? m.persona_a : m.persona_b).name : null;
    const sign = await lastWordFor(card1, card2, canon);
    const comic: ComicRecord = {
      id: comicIdOf(m),
      createdAt: new Date().toISOString(),
      blackCard: card1,
      twistCard: card2,
      canon,
      cut: [pick(1, other(r1)), pick(2, other(r2))],
      roasts: [m.r1_roast ?? "", m.r2_roast ?? ""],
      lastWord: sign.text,
      finalScore: { you: podium[0].score, rival: podium[1].score },
      champion: "tie",
      mode: "arena",
      winnerLabel: sweep ? `${sweep} SWEEPS THE COMIC!` : "SPLIT DECISION!",
      podium,
      styleId: cleanStyle(m.style_id),
      packSlug: m.pack_slug,
    };
    const [still] = await sql("select 1 from public.arena_matches where id = $1 and lease_token = $2", [m.id, token]);
    if (!still) return "busy"; // the lease moved on while the Critic wrote
    const stored = await saveComic(comic, true);
    // Write-once adopts whatever is already stored under this id; only an AI Arena strip may stand for this match.
    if (stored.mode !== "arena") throw new Error(`comic ${stored.id} is stored but is not an AI Arena strip`);
    const moved = await sql(
      `update public.arena_matches set status = 'done', r2_winner = $2, comic_id = $3, phase_ends_at = now() + make_interval(secs => $4),
         lease_token = null, lease_expires_at = null, attempts = 0, updated_at = now()
       where id = $1 and lease_token = $5 and status = 'r2_vote' returning id`,
      [m.id, r2, stored.id, SHOWCASE_SECONDS, token],
    );
    console.info(`[arena] ${m.id} published ${stored.id} votes r1 ${votes[1].a}-${votes[1].b} r2 ${votes[2].a}-${votes[2].b} lastWord=${sign.model ?? "canned"}`);
    return moved.length ? "published" : "busy";
  } catch (e) {
    await releaseLease(m.id, token);
    throw e;
  }
}
