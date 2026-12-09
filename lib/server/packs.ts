import "server-only";
import { randomInt } from "node:crypto";
import { deckFor, type BlackCard, type Deck, type WhiteCard } from "@/lib/deck";
import { PACK_SLUG, type Pack, type PackSort, type PackSummary } from "@/lib/packs";
import { hasDb, sql, type Db } from "@/lib/server/db";

// Custom Deck Forge packs in public.custom_packs. A pack's cards never change after it is forged, so decks built
// from it are cached per server instance; play counts and upvotes are always read fresh.

interface PackRow {
  id: string;
  slug: string;
  title: string;
  theme: string;
  creator_name: string;
  black_cards: BlackCard[];
  white_cards: WhiteCard[];
  play_count: number;
  upvotes: number;
  is_featured: boolean;
  created_at: Date;
}

const toPack = (r: PackRow): Pack => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  theme: r.theme,
  creatorName: r.creator_name,
  blackCards: r.black_cards,
  whiteCards: r.white_cards,
  playCount: r.play_count,
  upvotes: r.upvotes,
  isFeatured: r.is_featured,
  createdAt: r.created_at.toISOString(),
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const cards = new Map<string, Pack>(); // by id and by slug; cards only, counts may be stale

function remember(p: Pack): Pack {
  if (cards.size > 500) cards.clear();
  cards.set(p.id, p);
  cards.set(p.slug, p);
  return p;
}

/** One pack with fresh counts, by slug. Null for an unknown or malformed slug, or without a backend. */
export async function getPack(slug: string): Promise<Pack | null> {
  if (!PACK_SLUG.test(slug) || !hasDb()) return null;
  const [row] = await sql<PackRow>("select * from public.custom_packs where slug = $1", [slug]);
  return row ? remember(toPack(row)) : null;
}

/** A pack's cards for dealing, by slug or id, cached. */
export async function packCards(key: string, db: Db | null = null): Promise<Pack | null> {
  const hit = cards.get(key);
  if (hit) return hit;
  const byId = UUID.test(key);
  if (!byId && !PACK_SLUG.test(key)) return null;
  if (!db && !hasDb()) return null;
  const q = `select * from public.custom_packs where ${byId ? "id = $1::uuid" : "slug = $1"}`;
  const [row] = db ? ((await db.query<PackRow>(q, [key])).rows) : await sql<PackRow>(q, [key]);
  return row ? remember(toPack(row)) : null;
}

/** The deck a match plays: the pack layered over the core deck, or the core deck when there is no pack. */
export const deckOf = (pack: Pack | null): Deck => deckFor(pack);

export async function listPacks(sort: PackSort, limit = 48): Promise<PackSummary[]> {
  if (!hasDb()) return [];
  const order =
    sort === "new" ? "created_at desc" : sort === "popular" ? "upvotes desc, play_count desc, created_at desc" : "is_featured desc, upvotes desc, play_count desc, created_at desc";
  const rows = await sql<PackRow>(`select * from public.custom_packs order by ${order} limit $1`, [limit]);
  return rows.map((r) => {
    const { blackCards, whiteCards, ...rest } = remember(toPack(r));
    void whiteCards;
    return { ...rest, sample: blackCards[0]?.text ?? "" };
  });
}

const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "") || "pack";

const tag = () => Array.from({ length: 5 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[randomInt(32)]).join("");

/** Save a forged pack under a fresh shareable slug. */
export async function createPack(input: { title: string; theme: string; creatorName: string; blackCards: BlackCard[]; whiteCards: WhiteCard[] }): Promise<Pack> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = `${slugify(input.title)}-${tag()}`;
    const [row] = await sql<PackRow>(
      `insert into public.custom_packs (slug, title, theme, creator_name, black_cards, white_cards) values ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
       on conflict (slug) do nothing returning *`,
      [slug, input.title, input.theme, input.creatorName, JSON.stringify(input.blackCards), JSON.stringify(input.whiteCards)],
    );
    if (row) return remember(toPack(row));
  }
  throw new Error("could not find a free pack slug");
}

/**
 * One upvote per voter per pack, in one statement: the vote row and the counter move together, and a repeat vote
 * (the primary key already holds it) changes nothing. Null for an unknown pack.
 */
export async function upvotePack(slug: string, voterHash: string): Promise<{ upvotes: number; counted: boolean } | null> {
  const [counted] = await sql<{ upvotes: number }>(
    `with ins as (
       insert into public.pack_upvotes (pack_id, voter_hash) select id, $2 from public.custom_packs where slug = $1
       on conflict do nothing returning pack_id
     )
     update public.custom_packs p set upvotes = p.upvotes + 1 from ins where p.id = ins.pack_id returning p.upvotes`,
    [slug, voterHash],
  );
  if (counted) return { upvotes: counted.upvotes, counted: true };
  const [row] = await sql<{ upvotes: number }>("select upvotes from public.custom_packs where slug = $1", [slug]);
  return row ? { upvotes: row.upvotes, counted: false } : null;
}

/** Whether this voter already upvoted the pack (to show the button as pressed). */
export async function hasUpvoted(packId: string, voterHash: string): Promise<boolean> {
  if (!hasDb()) return false;
  return (await sql("select 1 from public.pack_upvotes where pack_id = $1 and voter_hash = $2", [packId, voterHash])).length > 0;
}

/** Count one match toward a pack's play count, once: `eventKey` in public.stat_events makes a repeat a no-op. */
export async function countPlayOnce(packId: string, eventKey: string, db: Db | null = null): Promise<void> {
  const q = `with ev as (insert into public.stat_events (event_key) values ($2) on conflict do nothing returning 1)
             update public.custom_packs set play_count = play_count + 1 where id = $1 and exists (select 1 from ev)`;
  try {
    if (db) await db.query(q, [packId, eventKey]);
    else if (hasDb()) await sql(q, [packId, eventKey]);
  } catch (e) {
    if (db) throw e;
    console.warn("[packs] could not count a play:", (e as Error).message);
  }
}
