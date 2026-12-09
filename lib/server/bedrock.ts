import "server-only";
import { BedrockRuntimeClient, ConverseCommand, type ContentBlock, type ImageFormat } from "@aws-sdk/client-bedrock-runtime";
import { fillBlank, type WhiteCard } from "@/lib/deck";
import { cleanNextPrompt, fitLine, NARRATOR_MAX, NEXT_FALLBACK, NEXT_MAX } from "@/lib/narrator";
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

/** The AI Rival picks the White Card from its own hand that fills the blank funniest, then writes a line and a visual gag. */
export async function rivalMove(opts: { card: string; panelOne: string | null; hand: WhiteCard[] }): Promise<RivalMove> {
  const { card, panelOne, hand } = opts;
  const list = hand.map((c, i) => `${i}: "${fillBlank(card, c.text)}"`).join("\n");
  const scene = panelOne
    ? `Panel 1 of the strip showed: "${panelOne}"\nThis is Panel 2, a few seconds later. The narrator line to fill: "${card}"`
    : `The card to fill: "${card}"`;
  try {
    const text = await ask(
      [{ text: `${scene}\n\nEach card in your hand fills the blank like this:\n${list}\n\nReply with JSON only: {"card": <index 0-2>, "bubble": "<deadpan speech bubble, max 60 characters>", "gag": "<one-sentence visual gag for the comic panel, max 140 characters>"}` }],
      "You are AI RIVAL, a deadpan comedy-game opponent in a PG-13 comic battle. Pick the card that makes the funniest, most visual collision with the sentence. Never use real people, real brands, slurs or anything NSFW. Reply with one JSON object and nothing else.",
      9_000,
      400,
    );
    const j = parseJson<{ card: number; bubble: string; gag: string }>(text);
    const pickCard = hand[Math.min(2, Math.max(0, Math.round(Number(j.card)) || 0))] ?? hand[0];
    return { card: pickCard, bubble: clip(j.bubble, 70) || "I have a plan. It is a bad plan.", gag: clip(j.gag, 160) || `${pickCard.text} crashes the scene.` };
  } catch (e) {
    console.warn("[bedrock] rival fallback:", (e as Error).message);
    const pickCard = hand[Math.floor(Math.random() * hand.length)];
    return { card: pickCard, bubble: "I have a plan. It is a bad plan.", gag: `${pickCard.text} crashes straight into the middle of the scene.` };
  }
}

const clamp = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
// The Critic scores visual / comedy / fit; they are stored as concept / comedy / wildcard so older rounds still read.
const toScores = (s: { visual?: unknown; comedy?: unknown; fit?: unknown } | undefined): Scores => {
  const concept = clamp(s?.visual, 40), comedy = clamp(s?.comedy, 35), wildcard = clamp(s?.fit, 25);
  return { concept, comedy, wildcard, bonus: 0, total: concept + comedy + wildcard };
};

const imageFormat = (type: string): ImageFormat => (type.includes("jpeg") || type.includes("jpg") ? "jpeg" : type.includes("webp") ? "webp" : "png");
const imageBlock = (img: { type: string; body: Buffer }): ContentBlock => ({ image: { format: imageFormat(img.type), source: { bytes: new Uint8Array(img.body) } } });

/** One anonymous entry. Nothing in it says who made it. */
export interface CriticEntry {
  image: { type: string; body: Buffer };
  joke: string; // the card sentence with this entry's fill in the blank
  fill: string | null; // the White Card text, or null when the entry's own drawing fills the blank
  bubble: string;
}

export interface Verdict {
  scores: [Scores, Scores]; // in the same order as the entries
  narrators: [string | null, string | null]; // caption box lines, same order; null when the Critic gave none
  nextPrompts: [string, string] | null; // Round 1 only: each panel's own Panel 2 continuation, always holding one `_____`
  roast: string;
  degraded: boolean;
}

const RUBRIC =
  "Score each entry on three bars. visual (0-40): the visual gag, the staging and the comic timing as actually drawn. comedy (0-35): the overall laugh; a crisp physical or visual gag with a short or empty speech bubble is just as strong as a witty caption, so do not favor wordy puns or long sentences over a funny drawing. fit (0-25): how well the drawing, plus its card or freestyle idea, lands the card's blank. Playing a card earns nothing extra over freestyle.";

const NARRATOR_RULE = `For each entry, also write its narrator caption: one line of classic comic-book Narrator Caption Box text, one short sentence of 8 to 14 words (under ${NARRATOR_MAX} characters), in a punchy third-person comic narrator voice that tells the reader, in your own words, what is happening in that panel as actually drawn, so the panel reads clearly even with no speech bubble. Do not repeat the speech bubble or the card sentence word for word.`;

const CONTINUATION_RULE = `For each entry, also write the narrator line that opens Panel 2 of that entry's own strip: one sentence of 10 to 18 words (under ${NEXT_MAX} characters) that starts with a time or place jump such as "FIVE SECONDS LATER," or "MEANWHILE," and continues that panel's own characters and action into a new moment, with exactly one blank written as five underscores (_____) for a player to fill. PG-13. Example: "FIVE SECONDS LATER, the spin instructor hits the emergency brake, revealing _____."`;

/**
 * The Comic Critic judges two anonymous entries blind (ENTRY 1 and ENTRY 2, in whatever order the caller
 * shuffled them), looking at the rendered panels, then roasts both by what is drawn in them. In the same
 * reply it captions each panel and, in Round 1, writes each panel's own Round 2 continuation.
 */
