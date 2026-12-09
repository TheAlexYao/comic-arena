import { cleanTheme } from "@/lib/packs";
import { cleanName } from "@/lib/rooms";
import { forgePackCards } from "@/lib/server/comedy";
import { hasDb } from "@/lib/server/db";
import { createPack } from "@/lib/server/packs";
import { clientIp, dailyDenied, refundForge, takeDailyForge, takeForge, tooMany } from "@/lib/server/rate-limit";
import { keepalive } from "@/lib/server/room-api";

// The Custom Deck Forge: { theme, creatorName } -> a validated 16-card pack saved to public.custom_packs with a
// shareable slug. The theme is cleaned, length-capped and screened for instructions before any model sees it; the
// model's cards are validated one by one (lib/packs.ts) before anything is saved. 6 forges per hour per IP, and
// DAILY_FORGE_CAP forges per UTC day for the whole site.
export const maxDuration = 30;

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: "The forge needs the Amplify backend database." }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { theme?: unknown; creatorName?: unknown } | null;
  if (!body) return Response.json({ error: "Send JSON." }, { status: 400 });
  if (body.theme != null && typeof body.theme !== "string") return Response.json({ error: "The theme must be text." }, { status: 400 });
  const cleaned = cleanTheme(body.theme);
  if ("error" in cleaned) return Response.json({ error: cleaned.error }, { status: 400 });
  const creatorName = cleanName(body.creatorName) || "Anonymous";

  const ip = clientIp(req);
  const budget = await takeForge(ip);
  if (!budget.ok) return tooMany(budget, `The forge is cooling down. You can forge another pack in about ${Math.ceil(budget.retryAfterSec / 60)} min.`);
  // The site-wide daily budget, taken after validation; if it is spent (or Postgres is unreachable, which fails
  // closed with a 503), the player keeps their hourly forge.
  const daily = await takeDailyForge();
  if (!daily.ok) {
    await refundForge(ip); // never throws
    return dailyDenied(daily, "The comic forge hit today's daily limit. Play a pack from the shelf, or come back tomorrow!");
  }

  return keepalive(
    async () => {
      const t0 = Date.now();
      const out = await forgePackCards(cleaned.theme);
      // No refund once the models ran: a failed forge still spent its calls.
      if (!out) return { error: "The forge sputtered. Try a different theme, or hit FORGE again." };
      const pack = await createPack({ ...out.pack, theme: cleaned.theme, creatorName });
      console.info(`[forge] ${pack.slug} in ${Date.now() - t0}ms model=${out.model}`);
      return { slug: pack.slug, pack };
    },
    (e) => {
      console.error("[forge] failed:", (e as Error).message);
      return { error: "The forge sputtered. Hit FORGE again." };
    },
  );
}
