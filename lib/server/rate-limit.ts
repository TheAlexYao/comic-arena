import "server-only";

// A simple per-IP budget for live AI rounds, so public judging traffic cannot run up the image bill.
// In memory per server instance: good enough to stop a loop or a refresh-spammer, not a hard global quota.
const LIMIT = Number(process.env.RATE_LIMIT_ROUNDS_PER_HOUR) || 12;
const WINDOW_MS = 60 * 60 * 1000;
const hits = new Map<string, number[]>();

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] || req.headers.get("x-real-ip") || "local").trim();
}

export function takeRound(ip: string): { ok: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) {
    hits.set(ip, recent);
    return { ok: false, remaining: 0, retryAfterSec: Math.ceil((recent[0] + WINDOW_MS - now) / 1000) };
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return { ok: true, remaining: LIMIT - recent.length, retryAfterSec: 0 };
}

/** Give a round back when it failed on our side, so a server error does not cost the player. */
export function refundRound(ip: string): void {
  const list = hits.get(ip);
  if (list?.length) list.pop();
}
