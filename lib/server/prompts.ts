import "server-only";

// Prompts for Nano Banana 3. One shared art direction keeps every panel in the same comic world.
const STYLE =
  "Art direction: one single comic book panel, 4:3, bold modern American comic style, thick confident ink outlines, flat saturated colors with halftone shading, expressive cartoon characters, clear staging that reads at a glance. PG-13 and absurd. No real people, no real brands or logos, no panel borders around the image, no captions, no signatures, no extra text anywhere except the one speech bubble.";

const bubbleRule = (bubble: string) =>
  bubble
    ? `Include exactly one speech bubble, spoken by the main character, containing exactly this text with correct spelling and punctuation: "${bubble}". Letter it in clean, legible comic lettering.`
    : "Do not include any speech bubbles or lettering.";

export function panelPrompt(opts: {
  round: 1 | 2;
  blackCard: string;
  twist: string | null;
  whiteCard: string | null;
  bubble: string;
  hasSketch: boolean;
  gag?: string;
}): string {
  const { round, blackCard, twist, whiteCard, bubble, hasSketch, gag } = opts;
  const lines: string[] = [];
  if (round === 2) {
    lines.push(
      `This is PANEL 2 of a two-panel comic strip. The first attached image is CANON PANEL 1. Keep the same main characters, outfits, setting and art style so the strip reads as one continuous story, and move the story forward.`,
      `Original setup: ${blackCard}`,
      `PLOT TWIST this panel must land, clearly and visibly: ${twist}`,
    );
  } else {
    lines.push(`Scene from the prompt card: ${blackCard}`);
  }
  if (whiteCard) lines.push(`Wildcard that must appear prominently and drive the joke: ${whiteCard}`);
  if (gag) lines.push(`Visual gag to stage: ${gag}`);
  if (hasSketch) {
    lines.push(
      `The ${round === 2 ? "second" : "attached"} image is the player's rough sketch. Use it as the layout and staging guide: keep where things are, the poses and the gags they drew, but redraw everything as finished comic art. Never copy the scribbly line quality or the paper.`,
    );
  }
  lines.push(bubbleRule(bubble), STYLE);
  return lines.join("\n");
}
