import "server-only";
import type { ImageRef, RenderedPanel } from "@/lib/server/gemini";
import { putMedia } from "@/lib/server/storage";

// Storing a rendered 4-panel strip. The 2K original (about 3 MB) is what /comic/<id>, the lightbox and the PNG
// download show; a 1024px JPEG preview (about 250 KB) feeds the Critic, the vote grids and the gallery, so a page
// of strips never downloads dozens of megabytes and a 6-strip Party judging request stays far under Gemini's
// inline-image limit. sharp (bundled with Next.js) does the resizing; if it cannot load, the original is used
// everywhere and the game still plays.

type Sharp = typeof import("sharp").default;
let lib: Promise<Sharp | null> | undefined;
const loadSharp = () =>
  (lib ??= import("sharp")
    .then((m) => m.default)
    .catch((e: unknown) => {
      console.warn("[strip] sharp unavailable, serving originals:", (e as Error).message);
      return null;
    }));

/** A JPEG copy that fits inside `px` x `px`, or null when sharp is unavailable or the image will not decode. */
export async function jpegCopy(img: ImageRef, px: number, quality: number): Promise<ImageRef | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const body = await sharp(img.body).rotate().resize({ width: px, height: px, fit: "inside", withoutEnlargement: true }).jpeg({ quality, mozjpeg: true }).toBuffer();
    return { type: "image/jpeg", body };
  } catch (e) {
    console.warn("[strip] resize failed:", (e as Error).message);
    return null;
  }
}

export interface StoredStrip {
  imageUrl: string; // the 2K strip
  thumbUrl: string; // the 1024px preview (the 2K strip when no preview could be made)
  preview: ImageRef; // what the Critic looks at
}

const ext = (type: string) => (type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png");

/**
 * Save one strip under `base` (a MEDIA_KEY path without its extension) and its preview under `base-t`. A PNG
 * original (the fallback model sometimes returns one) is re-encoded as a high-quality JPEG so it stays well under
 * the 6 MB a media response may carry.
 */
export async function storeStrip(base: string, img: RenderedPanel): Promise<StoredStrip> {
  const [full, thumb] = await Promise.all([img.type.includes("png") && img.body.length > 3_000_000 ? jpegCopy(img, 2048, 90) : Promise.resolve(null), jpegCopy(img, 1024, 82)]);
  const original: ImageRef = full ?? { type: img.type, body: img.body };
  const [imageUrl, thumbUrl] = await Promise.all([
    putMedia(`${base}.${ext(original.type)}`, original.body, original.type),
    thumb ? putMedia(`${base}-t.jpg`, thumb.body, thumb.type) : Promise.resolve(null),
  ]);
  return { imageUrl, thumbUrl: thumbUrl ?? imageUrl, preview: thumb ?? original };
}
