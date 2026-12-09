import "./narrator.css";

/**
 * The classic yellow comic Narrator Caption Box: a caption bar across the top of a panel frame, above the
 * artwork, so it never covers faces or speech bubbles. Pass `typed` to type the line out in place; the
 * full line keeps the box's size steady while it types.
 */
export default function NarratorBox({ text, typed, on }: { text: string; typed?: string; on?: boolean }) {
  return (
    <div className={`narr${on ? " on" : ""}${typed !== undefined ? " typing" : ""}`} role="note" aria-label={`Narrator: ${text}`}>
      <span className="full" aria-hidden="true">{text || " "}</span>
      {typed !== undefined && <span className="typed" aria-hidden="true">{typed}</span>}
    </div>
  );
}
