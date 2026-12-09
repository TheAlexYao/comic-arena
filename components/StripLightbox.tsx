"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sfx } from "@/lib/client/audio";
import { panelAt, quadrant, speakerLabel } from "@/lib/client/strip";
import type { StripScript } from "@/lib/types";
import "./strip.css";

// Tap-to-Zoom for any 4-panel strip (Showtime, the TV and phone vote, /watch, /comic/<id>): the whole 2K strip as
// large as the screen allows, then step Panel 1 -> 2 -> 3 -> 4 with the buttons, the arrow keys or a tap, each panel
// zoomed to fill the frame with its line in the caption bar.

export interface StripLike {
  imageUrl: string; // the 2K strip
  thumbUrl?: string; // the 1024px preview, shown in grids until the lightbox opens
  script?: StripScript;
  narrator?: string | null;
}

export interface LightboxAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}

interface Props {
  strip: StripLike;
  alt: string;
  badge?: string; // "STRIP B", "WINNER", ...
  action?: LightboxAction; // the phone's VOTE STRIP B
  onClose: () => void;
  opener?: HTMLElement | null; // where focus returns on close (Safari does not focus a clicked button)
}

export function StripLightbox({ strip, alt, badge, action, onClose, opener }: Props) {
  const [panel, setPanel] = useState(-1);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const script = strip.script;

  useEffect(() => {
    const prev = document.body.style.overflow;
    const back = opener ?? (document.activeElement as HTMLElement | null);
    document.body.style.overflow = "hidden";
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        // Keep keyboard focus inside the dialog.
        const items = [...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled)") ?? [])];
        if (!items.length) return;
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : at === items.length - 1 ? 0 : at + 1;
        e.preventDefault();
        items[next].focus();
      } else if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setPanel((p) => (p >= 3 ? -1 : p + 1));
      else if (e.key === "ArrowLeft") setPanel((p) => (p <= -1 ? 3 : p - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      back?.focus?.();
    };
  }, [onClose, opener]);

  const go = (p: number) => {
    sfx("flip");
    setPanel(p);
  };
  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (panel >= 0) return go(panel >= 3 ? -1 : panel + 1);
    const r = e.currentTarget.getBoundingClientRect();
    go(panelAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
  };
  const beat = panel >= 0 ? script?.panels[panel] : undefined;
  const caption = beat
    ? beat.dialogue
      ? { who: `PANEL ${panel + 1} · ${speakerLabel(beat.speaker) || "SPEAKER"}`, text: `“${beat.dialogue}”` }
      : { who: `PANEL ${panel + 1}`, text: "(no words: the drawing is the joke)" }
    : { who: script?.title ?? "THE WHOLE STRIP", text: strip.narrator ?? script?.narrator ?? "Tap a panel to zoom in." };

  return createPortal(
    <div className="lbx" role="dialog" aria-modal="true" aria-label={`Zoomed strip: ${alt}`} onClick={onClose}>
      <div className="lbx-box" ref={box} onClick={(e) => e.stopPropagation()}>
        <div className="lbx-top">
          {badge && <b className="lbx-badge">{badge}</b>}
          <span className="lbx-hint">TAP A PANEL · ← → TO STEP</span>
          <button ref={closeBtn} type="button" className="lbx-x" onClick={onClose} aria-label="Close the zoomed strip">✕</button>
        </div>
        <div className="lbx-view" onClick={tap}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={strip.imageUrl} alt={alt} style={quadrant(panel)} draggable={false} />
        </div>
        <div className="lbx-cap" aria-live="polite">
          <b>{caption.who}</b>
          <span>{caption.text}</span>
        </div>
        <div className="lbx-steps" role="group" aria-label="Choose a panel">
          <button type="button" className={panel === -1 ? "on" : ""} onClick={() => go(-1)}>ALL</button>
          {[0, 1, 2, 3].map((i) => (
            <button key={i} type="button" className={panel === i ? "on" : ""} onClick={() => go(i)} aria-label={`Panel ${i + 1}`}>{i + 1}</button>
          ))}
          <button type="button" className="nx" onClick={() => go(panel >= 3 ? -1 : panel + 1)} aria-label="Next panel">→</button>
        </div>
        {action && (
          <button type="button" className={`gold lbx-act${action.pressed ? " pressed" : ""}`} disabled={action.disabled} aria-pressed={action.pressed} onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * A strip preview that opens the lightbox when tapped. Children are overlays drawn on top of the preview
 * (letters, stamps, tags).
 */
export function StripThumb({ strip, alt, badge, action, className, children, onOpen }: { strip: StripLike; alt: string; badge?: string; action?: LightboxAction; className?: string; children?: React.ReactNode; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button
        type="button"
        className={`sthumb${className ? ` ${className}` : ""}`}
        onClick={(e) => {
          sfx("select");
          onOpen?.();
          setOpener(e.currentTarget);
          setOpen(true);
        }}
        aria-label={`Zoom in: ${alt}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={strip.thumbUrl || strip.imageUrl} alt={alt} loading="lazy" draggable={false} />
        <span className="zoomchip" aria-hidden="true">⤢ ZOOM</span>
        {children}
      </button>
      {open && <StripLightbox strip={strip} alt={alt} badge={badge} action={action} onClose={close} opener={opener} />}
    </>
  );
}
