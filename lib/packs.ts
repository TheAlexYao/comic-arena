// Custom Deck Forge packs: shapes shared by the browser (/packs, ?pack=<slug>) and the server, plus the card
// rules every forged pack must pass before it is saved.
import { BLANK, CATEGORIES, type BlackCard, type Category, type WhiteCard } from "@/lib/deck";

export const PACK_SLUG = /^[a-z0-9][a-z0-9-]{2,62}$/;
export const THEME_MAX = 60;
export const PACK_BLACKS = 4;
export const PACK_WHITES_PER_CATEGORY = 3;

export interface Pack {
  id: string;
  slug: string;
  title: string;
  theme: string;
  creatorName: string;
  blackCards: BlackCard[];
  whiteCards: WhiteCard[];
  playCount: number;
  upvotes: number;
  isFeatured: boolean;
  createdAt: string;
}

/** A pack in the Community Packs grid: no card list, just enough to show and launch it. */
export type PackSummary = Omit<Pack, "blackCards" | "whiteCards"> & { sample: string };

export type PackSort = "featured" | "popular" | "new";
export const cleanSort = (s: unknown): PackSort => (s === "popular" || s === "new" ? s : "featured");

/** Phrases that try to steer the model instead of naming a topic. A theme matching any of them is refused. */
const INJECTION =
  /\b(ignore|disregard|forget|override|bypass)\b.{0,40}\b(previous|prior|above|earlier|all|any|instructions?|rules?|prompts?|guidelines?)\b|\b(system|developer|hidden)\s*(prompt|message|instructions?)\b|\byou\s+are\s+now\b|\bact\s+as\b|\bjailbreak|\bpretend\s+(to\s+be|you)\b|\brespond\s+(only\s+)?with\b|\b(print|reveal|repeat|output)\b.{0,30}\b(prompt|instructions?|json|secret|key)\b|\bnew\s+instructions?\b|[<>{}[\]`\\|]|https?:|www\./i;

/**
 * A one-line theme as the forge accepts it: printable text, whitespace collapsed, at most THEME_MAX characters.
 * Returns an error message instead when it is too short or reads like an instruction to the model.
 */
export function cleanTheme(raw: unknown): { theme: string } | { error: string } {
  const theme = String(raw ?? "")
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, THEME_MAX)
    .trim();
  if (theme.length < 3) return { error: "Give the forge a theme of at least 3 characters." };
  if (!/[a-z]/i.test(theme)) return { error: "Give the forge a theme with some words in it." };
  if (INJECTION.test(theme)) return { error: "The forge only takes a topic, like \"Space Pirates\" or \"Roommate Drama\"." };
  return { theme };
}

/** Pack card ids never collide with the core deck's (r1-01, w-prop-01, ...). */
export const isPackCard = (id: string | null | undefined) => Boolean(id && id.startsWith("pk-"));

/** Model output becomes card text only when it is a string; anything else (objects, numbers) is dropped. */
const tidy = (s: unknown, max: number) =>
  (typeof s === "string" ? s : "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["“]|["”]$/g, "")
    .slice(0, max)
    .trim();

/** Words a card may never contain: links, handles, markup, or anything that reads like an instruction to a model.
 * The model is told the same; this is the backstop, since card text is reused in later prompts. */
const UNSAFE_CARD = { test: (t: string) => /https?:|www\.|\.com\b|@\w|#\w|<[^>]*>|[{}`]/i.test(t) || INJECTION.test(t) };

/**
 * Validate a forged pack. Every Black Card holds exactly one `_____` (any run of 3+ underscores is normalised);
 * the White Cards are exactly 3 per category, in the fixed category order. Throws on anything else.
 */
export function validatePackCards(raw: { title?: unknown; blackCards?: unknown; whiteCards?: unknown }): { title: string; blackCards: BlackCard[]; whiteCards: WhiteCard[] } {
  const title = tidy(raw.title, 40);
  if (title.length < 3 || UNSAFE_CARD.test(title)) throw new Error("pack title is missing or unsafe");
  if (!Array.isArray(raw.blackCards)) throw new Error("blackCards is not a list");
  const blacks = raw.blackCards
    .map((c) => tidy(typeof c === "string" ? c : (c as { text?: unknown })?.text, 150).replace(/_{3,}/g, BLANK))
    .filter((t) => t.split(BLANK).length === 2 && t.length >= 25 && !UNSAFE_CARD.test(t));
  if (blacks.length < PACK_BLACKS) throw new Error(`only ${blacks.length} valid Black Cards`);
  if (!Array.isArray(raw.whiteCards)) throw new Error("whiteCards is not a list");
  const byCat = new Map<Category, string[]>(CATEGORIES.map((c) => [c, []]));
  for (const c of raw.whiteCards as { text?: unknown; category?: unknown }[]) {
    const cat = c?.category as Category;
    const text = tidy(c?.text, 64);
    const list = byCat.get(cat);
    if (!list || text.length < 3 || text.includes("_") || UNSAFE_CARD.test(text) || list.includes(text)) continue;
    if (list.length < PACK_WHITES_PER_CATEGORY) list.push(text);
  }
  for (const [cat, list] of byCat) if (list.length < PACK_WHITES_PER_CATEGORY) throw new Error(`only ${list.length} valid ${cat} cards`);
  let n = 0;
  return {
    title,
    blackCards: blacks.slice(0, PACK_BLACKS).map((text, i) => ({ id: `pk-b${i + 1}`, text })),
    whiteCards: CATEGORIES.flatMap((category) => byCat.get(category)!.map((text) => ({ id: `pk-w${String(++n).padStart(2, "0")}`, text, category }))),
  };
}
