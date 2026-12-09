import "server-only";

// Simple per-IP budgets for live AI calls, so public judging traffic cannot run up the image or text bill.
// In memory per server instance: good enough to stop a loop or a refresh-spammer, not a hard global quota.
const WINDOW_MS = 60 * 60 * 1000;

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
}

function limiter(limit: number) {
  const hits = new Map<string, number[]>();
  return {
    take(ip: string): { ok: boolean; remaining: number; retryAfterSec: number } {
      const now = Date.now();
      const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
      if (recent.length >= limit) {
        hits.set(ip, recent);
        return { ok: false, remaining: 0, retryAfterSec: Math.ceil((recent[0] + WINDOW_MS - now) / 1000) };
      }
      recent.push(now);
      hits.set(ip, recent);
      if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
      return { ok: true, remaining: limit - recent.length, retryAfterSec: 0 };
    },
    /** Give a call back when it failed on our side, so a server error does not cost the player. */
    refund(ip: string): void {
      const list = hits.get(ip);
      if (list?.length) list.pop();
    },
  };
}

const rounds = limiter(Number(process.env.RATE_LIMIT_ROUNDS_PER_HOUR) || 12);
const ideas = limiter(Number(process.env.RATE_LIMIT_IDEAS_PER_HOUR) || 30);

export const takeRound = rounds.take;
export const refundRound = rounds.refund;
export const takeIdea = ideas.take;