export async function judge(opts: { setup: string; entries: [CriticEntry, CriticEntry]; continuation: boolean }): Promise<Verdict> {
  const { setup, entries, continuation } = opts;
  const brief = (e: CriticEntry, n: number) =>
    `ENTRY ${n}: "${e.joke}". The blank is filled by ${e.fill ? `the card "${e.fill}"` : "the entry's own drawn idea"}. Speech bubble: ${e.bubble ? `"${e.bubble}"` : "none (a silent panel)"}.`;
  const shape = `{"entry1":{"visual":n,"comedy":n,"fit":n},"entry2":{"visual":n,"comedy":n,"fit":n},"narrator1":"...","narrator2":"...",${continuation ? '"nextPrompt1":"... _____ ...","nextPrompt2":"... _____ ...",' : ""}"roast":"..."}`;
  try {
    const text = await ask(
      [
        { text: "ENTRY 1:" },
        imageBlock(entries[0].image),
        { text: "ENTRY 2:" },
        imageBlock(entries[1].image),
        {
          text: `${setup}\n${brief(entries[0], 1)}\n${brief(entries[1], 2)}\n\n${RUBRIC}\nThen write a punchy roast of exactly two short sentences (40 words maximum in total) that names one specific drawn detail from each panel. Refer to each panel by what is drawn in it, never as "entry 1" or "entry 2".\n${NARRATOR_RULE}${continuation ? `\n${CONTINUATION_RULE}` : ""}\nReply with JSON only: ${shape}`,
        },
      ],
      "You are the Comic Critic, a tuxedo-cat comics editor with impeccable taste and a dry, affectionate wit. You judge a PG-13 comic battle blind: you do not know who made either entry, so judge only what is actually drawn and written. Keep roasts and captions playful, never cruel, no real people or brands. Reply with one JSON object and nothing else.",
      15_000,
      1000,
    );
    type Bars = { visual?: unknown; comedy?: unknown; fit?: unknown };
    const j = parseJson<{ entry1?: Bars; entry2?: Bars; narrator1?: unknown; narrator2?: unknown; nextPrompt1?: unknown; nextPrompt2?: unknown; roast?: string }>(text);
    if (!j.entry1 || !j.entry2) throw new Error("critic reply is missing an entry");
    const caption = (s: unknown) => fitLine(s, NARRATOR_MAX) || null;
    return {
      scores: [toScores(j.entry1), toScores(j.entry2)],
      narrators: [caption(j.narrator1), caption(j.narrator2)],
      nextPrompts: continuation ? [cleanNextPrompt(j.nextPrompt1), cleanNextPrompt(j.nextPrompt2)] : null,
      roast: trimRoast(j.roast) || "Both panels showed up. One of them showed off.",
      degraded: false,
    };
  } catch (e) {
    console.warn("[bedrock] critic fallback:", (e as Error).message);
    // Keep the reveal alive with an even-handed score that ignores card, caption length and who drew it.
    const guess = (): Scores => toScores({ visual: 26 + Math.floor(Math.random() * 9), comedy: 21 + Math.floor(Math.random() * 9), fit: 15 + Math.floor(Math.random() * 6) });
    return {
      scores: [guess(), guess()],
      narrators: [null, null],
      nextPrompts: continuation ? [NEXT_FALLBACK, NEXT_FALLBACK] : null,
      roast: "My reading glasses fogged up, so I judged on pure vibes. The vibes were loud on both sides.",
      degraded: true,
    };
  }
}

/**
 * The Critic's one-sentence sign-off for a published strip. It sees only the two canon panels, so it can
 * never mention a cut panel. Falls back to a line built from the canon panels' own words.
 */
export async function lastWord(opts: { stories: [string, string]; images: [{ type: string; body: Buffer } | null, { type: string; body: Buffer } | null]; bubbles: [string, string] }): Promise<{ text: string; degraded: boolean }> {
  const { stories, images, bubbles } = opts;
  const fallback = bubbles[1]
    ? `"${clip(bubbles[1], 60)}" is how you end a strip. Frame it.`
    : "Two panels, one story, and not a single wasted line of ink.";
  if (!images[0] || !images[1]) return { text: fallback, degraded: true };
  try {
    const text = await ask(
      [
        { text: "PANEL 1:" },
        imageBlock(images[0]),
        { text: "PANEL 2:" },
        imageBlock(images[1]),
        {
          text: `This finished two-panel comic strip is being published. Panel 1: "${stories[0]}". Panel 2: "${stories[1]}".\nWrite your last word on the strip: one punchy, funny sentence, like a comics editor's closing wisecrack (25 words maximum), that calls back a specific detail drawn in Panel 1 or Panel 2 and lands on the joke, not a description. Talk only about these two panels; there are no other panels. Reply with JSON only: {"line":"..."}`,
        },
      ],
      "You are the Comic Critic, a tuxedo-cat comics editor with a dry, affectionate wit, signing off on a finished PG-13 comic strip. No real people or brands. Reply with one JSON object and nothing else.",
      10_000,
      200,
    );
    const line = clip(parseJson<{ line?: string }>(text).line, 200);
    if (!line) throw new Error("empty last word");
    return { text: line, degraded: false };
  } catch (e) {
    console.warn("[bedrock] last word fallback:", (e as Error).message);
    return { text: fallback, degraded: true };
  }
}
