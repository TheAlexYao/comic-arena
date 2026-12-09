import "server-only";
import { createHash } from "node:crypto";
import { hasDb, sql, type Db } from "@/lib/server/db";

// Per-IP hourly budgets for live AI calls and new rooms, so public judging traffic cannot run up the image or
// text bill. With the managed Postgres backend the counters live in public.rate_limits and are shared by every
// server instance; without it (a fresh local clone) or if the database is unreachable, each instance keeps its
// own counters in memory, which still stops a loop or a refresh-spammer.
const WINDOW_SEC = 60 * 60;

// Amplify Gen 3 puts three platform proxies after the client in X-Forwarded-For, so the client's own address is
// the fourth entry from the end; anything before it was sent by the client and is never trusted. Locally (no proxy
// chain) the first entry is used. AMPLIFY_TRUSTED_PROXY_HOPS overrides the hop count.
const PROXY_HOPS = Number.isInteger(Number(process.env.AMPLIFY_TRUSTED_PROXY_HOPS)) && process.env.AMPLIFY_TRUSTED_PROXY_HOPS ? Number(process.env.AMPLIFY_TRUSTED_PROXY_HOPS) : 3;
let loggedChain = false;

export function clientIp(req: Request): string {
  const chain = (req.headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!loggedChain && chain.length) {
    loggedChain = true;
    console.info(`[rate-limit] x-forwarded-for carries ${chain.length} entries; trusting ${PROXY_HOPS} proxy hops`); // a count, never an address
  }
  const ip = chain.length > PROXY_HOPS ? chain[chain.length - 1 - PROXY_HOPS] : chain[0];
  return (ip || req.headers.get("x-real-ip") || "local").trim();
}

export interface Budget {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
}

const memory = new Map<string, number[]>();

function takeMemory(key: string, limit: number): Budget {
  const now = Date.now();
  const recent = (memory.get(key) ?? []).filter((t) => now - t < WINDOW_SEC * 1000);
  if (recent.length >= limit) {
    memory.set(key, recent);
    return { ok: false, remaining: 0, retryAfterSec: Math.ceil((recent[0] + WINDOW_SEC * 1000 - now) / 1000) };
  }
  recent.push(now);
  memory.set(key, recent);
  if (memory.size > 5000) for (const [k, v] of memory) if (!v.some((t) => now - t < WINDOW_SEC * 1000)) memory.delete(k);
  return { ok: true, remaining: limit - recent.length, retryAfterSec: 0 };
}

async function takeDb(key: string, limit: number, windowSec = WINDOW_SEC): Promise<Budget> {
  // One atomic upsert per call: a fresh window starts at 1 hit, otherwise the counter goes up by one.
  const [row] = await sql<{ hits: number; retry: number }>(
    `insert into public.rate_limits as r (bucket_key, window_start, hits) values ($1, now(), 1)
     on conflict (bucket_key) do update set
       window_start = case when r.window_start <= now() - make_interval(secs => $2) then now() else r.window_start end,
       hits = case when r.window_start <= now() - make_interval(secs => $2) then 1 else r.hits + 1 end
     returning hits, greatest(1, ceil(extract(epoch from (r.window_start + make_interval(secs => $2) - now()))))::int as retry`,
    [key, windowSec],
  );
  // Sweep expired windows; durable ballots (packballot:) live on until their own long window ends.
  if (Math.random() < 0.01) void sql("delete from public.rate_limits where window_start < now() - interval '1 day' and bucket_key not like 'packballot:%'").catch(() => {});
  return row.hits > limit ? { ok: false, remaining: 0, retryAfterSec: row.retry } : { ok: true, remaining: limit - row.hits, retryAfterSec: 0 };
}

function limiter(name: string, limit: number, windowSec = WINDOW_SEC) {
  // The stored key holds a hash of the IP, never the address itself.
  const keyOf = (ip: string) => `${name}:${createHash("sha256").update(ip).digest("hex").slice(0, 40)}`;
  return {
    async take(ip: string): Promise<Budget> {
      const key = keyOf(ip);
      if (hasDb()) {
        try {
          return await takeDb(key, limit, windowSec);
        } catch (e) {
          console.warn(`[rate-limit] database unavailable, using memory: ${(e as Error).message}`);
        }
      }
      return takeMemory(key, limit);
    },
    /** Give a call back when it failed on our side, so a server error does not cost the player. Never throws. */
    async refund(ip: string): Promise<void> {
      const key = keyOf(ip);
      memory.get(key)?.pop();
      if (!hasDb()) return;
      try {
        await sql("update public.rate_limits set hits = greatest(hits - 1, 0) where bucket_key = $1", [key]);
      } catch (e) {
        console.warn(`[rate-limit] refund for ${name} failed: ${(e as Error).message}`);
      }
    },
  };
}

