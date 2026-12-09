"use client";

import { useEffect } from "react";
import { sfx } from "@/lib/client/audio";
import BlankText from "../BlankText";

/** Full-screen card slam: the Round 1 Black Card, or the Round 2 Plot Twist. Click anywhere to skip. */
export default function Slam({ kind, text, onDone }: { kind: "black" | "twist"; text: string; onDone: () => void }) {
  useEffect(() => {
    if (kind === "twist") {
      sfx("sting");
      const t = setTimeout(() => sfx("slam"), 380);
      const d = setTimeout(onDone, 3600);
      return () => { clearTimeout(t); clearTimeout(d); };
    }
    sfx("whoosh");
    // the Black Card hits the desk at the end of its 420ms slam-in
    const t = setTimeout(() => sfx("slam"), 560);
    const d = setTimeout(onDone, 3200);
    return () => { clearTimeout(t); clearTimeout(d); };
  }, [kind, text, onDone]);

  if (kind === "twist") {
    return (
      <div className="slam twist" onClick={onDone} role="dialog" aria-label={`Plot twist: ${text.replace("_____", "blank")}`}>
        <div className="band" />
        <div className="tcard">
          <span className="k">ISSUE #02 · ROUND 2 · FINAL PANEL</span>
          <strong className="head">PLOT TWIST!</strong>
          <span className="rule"><BlankText text={text} /></span>
          <b className="chip">1.5X POINTS</b>
        </div>
        <span className="skip">TAP TO SKIP</span>
      </div>
    );
  }
  return (
    <div className="slam black" onClick={onDone} role="dialog" aria-label={`Round 1 Black Card: ${text.replace("_____", "blank")}`}>
      <div className="rays" />
      <div className="band"><span>ISSUE #01 · ROUND 1</span><b>FILL THE BLANK!</b></div>
      <div className="bcard">
        <span className="k">BLACK CARD</span>
        <p><BlankText text={text} /></p>
        <span className="logo">COMIC ARENA</span>
      </div>
      <span className="skip">TAP TO SKIP</span>
    </div>
  );
}
