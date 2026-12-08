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

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export function drawBlack(round: 1 | 2): BlackCard {
  return pick(round === 1 ? ROUND1 : ROUND2);
}

/** Deal 3 White Cards from 3 different categories, skipping any card id in `exclude`. */
export function dealHand(exclude: Iterable<string> = []): WhiteCard[] {
  const skip = new Set(exclude);
  const cats = [...CATEGORIES].sort(() => Math.random() - 0.5).slice(0, 3);
  return cats.map((cat) => {
    const pool = WHITES.filter((w) => w.category === cat && !skip.has(w.id));
    return pick(pool.length ? pool : WHITES.filter((w) => w.category === cat));
  });
}
