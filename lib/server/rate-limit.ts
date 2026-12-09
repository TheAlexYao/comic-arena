import "server-only";
import { createHash } from "node:crypto";
import { hasDb, sql } from "@/lib/server/db";

// Per-IP hourly budgets for live AI calls and new rooms, so public judging traffic cannot run up the image or
// text bill. With the managed Postgres backend the counters live in public.rate_limits and are shared by every
// server instance; without it (a fresh local clone) or if the database is unreachable, each instance keeps its
// own counters in memory, which still stops a loop or a refresh-spammer.
const WINDOW_SEC = 60 * 60;

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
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

async function takeDb(key: string, limit: number): Promise<Budget> {
  // One atomic upsert per call: a fresh window starts at 1 hit, otherwise the counter goes up by one.
  const [row] = await sql<{ hits: number; retry: number }>(
    `insert into public.rate_limits as r (bucket_key, window_start, hits) values ($1, now(), 1)
     on conflict (bucket_key) do update set
       window_start = case when r.window_start <= now() - make_interval(secs => $2) then now() else r.window_start end,
       hits = case when r.window_start <= now() - make_interval(secs => $2) then 1 else r.hits + 1 end
     returning hits, greatest(1, ceil(extract(epoch from (r.window_start + make_interval(secs => $2) - now()))))::int as retry`,
    [key, WINDOW_SEC],
  );
  if (Math.random() < 0.01) void sql("delete from public.rate_limits where window_start < now() - interval '1 day'").catch(() => {});
  return row.hits > limit ? { ok: false, remaining: 0, retryAfterSec: row.retry } : { ok: true, remaining: limit - row.hits, retryAfterSec: 0 };
}

function limiter(name: string, limit: number) {
  // The stored key holds a hash of the IP, never the address itself.
  const keyOf = (ip: string) => `${name}:${createHash("sha256").update(ip).digest("hex").slice(0, 40)}`;
  return {
    async take(ip: string): Promise<Budget> {
      const key = keyOf(ip);
      if (hasDb()) {
        try {
          return await takeDb(key, limit);
        } catch (e) {
          console.warn(`[rate-limit] database unavailable, using memory: ${(e as Error).message}`);
        }
      }
      return takeMemory(key, limit);
    },
    /** Give a call back when it failed on our side, so a server error does not cost the player. */
    async refund(ip: string): Promise<void> {
      const key = keyOf(ip);
      memory.get(key)?.pop();
      if (hasDb()) await sql("update public.rate_limits set hits = greatest(hits - 1, 0) where bucket_key = $1", [key]).catch(() => {});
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

export const takeRound = rounds.take;
export const refundRound = rounds.refund;
export const takeIdea = ideas.take;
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

/** The standard 429 answer. */
export const tooMany = (b: Budget, message: string) => Response.json({ error: message }, { status: 429, headers: { "retry-after": String(b.retryAfterSec) } });
