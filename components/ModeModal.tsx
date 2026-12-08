"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/client/audio";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const COPY = {
  "1v1": {
    title: "1V1 DUEL",
    lede: "Same Black Card, two artists, one Critic. Quick Match pairs you up, and if nobody shows in 5 seconds an AI Rival steps in.",
    meta: ["QUICK MATCH", "OR SHARE A ROOM CODE"],
    points: ["Head-to-head sketch sprint, live", "Both panels render side by side", "Winner's panel locks into the canon"],
  },
  party: {
    title: "PARTY MODE",
    lede: "The TV or laptop becomes the stage. Phones become controllers. 3 to 8 friends join with a 4-letter code and vote on the reveals.",
    meta: ["SCAN TO JOIN", "TV HOST + PHONE PADS"],
    points: ["Big-screen reveals with voices", "Draw and vote from your phone", "Crowd votes add an Audience Pop bonus"],
  },
};

/** Preview of the modes landing in the next update, with a one-click jump into Quick Play. */
export default function ModeModal({ mode, onClose, onQuickPlay }: { mode: "1v1" | "party"; onClose: () => void; onQuickPlay: () => void }) {
  const [code] = useState(() => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join(""));
  const [grid] = useState(() => Array.from({ length: 81 }, (_, i) => {
    const x = i % 9, y = Math.floor(i / 9);
    const finder = (x < 3 && y < 3) || (x > 5 && y < 3) || (x < 3 && y > 5);
    return finder ? !(x % 6 === 1 && y % 6 === 1) : Math.random() > 0.5;
  }));
  const go = useRef<HTMLButtonElement>(null);
  const c = COPY[mode];

  useEffect(() => {
    go.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="mode-title" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card">
        <b className="chip">NEXT UPDATE</b>
        <h2 id="mode-title">{c.title}</h2>
        <p className="lede">{c.lede}</p>
        <div className="preview" aria-label="Preview of the room join screen">
          {mode === "party" && (
            <div className="qr" aria-hidden="true">
              {grid.map((on, i) => <i key={i} className={on ? "" : "o"} />)}
              <span>SOON</span>
            </div>
          )}
          <div>
            <div className="code" aria-label={`Example room code ${code}`}>
              {code.split("").map((l, i) => <b key={i}>{l}</b>)}
            </div>
            <div className="meta" style={{ marginTop: 10 }}>
              <strong>{c.meta[0]}</strong>
              {c.meta[1]}
            </div>
          </div>
        </div>
        <ul>{c.points.map((p) => <li key={p}>{p}</li>)}</ul>
        <div className="row">
          <button ref={go} type="button" className="gold" onClick={onQuickPlay} onPointerEnter={() => sfx("hover")}>QUICK PLAY NOW</button>
          <button type="button" className="back" onClick={() => { sfx("select"); onClose(); }}>BACK</button>
        </div>
      </div>
    </div>
  );
}
