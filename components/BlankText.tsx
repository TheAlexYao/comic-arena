import { slotText, splitBlank } from "@/lib/deck";
import "./blank.css";

/**
 * A Black Card or Twist Card sentence with its `_____` slot rendered live:
 * `fill === undefined` shows the glowing empty blank, `null` shows the player's own drawing,
 * and a string slots that White Card into the sentence.
 */
export default function BlankText({ text, fill, drawingLabel = "YOUR OWN DRAWING" }: { text: string; fill?: string | null; drawingLabel?: string }) {
  const { before, after, hasBlank } = splitBlank(text);
  if (!hasBlank) return <>{text}</>;
  return (
    <>
      {before}
      {fill === undefined ? (
        <span className="blank empty" aria-label="blank">
          _____
        </span>
      ) : fill === null ? (
        <mark className="blank drawing">{drawingLabel}</mark>
      ) : (
        <mark className="blank filled" key={fill}>
          {slotText(fill, before, after)}
        </mark>
      )}
      {after}
    </>
  );
}
