import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Deck } from "@/lib/deck";
import type { Pack } from "@/lib/packs";
import { cleanStyle, type StyleId } from "@/lib/styles";
import { NEXT_FALLBACK, narratorFallback } from "@/lib/narrator";
import {
  CODE_LETTERS,
  DRAW_SECONDS,
  MAX_PLAYERS,
  QUICK_BOT_SECONDS,
  SLAM_SECONDS,
  roundOf,
  stageOf,
  type RoomMode,
  type RoomPanelView,
  type RoomStatus,
  type RoomView,
} from "@/lib/rooms";
import { sql, tx, type Db } from "@/lib/server/db";
import { deckOf, packCards } from "@/lib/server/packs";
import { recordCards } from "@/lib/server/stats";
import type { Scores, StripFormat, StripScript } from "@/lib/types";

// The 1V1 and Party Mode state machine, on public.rooms / room_players / room_submissions / room_votes.
//
//   4-panel rooms (format strip4, every room created now):
//     lobby -> r1_draw -> r1_render -> (Party: r1_vote) -> r1_reveal -> publishing -> done
//   older 2-panel rooms (format strip2) still in flight:
//     lobby -> r1_draw -> r1_render -> (Party: r1_vote) -> r1_reveal -> r2_draw -> ... -> r2_reveal -> publishing -> done
//
// Every change is a conditional update inside a transaction that holds the room row (`for update`), so two players
// tapping at once, or a poll racing a tap, can never apply the same step twice. Time-based steps (the draw clock,
// the vote clock, the Quick Match bot) run lazily: any request that finds one due applies it. Rendering and
// publishing take a lease (lock_until) so exactly one request does the paid work; another may take over only after
// the lease runs out.

export const GRACE_SECONDS = 6; // after the draw clock, how long late LOCK INs are still accepted
export const REVEAL_SECONDS: Record<RoomMode, number> = { "1v1": 40, party: 30 };
const LEASE_SECONDS = 75; // longer than the 60-second function limit
/** How many leases one paid step (a round's render, or the publish) may take before the room gives up. */
export const PRESS_ATTEMPTS = 4;
const QUICK_LOBBY_SECONDS = 90;
const COLORS = ["#ff3d8b", "#37d6f2", "#ffc62e", "#2fd17c", "#f6851b", "#b98cff", "#ff4b3a"];
const BOT_NAMES = ["INKBOT 3000", "ROBO-DOODLE", "SCRIBBLE-TRON", "AUTO-PENCIL", "THE PLOTTER"];

export class RoomError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface RoomRow {
  code: string;
  match_id: string;
  mode: RoomMode;
  status: RoomStatus;
  quick: boolean;
  host_token_hash: string;
  host_plays: boolean;
  black_card_id: string | null;
  r1_next_prompt: string | null;
  r1_winner_submission_id: string | null;
  r2_winner_submission_id: string | null;
  r1_roast: string | null;
  r2_roast: string | null;
  comic_id: string | null;
  round_deadline_at: Date | null;
  vote_deadline_at: Date | null;
  bot_at: Date | null;
  lock_until: Date | null;
  lock_token: string | null;
  press_attempts: number;
  style_id: StyleId;
  pack_id: string | null;
  format: StripFormat;
  created_at: Date;
}

export interface PlayerRow {
  id: string;
  room_code: string;
  display_name: string;
  color: string;
  token_hash: string | null;
  is_host: boolean;
  is_bot: boolean;
  score: number;
  hand_ids: string[];
  ready_for: string | null;
  joined_at: Date;
  last_seen_at: Date;
}

export interface SubRow {
  id: string;
  room_code: string;
  round: 1 | 2;
  player_id: string;
  white_card_id: string | null;
  bubble: string;
  sketch_url: string | null;
  gag: string | null;
  freestyle_idea: string | null;
  panel_url: string | null;
  narrator: string | null;
  next_prompt: string | null;
  crowd_line: string | null;
  critic_score: number | null;
  critic_breakdown: Scores | null;
  votes: number;
  is_winner: boolean;
  auto: boolean;
  strip_meta: StripMeta | null;
  submitted_at: Date;
}

