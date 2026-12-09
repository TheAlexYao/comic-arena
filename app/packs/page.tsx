import type { Metadata } from "next";
import PacksHome from "@/components/packs/PacksHome";
import type { PackSummary } from "@/lib/packs";
import { listPacks } from "@/lib/server/packs";

export const metadata: Metadata = {
  title: "Deck Forge · Comic Arena",
  description: "Type a one-line theme and forge a playable 16-card Comic Arena expansion pack in seconds, then play it in Quick Play, 1V1 or Party Mode.",
};

// Read fresh from Postgres on every visit, so a forged pack shows up at once.
export const dynamic = "force-dynamic";

export default async function PacksPage() {
  let packs: PackSummary[] = [];
  try {
    packs = await listPacks("featured");
  } catch (e) {
    console.warn("[packs] list failed:", (e as Error).message);
  }
  return <PacksHome initial={packs} />;
}
