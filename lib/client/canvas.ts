// Small canvas helpers for the PNG downloads on /comic/<id>.

export const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = src;
  });

/** Draw a caption line as wrapped uppercase lines that fit `maxW`, shrinking the type until it fits `maxLines`. */
export function fitCaption(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, maxW: number, maxLines: number, from: number, to: number) {
  const words = text.toUpperCase().split(/\s+/).filter(Boolean);
  let size = from;
  let lines: string[] = [];
  for (; size >= to; size -= 2) {
    g.font = font(size);
    lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (line && g.measureText(next).width > maxW) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines) break;
  }
  return { size: Math.max(size, to), lines };
}

/** Shorten one line with an ellipsis until it fits `maxW` at the current font. */
export function fitWidth(g: CanvasRenderingContext2D, text: string, maxW: number) {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Trigger a browser download of a canvas as a PNG. */
export function savePng(c: HTMLCanvasElement, name: string) {
  const a = document.createElement("a");
  a.download = name;
  a.href = c.toDataURL("image/png");
  a.click();
}
