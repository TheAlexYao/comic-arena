import "server-only";
import { BedrockRuntimeClient, ConverseCommand, type ContentBlock, type ImageFormat } from "@aws-sdk/client-bedrock-runtime";
import type { WhiteCard } from "@/lib/deck";
import type { Scores } from "@/lib/types";

// Amazon Bedrock plays the AI Rival and the Comic Critic. The Amplify `bedrock` integration pins the model
// and injects BEDROCK_MODEL_ID / BEDROCK_REGION; AI_MODEL_ID is a manual override for unpinned setups.
const MODEL = process.env.BEDROCK_MODEL_ID || process.env.AI_MODEL_ID || "us.amazon.nova-2-lite-v1:0";
let client: BedrockRuntimeClient | undefined;
const bedrock = () => (client ??= new BedrockRuntimeClient({ region: process.env.BEDROCK_REGION || process.env.AWS_REGION || "us-east-1" }));

async function ask(content: ContentBlock[], system: string, timeoutMs: number, maxTokens = 600): Promise<string> {
  const out = await bedrock().send(
    new ConverseCommand({
      modelId: MODEL,
      system: [{ text: system }],
      messages: [{ role: "user", content }],
      inferenceConfig: { maxTokens, temperature: 0.8 },
    }),
    { abortSignal: AbortSignal.timeout(timeoutMs) },
  );
  return (out.output?.message?.content ?? []).map((b) => b.text ?? "").join("").trim();
}

function parseJson<T>(text: string): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in model reply");
  return JSON.parse(text.slice(start, end + 1)) as T;
}

const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Keep the roast short enough to read aloud, ending on a full sentence. */
function trimRoast(s: unknown): string {
  const text = clip(s, 600);
  if (text.length <= 280) return text;
  const cut = text.slice(0, 280);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 80 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…";
}

export interface RivalMove {
  card: WhiteCard;
  bubble: string;
  gag: string;
}

/** The AI Rival picks its funniest White Card from its own hand and writes a deadpan line and a visual gag. */
export async function rivalMove(opts: { blackCard: string; twist: string | null; hand: WhiteCard[] }): Promise<RivalMove> {
  const { blackCard, twist, hand } = opts;
  const list = hand.map((c, i) => `${i}: ${c.text}`).join("\n");
  const scene = twist ? `Setup: ${blackCard}\nPlot twist for this panel: ${twist}` : `Prompt card: ${blackCard}`;
  try {
    const text = await ask(
      [{ text: `${scene}\n\nYour hand of wildcards:\n${list}\n\nReply with JSON only: {"card": <index 0-2>, "bubble": "<deadpan speech bubble, max 60 characters>", "gag": "<one-sentence visual gag for the comic panel, max 140 characters>"}` }],
      "You are AI RIVAL, a deadpan comedy-game opponent in a PG-13 comic battle. Pick the wildcard that makes the funniest, most incongruous collision with the prompt. Never use real people, real brands, slurs or anything NSFW. Reply with one JSON object and nothing else.",
      9_000,
      400,
    );
    const j = parseJson<{ card: number; bubble: string; gag: string }>(text);
    const card = hand[Math.min(2, Math.max(0, Math.round(Number(j.card)) || 0))] ?? hand[0];
    return { card, bubble: clip(j.bubble, 70) || "I have a plan. It is a bad plan.", gag: clip(j.gag, 160) || `${card.text} crashes the scene.` };
  } catch (e) {
    console.warn("[bedrock] rival fallback:", (e as Error).message);
    const card = hand[Math.floor(Math.random() * hand.length)];
    return { card, bubble: "I have a plan. It is a bad plan.", gag: `${card.text} crashes straight into the middle of the scene.` };
  }
}

export interface Verdict {
  a: Scores;
  b: Scores;
  roast: string;
  degraded: boolean;
}

const clamp = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
const toScores = (s: Partial<Scores> | undefined): Scores => {
  const concept = clamp(s?.concept, 40), comedy = clamp(s?.comedy, 35), wildcard = clamp(s?.wildcard, 25);
  return { concept, comedy, wildcard, bonus: 0, total: concept + comedy + wildcard };
};

const imageFormat = (type: string): ImageFormat => (type.includes("jpeg") || type.includes("jpg") ? "jpeg" : type.includes("webp") ? "webp" : "png");

export interface CriticEntry {
  image: { type: string; body: Buffer };
  bubble: string;
  whiteCard: string | null;
  sketched: boolean;
}

/** The Comic Critic looks at both rendered panels and scores them on three bars, then roasts both. */
export async function judge(opts: { blackCard: string; twist: string | null; a: CriticEntry; b: CriticEntry }): Promise<Verdict> {
  const { blackCard, twist, a, b } = opts;
  const brief = (e: CriticEntry) => `speech bubble "${e.bubble || "(none)"}", wildcard ${e.whiteCard ? `"${e.whiteCard}"` : "none (freestyle)"}${e.sketched ? ", drawn from a player sketch" : ""}`;
  const task = twist
    ? `Round 2 (final panel). Setup: ${blackCard}. Plot twist this panel had to land: ${twist}. Both panels continue the same canon Panel 1.`
    : `Round 1. Prompt card: ${blackCard}.`;
  try {
    const text = await ask(
      [
        { text: "PANEL A (the human player):" },
        { image: { format: imageFormat(a.image.type), source: { bytes: new Uint8Array(a.image.body) } } },
        { text: "PANEL B (the AI Rival):" },
        { image: { format: imageFormat(b.image.type), source: { bytes: new Uint8Array(b.image.body) } } },
        {
          text: `${task}\nPanel A: ${brief(a)}.\nPanel B: ${brief(b)}.\n\nScore each panel: concept (0-40, how well it nails the prompt${twist ? " and the twist" : ""}), comedy (0-35, the gag and the speech bubble), wildcard (0-25, how cleverly it uses its wildcard or sketch). Then write a punchy roast of exactly two short sentences (40 words maximum in total) that names one specific detail from each panel. Reply with JSON only: {"a":{"concept":n,"comedy":n,"wildcard":n},"b":{"concept":n,"comedy":n,"wildcard":n},"roast":"..."}`,
        },
      ],
      "You are the Comic Critic, a tuxedo-cat comics editor with impeccable taste and a dry, affectionate wit. You judge a PG-13 comic battle fairly: look at what is actually drawn. Keep roasts playful, never cruel, no real people or brands. Reply with one JSON object and nothing else.",
      12_000,
      700,
    );
    const j = parseJson<{ a: Partial<Scores>; b: Partial<Scores>; roast: string }>(text);
    return { a: toScores(j.a), b: toScores(j.b), roast: trimRoast(j.roast) || "Both panels showed up. One of them showed off.", degraded: false };
  } catch (e) {
    console.warn("[bedrock] critic fallback:", (e as Error).message);
    // Keep the reveal alive: a simple, visible-rule score instead of a crash.
    const guess = (x: CriticEntry): Scores =>
      toScores({ concept: 26 + Math.floor(Math.random() * 9), comedy: 20 + Math.min(10, Math.floor(x.bubble.length / 7)), wildcard: (x.whiteCard ? 15 : 11) + (x.sketched ? 6 : 0) });
    return { a: guess(a), b: guess(b), roast: "My reading glasses fogged up, so I judged on pure vibes. The vibes were loud on both sides.", degraded: true };
  }
}
