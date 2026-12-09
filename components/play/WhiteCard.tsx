"use client";

import { CATEGORY_STYLE, type WhiteCard as Card } from "@/lib/deck";
import { sfx } from "@/lib/client/audio";

/** Option 3 collectible comic-issue White Wildcard: halftone category band, die-cut sticker, issue number. No points bonus. */
export default function WhiteCard({ card, issue, active, disabled, onToggle }: { card: Card; issue: number; active: boolean; disabled?: boolean; onToggle: () => void }) {
  const style = CATEGORY_STYLE[card.category];
  return (
    <button
      type="button"
      className="wcard"
      aria-pressed={active}
      disabled={disabled}
      style={{ "--band": style.color } as React.CSSProperties}
      onPointerEnter={() => sfx("hover")}
      onClick={() => { sfx("pick"); onToggle(); }}
    >
      <span className="band"><span>{style.label}</span><em className="issue">NO. {String(issue).padStart(2, "0")}</em></span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="sticker" src={style.icon} alt="" draggable={false} />
      <span className="txt">{card.text}</span>
      {active && <span className="picked">IN PLAY</span>}
    </button>
  );
}
