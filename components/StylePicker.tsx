"use client";

import { sfx } from "@/lib/client/audio";
import { STYLE_IDS, STYLES, type StyleId } from "@/lib/styles";

/** The four Style Cartridge chips. Compact enough to sit in a phone's Step 1 without adding a scroll. */
export default function StylePicker({ value, onChange, disabled, className = "" }: { value: StyleId; onChange: (s: StyleId) => void; disabled?: boolean; className?: string }) {
  return (
    <div className={`stylepick ${className}`} role="radiogroup" aria-label="Style Cartridge">
      <span className="k">STYLE</span>
      {STYLE_IDS.map((id) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          disabled={disabled}
          className={`chip s-${id}`}
          style={{ "--chip": STYLES[id].color } as React.CSSProperties}
          title={STYLES[id].label}
          onClick={() => {
            if (value === id) return;
            sfx("flip");
            onChange(id);
          }}
        >
          <span className="full">{STYLES[id].label}</span>
          <span className="short">{STYLES[id].short}</span>
        </button>
      ))}
    </div>
  );
}

/** A small pill naming a non-default Style Cartridge (gallery cards, comic pages, room bars). */
export function StylePill({ styleId, always }: { styleId: StyleId; always?: boolean }) {
  if (styleId === "modern" && !always) return null;
  return (
    <span className={`stylepill s-${styleId}`} style={{ "--chip": STYLES[styleId].color } as React.CSSProperties}>
      {STYLES[styleId].label}
    </span>
  );
}
