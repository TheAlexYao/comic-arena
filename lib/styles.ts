// The four Comic Style Cartridges. Shared by the browser (the chips and pills) and the server (the art direction
// sent to Nano Banana 3). A style id from a client is always passed through cleanStyle(), so only these four exist.

export type StyleId = "modern" | "manga" | "noir" | "cartoon";

export interface ComicStyle {
  id: StyleId;
  label: string; // the cartridge name on chips and pills
  short: string; // a compact chip label for phones
  color: string; // the chip's accent
  art: string; // the art direction for the image model
}

export const STYLES: Record<StyleId, ComicStyle> = {
  modern: {
    id: "modern",
    label: "MODERN COMIC",
    short: "MODERN",
    color: "#ffc62e",
    art: "bold modern American comic style, thick confident ink outlines, flat saturated colors with halftone shading, expressive cartoon characters, clear staging that reads at a glance",
  },
  manga: {
    id: "manga",
    label: "SHONEN MANGA",
    short: "MANGA",
    color: "#fffdf5",
    art: "crisp Japanese black-and-white shonen manga ink, dramatic speed lines, screentone shading, expressive manga reaction faces with big sweat drops and shock lines, dynamic angles, clean English lettering, no color except pure black ink, white paper and grey screentone",
  },
  noir: {
    id: "noir",
    label: "1950S PULP NOIR",
    short: "NOIR",
    color: "#e0703a",
    art: "vintage 1950s detective pulp comic, heavy ink shadows and hard rim light, muted amber, crimson and teal palette printed on aged yellowed newsprint with visible halftone dots, rain-soaked cinematic framing, venetian-blind shadows",
  },
  cartoon: {
    id: "cartoon",
    label: "SATURDAY CARTOON",
    short: "CARTOON",
    color: "#37d6f2",
    art: "bouncy 1990s Saturday-morning cel-animated cartoon style, bold squash-and-stretch slapstick poses, bright flat cel shading with crisp outlines, a soft painted background, rubbery exaggerated expressions",
  },
};

export const STYLE_IDS = Object.keys(STYLES) as StyleId[];
export const DEFAULT_STYLE: StyleId = "modern";

/** Any client-supplied style id becomes one of the four cartridges; anything else is MODERN COMIC. */
export function cleanStyle(s: unknown): StyleId {
  return typeof s === "string" && (STYLE_IDS as string[]).includes(s) ? (s as StyleId) : DEFAULT_STYLE;
}