const rounds = limiter("round", Number(process.env.RATE_LIMIT_ROUNDS_PER_HOUR) || 12);
const ideas = limiter("idea", Number(process.env.RATE_LIMIT_IDEAS_PER_HOUR) || 30);
const rooms = limiter("room", Number(process.env.RATE_LIMIT_ROOMS_PER_HOUR) || 8);
const joins = limiter("join", Number(process.env.RATE_LIMIT_JOINS_PER_HOUR) || 40);
const forges = limiter("forge", Number(process.env.RATE_LIMIT_FORGES_PER_HOUR) || 6);
const upvotes = limiter("upvote", Number(process.env.RATE_LIMIT_UPVOTES_PER_HOUR) || 40);
const arenaVotes = limiter("arenavote", Number(process.env.RATE_LIMIT_ARENA_VOTES_PER_HOUR) || 120);
// Ballot caps: how many identities from one IP may count on one ballot (one Arena round, or one pack). One per IP
// would lock out everyone sharing a venue's Wi-Fi; a small cap still stops one script minting identities.
const BALLOT_CAP = Number(process.env.BALLOT_CAP_PER_IP) || 8;
const ballots = limiter("ballot", BALLOT_CAP);
// Pack upvotes are permanent, so their per-network cap is too (a ten-year window, kept out of the hourly sweep).
const packBallots = limiter("packballot", BALLOT_CAP, 10 * 365 * 24 * 60 * 60);

export const takeRound = rounds.take;
export const refundRound = rounds.refund;
export const takeIdea = ideas.take;
export const refundIdea = ideas.refund;
export const takeRoom = rooms.take;
export const refundRoom = rooms.refund;
export const takeJoin = joins.take;
export const takeForge = forges.take;
export const refundForge = forges.refund;
export const takeUpvote = upvotes.take;
export const takeArenaVote = arenaVotes.take;
/** One counted identity on `ballot` (for example "arena:<match>:1" or "pack:<slug>") from this IP; refund on a no-op. */
export const takeBallot = (ip: string, ballot: string) => ballots.take(`${ip}|${ballot}`);
export const refundBallot = (ip: string, ballot: string) => ballots.refund(`${ip}|${ballot}`);
export const takePackBallot = (ip: string, slug: string) => packBallots.take(`${ip}|${slug}`);
export const refundPackBallot = (ip: string, slug: string) => packBallots.refund(`${ip}|${slug}`);

// --- global daily spend caps ---------------------------------------------------------------------------------
// One counter per UTC day for the whole site, on top of the per-IP hourly budgets above, so the worst-case AI bill
// for a day has a hard ceiling no matter how many visitors arrive. The counters reuse public.rate_limits with keys
// like global:matches:2026-12-09 (a new key each UTC day, so no reset logic; the hourly sweep clears old days).
// A take is one conditional upsert: the counter only goes up while it is under the cap, so concurrent requests can
// never push it past the cap, and a request that finds the cap spent changes nothing.

/** The friendly answer when today's comic press budget is spent. */
export const DAILY_CAP_MESSAGE = "The comic press hit today's daily limit. Browse the Gallery or come back tomorrow!";
/** The answer when the shared budget cannot be checked (Postgres is unreachable): no paid AI call is made. */
export const PRESS_BUSY_MESSAGE = "The comic press is busy right now. Try again in a moment.";
const BUSY_RETRY_SEC = 15;

const capOf = (env: string | undefined, fallback: number) => {
  const n = Math.floor(Number(env));
  return Number.isFinite(n) && n >= 1 ? n : fallback;
};
const DAILY_CAPS = {
  matches: capOf(process.env.DAILY_MATCH_CAP, 80),
  forge: capOf(process.env.DAILY_FORGE_CAP, 50),
  ideas: capOf(process.env.DAILY_IDEA_CAP, 400),
} as const;
type DailyBucket = keyof typeof DAILY_CAPS;

const dayKey = (bucket: DailyBucket) => `global:${bucket}:${new Date().toISOString().slice(0, 10)}`;
const secondsToUtcMidnight = () => {
  const now = new Date();
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
};
const dailyMemory = new Map<string, number>();

/**
 * One daily take. `key` is the exact UTC-day bucket that was charged, so a refund always gives back to that day even
 * if it runs after UTC midnight. `unavailable` means Postgres could not be reached: nothing was charged and the
 * caller must not make the paid call (answer 503), because falling back to per-instance memory would reopen the
 * whole day's budget on every server instance.
 */
export interface DailyBudget extends Budget {
  key: string;
  unavailable: boolean;
}

const DAILY_TAKE_SQL = `insert into public.rate_limits as r (bucket_key, window_start, hits) values ($1, now(), 1)
  on conflict (bucket_key) do update set hits = r.hits + 1 where r.hits < $2
  returning hits`;

