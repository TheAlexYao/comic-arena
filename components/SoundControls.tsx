"use client";

import { useSyncExternalStore } from "react";
import { music, sfx, sound } from "@/lib/client/audio";

const useAudioState = () =>
  useSyncExternalStore(
    sound.subscribe,
    () => `${music.on ? 1 : 0}${sound.on ? 1 : 0}`,
    () => "01",
  );

/** Bottom-right corner controls: optional Replay, Music and SFX toggles. */
export default function SoundControls({ onReplay, compact }: { onReplay?: () => void; compact?: boolean }) {
  const state = useAudioState();
  const musicOn = state[0] === "1";
  const sfxOn = state[1] === "1";
  if (compact) {
    // One tap mutes or unmutes music and SFX together (phone top bar).
    const on = musicOn || sfxOn;
    return (
      <div className="ctl compact">
        <button type="button" aria-pressed={on} aria-label={on ? "Mute sound" : "Turn sound on"} onClick={() => { music.set(!on); sound.set(!on); if (!on) sfx("select"); }}>
          {on ? "SOUND" : "MUTED"}
        </button>
      </div>
    );
  }
  return (
    <div className="ctl">
      {onReplay && (
        <button type="button" className="replay" onClick={onReplay} onPointerEnter={() => sfx("hover")}>
          Replay
        </button>
      )}
      <button type="button" aria-pressed={musicOn} onClick={() => { music.set(!musicOn); sfx("select"); }} onPointerEnter={() => sfx("hover")}>
        Music {musicOn ? "on" : "off"}
      </button>
      <button type="button" aria-pressed={sfxOn} onClick={() => { sound.set(!sfxOn); sfx("select"); }} onPointerEnter={() => sfx("hover")}>
        SFX {sfxOn ? "on" : "off"}
      </button>
    </div>
  );
}
