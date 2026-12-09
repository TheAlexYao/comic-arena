// The curated comedy deck: Round 1 Black Cards, Round 2 Twist Cards and four piles of White Wildcards.
// Shared by the browser (dealing hands) and the server (looking card text up by id, so clients cannot inject text).
import deckJson from "@/data/comedy-deck.json";

export type Category = "props" | "characters" | "corporate_mundane" | "escalations";

export interface BlackCard {
  id: string;
  text: string;
}

export interface WhiteCard {
  id: string;
  text: string;
  category: Category;
}

interface RawCard {
  id: string;
  text: string;
}

const raw = deckJson as unknown as {
  round1_prompts: RawCard[];
  round2_twists: RawCard[];
  white_cards: Record<Category, RawCard[]>;
};

export const CATEGORIES: Category[] = ["props", "characters", "corporate_mundane", "escalations"];

export const CATEGORY_STYLE: Record<Category, { label: string; color: string; icon: string }> = {
  props: { label: "PROPS", color: "#ffc62e", icon: "/assets/brand/icon-props.png" },
  characters: { label: "CHARACTERS", color: "#ff3d8b", icon: "/assets/brand/icon-characters.png" },
  corporate_mundane: { label: "CORPORATE", color: "#37d6f2", icon: "/assets/brand/icon-corporate.png" },
  escalations: { label: "ESCALATIONS", color: "#f6851b", icon: "/assets/brand/icon-escalations.png" },
};

export const ROUND1: BlackCard[] = raw.round1_prompts.map(({ id, text }) => ({ id, text }));
export const ROUND2: BlackCard[] = raw.round2_twists.map(({ id, text }) => ({ id, text }));
export const WHITES: WhiteCard[] = CATEGORIES.flatMap((category) =>
  raw.white_cards[category].map(({ id, text }) => ({ id, text, category })),
);

const byId = new Map<string, BlackCard | WhiteCard>(
  [...ROUND1, ...ROUND2, ...WHITES].map((c) => [c.id, c]),
);

export function findBlack(id: string, round: 1 | 2): BlackCard | undefined {
  return (round === 1 ? ROUND1 : ROUND2).find((c) => c.id === id);
}

export function findWhite(id: string): WhiteCard | undefined {
  const c = byId.get(id);
  return c && "category" in c ? c : undefined;
}

/** Every Black Card and Twist Card holds one blank that a White Card or the player's drawing fills. */
export const BLANK = "_____";

/** Split a card around its blank. A card with no blank (older stored comics) is all `before`. */
export function splitBlank(text: string): { before: string; after: string; hasBlank: boolean } {
  const i = text.indexOf(BLANK);
  if (i < 0) return { before: text, after: "", hasBlank: false };
  return { before: text.slice(0, i), after: text.slice(i + BLANK.length), hasBlank: true };
}

/**
 * Shape a White Card's text to sit inside a sentence: lowercase its first word mid-sentence
 * ("A leaf blower" -> "a leaf blower", but "HR" stays) and drop a trailing period the card already supplies.
 */
export function slotText(fill: string, before: string, after: string): string {
  let t = fill.trim();
  const midSentence = before.trim() !== "" && !/[.!?:]\s*$/.test(before);
  if (midSentence && /^[A-Z][a-z]|^A\s/.test(t)) t = t[0].toLowerCase() + t.slice(1);
  if (/^[.!?]/.test(after.trim()) || after.trim() === "") t = t.replace(/[.]+$/, "");
  return t;
}

/** The card as one sentence, with `fill` dropped into the blank. */
export function fillBlank(text: string, fill: string): string {
  const { before, after, hasBlank } = splitBlank(text);
  return hasBlank ? `${before}${slotText(fill, before, after)}${after}` : text;
}

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export function drawBlack(round: 1 | 2): BlackCard {
  return pick(round === 1 ? ROUND1 : ROUND2);
}

/** Deal 3 White Cards from 3 different categories, skipping any card id in `exclude`. */
export function dealHand(exclude: Iterable<string> = []): WhiteCard[] {
  return CORE_DECK.dealHand(exclude);
}

/** The cards one match plays with: a Custom Deck Forge pack layered over the core deck, or the core deck alone. */
export interface Deck {
  packSlug: string | null;
  findBlack(id: string): BlackCard | undefined; // Round 1 Black Cards only
  findWhite(id: string): WhiteCard | undefined;
  drawBlack(): BlackCard;
  dealHand(exclude?: Iterable<string>): WhiteCard[];
}

/**
 * A pack's Round 1 Black Cards replace the core ones; its White Cards are dealt first, and once a category runs
 * dry (Party Mode deals up to 36 cards) the hand fills from the core deck. Core cards stay valid in a pack match.
 */
export function deckFor(pack: { slug: string; blackCards: BlackCard[]; whiteCards: WhiteCard[] } | null): Deck {
  const blacks = pack?.blackCards.length ? pack.blackCards : ROUND1;
  const packWhites = pack?.whiteCards ?? [];
  const packById = new Map<string, BlackCard | WhiteCard>([...(pack?.blackCards ?? []), ...packWhites].map((c) => [c.id, c]));
  return {
    packSlug: pack?.slug ?? null,
    findBlack: (id) => blacks.find((c) => c.id === id),
    findWhite: (id) => {
      const c = packById.get(id);
      return c && "category" in c ? c : findWhite(id);
    },
    drawBlack: () => pick(blacks),
    dealHand: (exclude = []) => {
      const skip = new Set(exclude);
      const cats = [...CATEGORIES].sort(() => Math.random() - 0.5).slice(0, 3);
      return cats.map((cat) => {
        const fresh = (list: WhiteCard[]) => list.filter((w) => w.category === cat && !skip.has(w.id));
        const pool = fresh(packWhites);
        if (pool.length) return pick(pool);
        const core = fresh(WHITES);
        return pick(core.length ? core : WHITES.filter((w) => w.category === cat));
      });
    },
  };
}

export const CORE_DECK = deckFor(null);