/** A 4-panel contender's script, preview image and the Critic's sign-off (room_submissions.strip_meta). */
export interface StripMeta {
  script: StripScript;
  thumbUrl?: string;
  lastWord?: string;
}

interface VoteRow {
  round: 1 | 2;
  voter_player_id: string;
  submission_id: string;
}

export interface Snapshot {
  room: RoomRow;
  players: PlayerRow[];
  subs: SubRow[];
  votes: VoteRow[];
  pack: Pack | null; // the room's Custom Deck Forge pack, if it plays one
  deck: Deck; // the pack layered over the core deck, or the core deck
}

// --- tokens -------------------------------------------------------------------------------------------------

export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** Who is asking: the host (the room's creator) and/or one of its players, from the hashed x-room-token. */
export function whoIs(snap: Snapshot, token: string | null): { player: PlayerRow | null; isHost: boolean } {
  if (!token || !TOKEN.test(token)) return { player: null, isHost: false };
  const h = hashToken(token);
  return { player: snap.players.find((p) => p.token_hash === h) ?? null, isHost: snap.room.host_token_hash === h };
}

// --- reading ------------------------------------------------------------------------------------------------

const rows = async <T,>(db: Db | null, text: string, params: unknown[]): Promise<T[]> => (db ? ((await db.query(text, params)).rows as T[]) : sql(text, params) as Promise<T[]>);

export async function loadRoom(code: string, db: Db | null = null, lock = false): Promise<Snapshot | null> {
  const [room] = await rows<RoomRow>(db, `select * from public.rooms where code = $1${lock ? " for update" : ""}`, [code]);
  if (!room) return null;
  const [players, subs, votes, pack] = await Promise.all([
    rows<PlayerRow>(db, "select * from public.room_players where room_code = $1 order by joined_at, id", [code]),
    rows<SubRow>(db, "select * from public.room_submissions where room_code = $1 order by submitted_at, id", [code]),
    rows<VoteRow>(db, "select round, voter_player_id, submission_id from public.room_votes where room_code = $1", [code]),
    room.pack_id ? packCards(room.pack_id, db) : Promise.resolve(null),
  ]);
  return { room, players, subs, votes, pack, deck: deckOf(pack) };
}

const humans = (s: Snapshot) => s.players.filter((p) => !p.is_bot);
const roundSubs = (s: Snapshot, round: 1 | 2) => s.subs.filter((x) => x.round === round);
const panelsOf = (s: Snapshot, round: 1 | 2) => roundSubs(s, round).filter((x) => x.panel_url);
const past = (d: Date | null, extraSec = 0) => Boolean(d && Date.now() > d.getTime() + extraSec * 1000);

/** Players who can vote this round: humans with at least one finished panel that is not their own. */
function voters(s: Snapshot, round: 1 | 2) {
  const panels = panelsOf(s, round);
  return humans(s).filter((p) => panels.some((x) => x.player_id !== p.id));
}

// --- creating and joining -----------------------------------------------------------------------------------

const randomCode = () => Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
const randomTag = () => Array.from({ length: 8 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[randomInt(36)]).join("");

function uniqueName(name: string, taken: PlayerRow[]): string {
  const names = new Set(taken.map((p) => p.display_name));
  if (!names.has(name)) return name;
  for (let i = 2; ; i++) {
    const n = `${name.slice(0, 14)} ${i}`;
    if (!names.has(n)) return n;
  }
}

async function insertPlayer(db: Db, code: string, name: string, color: string, tokenHash: string | null, isHost: boolean): Promise<PlayerRow> {
  const { rows: [p] } = await db.query<PlayerRow>(
    "insert into public.room_players (room_code, display_name, color, token_hash, is_host, is_bot) values ($1, $2, $3, $4, $5, $6) returning *",
    [code, name, color, tokenHash, isHost, tokenHash === null],
  );
  return p;
}

/** A new room. In 1V1 the creator is the host and Player 1; a Party host is the TV screen and plays only if they also join. */
export async function createRoom(opts: { mode: RoomMode; name: string; quick?: boolean; styleId?: StyleId; packId?: string | null }): Promise<{ code: string; token: string; playerId: string | null }> {
  const token = newToken();
  const h = hashToken(token);
  return tx(async (db) => {
    if (Math.random() < 0.05) await db.query("delete from public.rooms where updated_at < now() - interval '1 day'");
    for (let attempt = 0; attempt < 10; attempt++) {
      const code = randomCode();
      const { rows: made } = await db.query<{ code: string }>(
        `insert into public.rooms (code, match_id, mode, quick, host_token_hash, host_plays, bot_at, style_id, pack_id, format)
         values ($1, $2, $3, $4, $5, $6, case when $4 then now() + make_interval(secs => $7) end, $8, $9, 'strip4')
         on conflict (code) do nothing returning code`,
        [code, `room-${code.toLowerCase()}-${randomTag()}`, opts.mode, Boolean(opts.quick), h, opts.mode === "1v1", QUICK_BOT_SECONDS, cleanStyle(opts.styleId), opts.packId ?? null],
      );
      if (!made.length) continue;
      const player = opts.mode === "1v1" ? await insertPlayer(db, code, opts.name, COLORS[0], h, true) : null;
      return { code, token, playerId: player?.id ?? null };
    }
    throw new RoomError("Every room code is busy. Try again in a moment.", 503);
  });
}

/**
 * Quick Match: join the oldest open 1V1 lobby from the last 90 seconds that plays the same pack (or none), or open
 * one that drops in an AI Rival after 5 seconds. A joined lobby keeps its creator's Style Cartridge.
 */
export async function quickMatch(name: string, opts: { styleId?: StyleId; packId?: string | null } = {}): Promise<{ code: string; token: string; playerId: string; created: boolean }> {
  const joined = await tx(async (db) => {
    const { rows: [open] } = await db.query<RoomRow>(
      `select r.* from public.rooms r
       where r.mode = '1v1' and r.quick and r.status = 'lobby' and r.created_at > now() - make_interval(secs => $1)
         and r.pack_id is not distinct from $2::uuid
         and (select count(*) from public.room_players p where p.room_code = r.code) = 1
       order by r.created_at limit 1 for update of r skip locked`,
      [QUICK_LOBBY_SECONDS, opts.packId ?? null],
    );
    if (!open) return null;
    const snap = (await loadRoom(open.code, db))!;
    const token = newToken();
    const p = await insertPlayer(db, open.code, uniqueName(name, snap.players), COLORS[1], hashToken(token), false);
    await startRound(db, { ...snap, players: [...snap.players, p] }, 1);
    return { code: open.code, token, playerId: p.id, created: false };
  });
  if (joined) return joined;
  const made = await createRoom({ mode: "1v1", name, quick: true, ...opts });
  return { ...made, playerId: made.playerId!, created: true };
}

export async function joinRoom(code: string, name: string): Promise<{ token: string; playerId: string }> {
  return tx(async (db) => {
    const snap = await loadRoom(code, db, true);
    if (!snap) throw new RoomError("No room with that code.", 404);
    if (snap.room.status !== "lobby") throw new RoomError("That game has already started.", 409);
    if (snap.players.length >= MAX_PLAYERS[snap.room.mode]) throw new RoomError("That room is full.", 409);
    const token = newToken();
    const p = await insertPlayer(db, code, uniqueName(name, snap.players), COLORS[snap.players.length % COLORS.length], hashToken(token), false);
    const next = { ...snap, players: [...snap.players, p] };
    // A 1V1 starts the moment Player 2 arrives.
    if (snap.room.mode === "1v1" && next.players.length === 2) await startRound(db, next, 1);
    return { token, playerId: p.id };
  });
}

async function addBotTo(db: Db, snap: Snapshot): Promise<PlayerRow> {
  const n = snap.players.filter((p) => p.is_bot).length;
  const name = snap.room.mode === "1v1" ? "AI RIVAL" : uniqueName(BOT_NAMES[n % BOT_NAMES.length], snap.players);
  return insertPlayer(db, snap.room.code, name, COLORS[snap.players.length % COLORS.length], null, false);
}

// --- rounds -------------------------------------------------------------------------------------------------

/**
 * Deal every player a fresh 3-card hand (no repeats inside the room, pack cards first) and open the draw step with
 * a shared clock. Round 1 runs once per room (under the room lock), so it is where a pack's play count goes up.
 */
async function startRound(db: Db, snap: Snapshot, round: 1 | 2): Promise<void> {
  const used = new Set(snap.players.flatMap((p) => p.hand_ids));
  if (round === 1 && snap.room.pack_id) await db.query("update public.custom_packs set play_count = play_count + 1 where id = $1", [snap.room.pack_id]);
  for (const p of snap.players) {
    const hand = snap.deck.dealHand(used).map((c) => c.id);
    hand.forEach((id) => used.add(id));
    await db.query("update public.room_players set hand_ids = $2::jsonb, ready_for = null where id = $1", [p.id, JSON.stringify(hand)]);
  }
  await db.query(
    `update public.rooms set status = $2, black_card_id = coalesce(black_card_id, $3), round_deadline_at = now() + make_interval(secs => $4),
       vote_deadline_at = null, bot_at = null, lock_until = null, lock_token = null, press_attempts = 0, updated_at = now() where code = $1`,
    [snap.room.code, `r${round}_draw`, round === 1 ? snap.deck.drawBlack().id : null, SLAM_SECONDS + DRAW_SECONDS],
  );
}

/** Close the draw step. Anyone who never locked in plays their first card with no bubble, so the game never stalls. */
async function closeDraw(db: Db, snap: Snapshot, round: 1 | 2): Promise<void> {
  const done = new Set(roundSubs(snap, round).map((x) => x.player_id));
  for (const p of humans(snap)) {
    if (done.has(p.id)) continue;
    await db.query(
      "insert into public.room_submissions (room_code, round, player_id, white_card_id, auto) values ($1, $2, $3, $4, true) on conflict do nothing",
      [snap.room.code, round, p.id, p.hand_ids[0] ?? null],
    );
  }
  await db.query("update public.rooms set status = $2, lock_until = null, lock_token = null, press_attempts = 0, updated_at = now() where code = $1", [snap.room.code, `r${round}_render`]);
}

/** Party Mode: count the friends' votes and lock the canon. Ties go to the Critic's score, then the earlier LOCK IN. */
async function closeVote(db: Db, snap: Snapshot, round: 1 | 2): Promise<void> {
  const tally = new Map<string, number>();
  for (const v of snap.votes) if (v.round === round) tally.set(v.submission_id, (tally.get(v.submission_id) ?? 0) + 1);
  const panels = panelsOf(snap, round);
  const ranked = [...panels].sort(
    (a, b) => (tally.get(b.id) ?? 0) - (tally.get(a.id) ?? 0) || (b.critic_score ?? 0) - (a.critic_score ?? 0) || a.submitted_at.getTime() - b.submitted_at.getTime(),
  );
  const winner = ranked[0];
  const mult = round === 2 ? 1.5 : 1;
  for (const s of panels) {
    const votes = tally.get(s.id) ?? 0;
    const win = s.id === winner?.id;
    await db.query("update public.room_submissions set votes = $2, is_winner = $3 where id = $1", [s.id, votes, win]);
    await db.query("update public.room_players set score = score + $2 where id = $1", [s.player_id, Math.round((votes * 100 + (win ? 50 : 0)) * mult)]);
  }
  if (winner) await recordCards([], [winner.white_card_id], db);
  await revealRound(db, snap.room, round, winner ?? null);
}

/** Lock the round's canon panel and open the reveal (its own clock moves the show on if nobody taps NEXT). */
export async function revealRound(db: Db, room: RoomRow, round: 1 | 2, winner: SubRow | null, roast?: string): Promise<void> {
  const reveal = REVEAL_SECONDS[room.mode];
  if (round === 1) {
    await db.query(
      `update public.rooms set status = 'r1_reveal', r1_winner_submission_id = $2, r1_next_prompt = $3, r1_roast = coalesce($4, r1_roast),
         vote_deadline_at = now() + make_interval(secs => $5), lock_until = null, lock_token = null, updated_at = now() where code = $1`,
      [room.code, winner?.id ?? null, winner?.next_prompt ?? NEXT_FALLBACK, roast ?? null, reveal],
    );
  } else {
    await db.query(
      `update public.rooms set status = 'r2_reveal', r2_winner_submission_id = $2, r2_roast = coalesce($3, r2_roast),
         vote_deadline_at = now() + make_interval(secs => $4), lock_until = null, lock_token = null, updated_at = now() where code = $1`,
      [room.code, winner?.id ?? null, roast ?? null, reveal],
    );
  }
}

/** Leave the reveal: a 4-panel room (or an older room's Round 2) hands over to the comic press; an older room's Round 1 opens Round 2. */
async function closeReveal(db: Db, snap: Snapshot, round: 1 | 2): Promise<void> {
  if (round === 1 && snap.room.format !== "strip4") return startRound(db, snap, 2);
  await db.query("update public.rooms set status = 'publishing', lock_until = null, lock_token = null, press_attempts = 0, updated_at = now() where code = $1", [snap.room.code]);
}

/** Which time- or count-based step is due now, if any. */
function dueStep(s: Snapshot): (() => (db: Db, snap: Snapshot) => Promise<void>) | null {
  const { room } = s;
  const round = roundOf(room.status);
  const stage = stageOf(room.status);
  if (room.status === "lobby") {
    if (room.quick && room.mode === "1v1" && past(room.bot_at) && s.players.length === 1) {
      return () => async (db, snap) => {
        const bot = await addBotTo(db, snap);
        await startRound(db, { ...snap, players: [...snap.players, bot] }, 1);
      };
    }
    return null;
  }
  if (!round) return null;
  if (stage === "draw") {
    const done = new Set(roundSubs(s, round).map((x) => x.player_id));
    if (humans(s).every((p) => done.has(p.id)) || past(room.round_deadline_at, GRACE_SECONDS)) return () => (db, snap) => closeDraw(db, snap, round);
  }
  if (stage === "vote") {
    const voted = new Set(s.votes.filter((v) => v.round === round).map((v) => v.voter_player_id));
    if (past(room.vote_deadline_at) || voters(s, round).every((p) => voted.has(p.id))) return () => (db, snap) => closeVote(db, snap, round);
  }
  if (stage === "reveal") {
    const allReady = room.mode === "1v1" && humans(s).every((p) => p.ready_for === room.status);
    if (past(room.vote_deadline_at) || allReady) return () => (db, snap) => closeReveal(db, snap, round);
  }
  return null;
}

/** Apply any step that is due (re-checked under the room lock) and return the fresh snapshot. */
export async function tick(code: string): Promise<Snapshot | null> {
  const snap = await loadRoom(code);
  if (!snap || !dueStep(snap)) return snap;
  await tx(async (db) => {
    const locked = await loadRoom(code, db, true);
    const step = locked && dueStep(locked);
    if (step) await step()(db, locked);
  });
  return loadRoom(code);
}

// --- player and host actions --------------------------------------------------------------------------------

export interface SubmitInput {
  round: 1 | 2;
  whiteCardId: string | null;
  bubble: string;
  sketchKey: string | null;
}

/** One action, applied under the room lock after checking the caller's token. */
export async function act(code: string, token: string | null, action: { type: "start" | "add_bot" | "ready" | "next" } | { type: "vote"; submissionId: string } | ({ type: "submit" } & SubmitInput)): Promise<void> {
  await tx(async (db) => {
    const snap = await loadRoom(code, db, true);
    if (!snap) throw new RoomError("No room with that code.", 404);
    const { room } = snap;
    const { player, isHost } = whoIs(snap, token);
    if (!player && !isHost) throw new RoomError("You are not in this room.", 401);
    const round = roundOf(room.status);
    const stage = stageOf(room.status);

    switch (action.type) {
      case "start": {
        if (!isHost || room.mode !== "party" || room.status !== "lobby") throw new RoomError("Only the host can start the party, from the lobby.", 403);
        if (snap.players.length < 2 || !humans(snap).length) throw new RoomError("You need at least 2 players, and at least one of them human.", 409);
        return startRound(db, snap, 1);
      }
      case "add_bot": {
        if (!isHost || room.status !== "lobby") throw new RoomError("Only the host can add an AI bot, from the lobby.", 403);
        if (snap.players.length >= MAX_PLAYERS[room.mode]) throw new RoomError("The room is full.", 409);
        const bot = await addBotTo(db, snap);
        if (room.mode === "1v1") await startRound(db, { ...snap, players: [...snap.players, bot] }, 1);
        return;
      }
      case "submit": {
        if (!player || player.is_bot) throw new RoomError("Only players can lock in a panel.", 403);
        if (stage !== "draw" || round !== action.round) throw new RoomError("This round is not taking panels any more.", 409);
        if (past(room.round_deadline_at, GRACE_SECONDS)) throw new RoomError("Time ran out for this round.", 409);
        if (action.whiteCardId && !player.hand_ids.includes(action.whiteCardId)) throw new RoomError("That card is not in your hand.", 400);
        const { rowCount } = await db.query(
          "insert into public.room_submissions (room_code, round, player_id, white_card_id, bubble, sketch_url) values ($1, $2, $3, $4, $5, $6) on conflict do nothing",
          [code, round, player.id, action.whiteCardId, action.bubble, action.sketchKey],
        );
        if (!rowCount) throw new RoomError("You already locked in this round.", 409);
        const fresh = (await loadRoom(code, db))!;
        const step = dueStep(fresh);
        if (step) await step()(db, fresh);
        return;
      }
      case "vote": {
        if (room.mode !== "party" || stage !== "vote" || !round) throw new RoomError("Voting is closed.", 409);
        if (!player || player.is_bot) throw new RoomError("Only players can vote.", 403);
        const target = panelsOf(snap, round).find((x) => x.id === action.submissionId);
        if (!target) throw new RoomError("That panel is not in this vote.", 400);
        if (past(room.vote_deadline_at)) throw new RoomError("Voting is closed.", 409);
        if (target.player_id === player.id) throw new RoomError("No voting for your own panel.", 403);
        await db.query(
          `insert into public.room_votes (room_code, round, voter_player_id, submission_id) values ($1, $2, $3, $4)
           on conflict (room_code, round, voter_player_id) do update set submission_id = excluded.submission_id, created_at = now()`,
          [code, round, player.id, target.id],
        );
        const fresh = (await loadRoom(code, db))!;
        const step = dueStep(fresh);
        if (step) await step()(db, fresh);
        return;
      }
      case "ready": {
        if (!player || stage !== "reveal") return;
        await db.query("update public.room_players set ready_for = $2 where id = $1", [player.id, room.status]);
        const fresh = (await loadRoom(code, db))!;
        const step = dueStep(fresh);
        if (step) await step()(db, fresh);
        return;
      }
      case "next": {
        if (!isHost || stage !== "reveal" || !round) throw new RoomError("Only the host can move the show along.", 403);
        return closeReveal(db, snap, round);
      }
    }
  });
}

// --- leases for the paid steps ------------------------------------------------------------------------------

/**
 * Take the render or publish lease for a room in `statuses`: a fresh lock_token that every write of the paid work
 * must still hold. Null when another request holds the lease or the room moved on. After PRESS_ATTEMPTS leases the
 * room stops retrying (and spending) and ends without a comic. Pass `db` to take it inside the caller's transaction.
 */
export async function takeLease(code: string, statuses: RoomStatus[], db: Db | null = null): Promise<(RoomRow & { lock_token: string }) | null> {
  const [room] = await rows<RoomRow & { lock_token: string }>(
    db,
    `update public.rooms set lock_until = now() + make_interval(secs => $3), lock_token = gen_random_uuid(), press_attempts = press_attempts + 1, updated_at = now()
     where code = $1 and status = any($2::text[]) and (lock_until is null or lock_until < now()) and press_attempts < $4 returning *`,
    [code, statuses, LEASE_SECONDS, PRESS_ATTEMPTS],
  );
  if (room) return room;
  const [gaveUp] = await rows<{ code: string }>(
    db,
    `update public.rooms set status = 'done', lock_until = null, lock_token = null, updated_at = now()
     where code = $1 and status = any($2::text[]) and (lock_until is null or lock_until < now()) and press_attempts >= $3 returning code`,
    [code, statuses, PRESS_ATTEMPTS],
  );
  if (gaveUp) console.error(`[room] ${code} gave up after ${PRESS_ATTEMPTS} attempts at ${statuses.join("/")}`);
  return null;
}

/** Hand the lease back early, only if this request still holds it. */
export const releaseLease = (code: string, token: string) => sql("update public.rooms set lock_until = null, lock_token = null where code = $1 and lock_token = $2", [code, token]);

/** Whether `token` still holds the room's lease (checked before saving paid work). */
export async function holdsLease(code: string, token: string, db: Db | null = null): Promise<boolean> {
  return (await rows<{ ok: boolean }>(db, "select true as ok from public.rooms where code = $1 and lock_token = $2", [code, token])).length > 0;
}

export async function touch(playerId: string): Promise<void> {
  await sql("update public.room_players set last_seen_at = now() where id = $1 and last_seen_at < now() - interval '5 seconds'", [playerId]).catch(() => {});
}

// --- what each screen sees ----------------------------------------------------------------------------------

export const cardText = (snap: Snapshot, id: string | null) => (id ? (snap.deck.findWhite(id)?.text ?? null) : null);

/** The card a round's panels fill: Round 1's Black Card or Round 2's narrator continuation. */
export function roundCard(snap: Snapshot, round: 1 | 2): string {
  return round === 1 ? (snap.deck.findBlack(snap.room.black_card_id ?? "")?.text ?? "") : (snap.room.r1_next_prompt ?? NEXT_FALLBACK);
}

/** A fixed shuffle per room, so lettered panels never line up with join order. */
const shuffleKey = (room: RoomRow, s: SubRow) => createHash("sha256").update(`${room.match_id}:${s.id}`).digest("hex");

/** Panel fill as words: the White Card, a bot's freestyle idea, or null for the player's own drawing. */
export const fillOf = (snap: Snapshot, s: SubRow) => cardText(snap, s.white_card_id) ?? s.freestyle_idea ?? null;

function panelView(snap: Snapshot, s: SubRow, letter: string, me: PlayerRow | null, revealed: boolean): RoomPanelView {
  const p = snap.players.find((x) => x.id === s.player_id);
  const base: RoomPanelView = {
    id: s.id,
    letter,
    imageUrl: s.panel_url ?? "",
    narrator: s.narrator ?? narratorFallback(roundCard(snap, s.round), fillOf(snap, s)),
    bubble: s.bubble,
    whiteCard: fillOf(snap, s),
    mine: Boolean(me && s.player_id === me.id),
    ...(s.strip_meta?.script ? { format: "strip4" as const, script: s.strip_meta.script, thumbUrl: s.strip_meta.thumbUrl ?? s.panel_url ?? "" } : {}),
  };
  if (!revealed) return base;
  return {
    ...base,
    playerId: s.player_id,
    name: p?.display_name ?? "?",
    color: p?.color ?? COLORS[0],
    isBot: p?.is_bot ?? false,
    votes: s.votes,
    scores: s.critic_breakdown ?? undefined,
    isWinner: s.is_winner,
    crowdLine: s.crowd_line ?? undefined,
  };
}

function lettered(snap: Snapshot, round: 1 | 2, me: PlayerRow | null, revealed: boolean): RoomPanelView[] {
  return panelsOf(snap, round)
    .sort((a, b) => shuffleKey(snap.room, a).localeCompare(shuffleKey(snap.room, b)))
    .map((s, i) => panelView(snap, s, String.fromCharCode(65 + i), me, revealed));
}

export function buildView(snap: Snapshot, who: { player: PlayerRow | null; isHost: boolean }): RoomView {
  const { room } = snap;
  const me = who.player;
  const round = roundOf(room.status);
  const stage = stageOf(room.status);
  const black = room.black_card_id ? snap.deck.findBlack(room.black_card_id) : undefined;
  const now = Date.now();
  const roundOver = (r: 1 | 2) => (r === 1 ? round === 2 || (round === 1 && stage === "reveal") : stage === "reveal" || stage === "publishing" || stage === "done");
  const strip4 = room.format === "strip4";
  const history = ([1, 2] as const)
    .filter((r) => roundOver(r) && !(r === round && stage === "reveal") && !(strip4 && r === 2))
    .map((r) => ({ round: r, card: roundCard(snap, r), roast: r === 1 ? room.r1_roast : room.r2_roast, panels: lettered(snap, r, me, true) }));
  const canonSub = round === 2 && room.r1_winner_submission_id ? snap.subs.find((x) => x.id === room.r1_winner_submission_id) : undefined;
  const voted = new Set(snap.votes.filter((v) => v.round === round).map((v) => v.voter_player_id));
  const locked = new Set(round ? roundSubs(snap, round).map((x) => x.player_id) : []);
  const drawStart = room.round_deadline_at ? room.round_deadline_at.getTime() - (SLAM_SECONDS + DRAW_SECONDS) * 1000 : 0;

  return {
    code: room.code,
    mode: room.mode,
    format: strip4 ? "strip4" : "strip2",
    status: room.status,
    round: strip4 && round ? 1 : round,
    serverNow: now,
    me: me ? { playerId: me.id, name: me.display_name, color: me.color } : null,
    isHost: who.isHost,
    quick: room.quick,
    players: snap.players.map((p, i) => ({
      id: p.id,
      name: p.display_name,
      color: p.color,
      isBot: p.is_bot,
      isHost: p.is_host,
      score: p.score,
      // Bots "lock in" on a staggered beat during the draw so the roster feels alive; their panels are made at render time.
      locked: locked.has(p.id) || (p.is_bot && stage === "draw" ? now > drawStart + (SLAM_SECONDS + 12 + i * 5) * 1000 : p.is_bot && stage !== "lobby"),
      voted: voted.has(p.id),
      ready: p.ready_for === room.status,
      online: p.is_bot || now - p.last_seen_at.getTime() < 12_000,
    })),
    blackCard: black ? { id: black.id, text: black.text } : null,
    twist: round === 2 && !strip4 ? (room.r1_next_prompt ?? NEXT_FALLBACK) : null,
    canon: canonSub ? panelView(snap, canonSub, "1", me, true) : null,
    handIds: me && stage === "draw" ? me.hand_ids : [],
    hand: me && stage === "draw" ? me.hand_ids.map((id) => snap.deck.findWhite(id)).filter((c) => c !== undefined) : [],
    styleId: cleanStyle(room.style_id),
    pack: snap.pack ? { slug: snap.pack.slug, title: snap.pack.title } : null,
    submitted: Boolean(me && locked.has(me.id)),
    roundDeadline: room.round_deadline_at?.getTime() ?? null,
    voteDeadline: room.vote_deadline_at?.getTime() ?? null,
    botAt: room.bot_at?.getTime() ?? null,
    rendering: Boolean(room.lock_until && room.lock_until.getTime() > now),
    panels: round && (stage === "vote" || stage === "reveal") ? lettered(snap, round, me, stage === "reveal") : [],
    myVote: (me && round && snap.votes.find((v) => v.round === round && v.voter_player_id === me.id)?.submission_id) || null,
    roast: round && stage === "reveal" ? (round === 1 ? room.r1_roast : room.r2_roast) : strip4 && (stage === "publishing" || stage === "done") ? room.r1_roast : null,
    history,
    comicId: room.comic_id,
  };
}

export { humans, panelsOf, roundSubs };