function dailyOutcome(bucket: DailyBucket, key: string, rows: { hits: number }[]): DailyBudget {
  const cap = DAILY_CAPS[bucket];
  if (!rows.length) {
    console.warn(`[daily-cap] ${key} spent (cap ${cap})`);
    return { ok: false, remaining: 0, retryAfterSec: secondsToUtcMidnight(), key, unavailable: false };
  }
  return { ok: true, remaining: cap - rows[0].hits, retryAfterSec: 0, key, unavailable: false };
}

async function takeDaily(bucket: DailyBucket): Promise<DailyBudget> {
  const key = dayKey(bucket);
  const cap = DAILY_CAPS[bucket];
  if (hasDb()) {
    try {
      return dailyOutcome(bucket, key, await sql<{ hits: number }>(DAILY_TAKE_SQL, [key, cap]));
    } catch (e) {
      console.warn(`[daily-cap] database unavailable, failing closed: ${(e as Error).message}`);
      return { ok: false, remaining: 0, retryAfterSec: BUSY_RETRY_SEC, key, unavailable: true };
    }
  }
  // No Postgres at all (a fresh local clone): one in-memory counter per instance is the only option.
  const used = dailyMemory.get(key) ?? 0;
  if (used >= cap) return { ok: false, remaining: 0, retryAfterSec: secondsToUtcMidnight(), key, unavailable: false };
  dailyMemory.set(key, used + 1);
  if (dailyMemory.size > 50) for (const k of dailyMemory.keys()) if (!k.endsWith(key.slice(-10))) dailyMemory.delete(k);
  return { ok: true, remaining: cap - used - 1, retryAfterSec: 0, key, unavailable: false };
}

/**
 * Give one take back to the exact day bucket it was charged to. Never throws: a refund that fails is logged and the
 * caller's own answer (the error or 429 it is about to send) goes out unchanged.
 */
export async function refundDaily(taken: Pick<DailyBudget, "key">): Promise<void> {
  try {
    if (hasDb()) {
      await sql("update public.rate_limits set hits = greatest(hits - 1, 0) where bucket_key = $1", [taken.key]);
      return;
    }
    const used = dailyMemory.get(taken.key);
    if (used) dailyMemory.set(taken.key, used - 1);
  } catch (e) {
    console.warn(`[daily-cap] refund of ${taken.key} failed: ${(e as Error).message}`);
  }
}

/**
 * Whether today's shared match budget still has room, without spending any of it. "unavailable" when Postgres
 * cannot be reached, so the caller fails closed instead of admitting paid work.
 */
export async function dailyMatchesLeft(): Promise<"open" | "spent" | "unavailable"> {
  const key = dayKey("matches");
  if (hasDb()) {
    try {
      const [row] = await sql<{ hits: number }>("select hits from public.rate_limits where bucket_key = $1", [key]);
      return (row?.hits ?? 0) < DAILY_CAPS.matches ? "open" : "spent";
    } catch (e) {
      console.warn(`[daily-cap] database unavailable for the match peek: ${(e as Error).message}`);
      return "unavailable";
    }
  }
  return (dailyMemory.get(key) ?? 0) < DAILY_CAPS.matches ? "open" : "spent";
}

/** One new Quick Play round or 1V1/Party render from today's shared budget (DAILY_MATCH_CAP). */
export const takeDailyMatch = () => takeDaily("matches");
/**
 * The same take, run on `db` inside the caller's transaction (the room render lease uses this, so the lease and the
 * charge commit or roll back together). Database errors are not caught here: they roll the transaction back.
 */
export async function takeDailyMatchIn(db: Db): Promise<DailyBudget> {
  const key = dayKey("matches");
  const { rows } = await db.query<{ hits: number }>(DAILY_TAKE_SQL, [key, DAILY_CAPS.matches]);
  return dailyOutcome("matches", key, rows);
}
/** One Custom Deck Forge run from today's budget (DAILY_FORGE_CAP). */
export const takeDailyForge = () => takeDaily("forge");
/** One IDEA bubble from today's budget (DAILY_IDEA_CAP). */
export const takeDailyIdea = () => takeDaily("ideas");

/** The answer for a daily take that failed: 503 when the budget could not be checked, otherwise the 429 cap message. */
export const dailyDenied = (b: DailyBudget, capMessage: string) =>
  b.unavailable ? Response.json({ error: PRESS_BUSY_MESSAGE }, { status: 503, headers: { "retry-after": String(b.retryAfterSec) } }) : tooMany(b, capMessage);

/** The standard 429 answer. */
export const tooMany = (b: Budget, message: string) => Response.json({ error: message }, { status: 429, headers: { "retry-after": String(b.retryAfterSec) } });
