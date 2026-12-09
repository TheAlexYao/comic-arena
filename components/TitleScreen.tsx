"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { music, sfx } from "@/lib/client/audio";
import { reducedMotion } from "@/lib/client/shapes";
import SoundControls from "./SoundControls";
import "./title.css";

const P = (n: string) => `/assets/panels/${n}`;
const LEFT = ["01-raccoon-jetpack.jpg", "04-knight-toaster.jpg", "06-grandma-yarn.jpg", "07-raccoon-leafblower.jpg"].map(P);
const RIGHT = ["05-alien-coffee.jpg", "02-raccoon-magnet.jpg", "03-raccoon-pigeons.jpg", "04-knight-toaster.jpg"].map(P);
const REEL = ["01-raccoon-jetpack.jpg", "04-knight-toaster.jpg", "05-alien-coffee.jpg", "06-grandma-yarn.jpg", "03-raccoon-pigeons.jpg", "07-raccoon-leafblower.jpg"].map(P);
const TILT = [-3, 3, -2, 3, -3, 2];
const SLABS = [
  ["/play", "QUICK PLAY"],
  ["/1v1", "1V1"],
  ["/party", "PARTY MODE"],
] as const;

export default function TitleScreen({ comicHref }: { comicHref: string }) {
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const wipe = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const [frame, setFrame] = useState(1);
  const [leaving, setLeaving] = useState(false);

  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));

  // The boot: six panels flash 110ms apart, white flash, sash slams at 720ms, logo pops at 930ms, slabs by 1.4s.
  const boot = useCallback((withSound: boolean) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const el = stage.current;
    if (!el || reducedMotion()) return;
    el.classList.remove("lit");
    el.removeAttribute("data-run");
    void el.offsetWidth;
    el.setAttribute("data-run", "");
    for (let i = 0; i < 6; i++) later(40 + i * 110, () => setFrame(i + 1));
    later(1400, () => el.classList.add("lit"));
    if (withSound) {
      sfx("reel");
      later(700, () => sfx("whoosh"));
      later(990, () => sfx("slam"));
      later(1010, () => sfx("pow"));
      [0, 1, 2].forEach((i) => later(1090 + i * 50, () => sfx("tick")));
    }
  }, []);

  useEffect(() => {
    music.use("title");
    boot(false);
    ["/play", "/1v1", "/party"].forEach((p) => router.prefetch(p));
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, [boot, router]);

  // Every slab leaves with the same comic-slash wipe: Quick Play to /play, 1V1 to /1v1, Party Mode to /party.
  const go = async (path: string) => {
    if (leaving) return;
    setLeaving(true);
    sfx("select");
    sfx("whoosh");
    music.use("sketch");
    if (!reducedMotion() && wipe.current) {
      await wipe.current.animate([{ transform: "skewX(-18deg) translateX(-125%)" }, { transform: "skewX(-18deg) translateX(0%)" }], {
        duration: 320,
        easing: "cubic-bezier(.7,0,.3,1)",
        fill: "forwards",
      }).finished;
    }
    router.push(path);
  };

  // Real links (crawlable, open-in-new-tab works); a plain click plays the wipe first.
  const follow = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const path = e.currentTarget.getAttribute("href");
    if (!path || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    void go(path);
  };

  const onSlabKey = (e: React.KeyboardEvent<HTMLAnchorElement>) => {
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const list = [...(stage.current?.querySelectorAll<HTMLAnchorElement>(".slab") ?? [])];
    const i = list.indexOf(e.currentTarget);
    list[(i + d + list.length) % list.length]?.focus();
  };

  const column = (srcs: string[]) => (
    <div className="track">
      {[...srcs, ...srcs].map((s, i) => (
        <div className="pn" key={i}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s} alt="" draggable={false} />
        </div>
      ))}
    </div>
  );

  return (
    <main className="title">
      <div className="stage" ref={stage}>
        <div className="world">
          <div className="col l" aria-hidden="true">{column(LEFT)}</div>
          <div className="col r" aria-hidden="true">{column(RIGHT)}</div>
          <div className="shade" />
          <div className="sash">
            <div className="core">
              <h1 className="mark">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" draggable={false} />
              </h1>
              <p className="tagline">Draw the punchline. AI draws the 4-panel comic.</p>
              <nav className="slabs" aria-label="Game modes">
                {SLABS.map(([href, label], i) => (
                  <Link key={href} href={href} className={i === 0 ? "slab primary" : "slab"} style={{ "--i": i } as React.CSSProperties} onClick={follow} onPointerEnter={() => sfx("hover")} onKeyDown={onSlabKey}>
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="more">
                <Link href={comicHref} className="readcomic" onClick={follow} onPointerEnter={() => sfx("hover")}>
                  Read a finished comic <span aria-hidden="true">→</span>
                </Link>
                <nav className="minilinks" aria-label="More of Comic Arena">
                  <Link href="/watch" onClick={follow}>AI ARENA</Link>
                  <i aria-hidden="true">·</i>
                  <Link href="/packs" onClick={follow}>PACKS</Link>
                  <i aria-hidden="true">·</i>
                  <Link href="/gallery" onClick={follow}>GALLERY</Link>
                </nav>
              </div>
            </div>
          </div>
        </div>
        <div className="reel" aria-hidden="true">
          {REEL.map((s, i) => (
            <div className="fr" key={s} style={{ "--i": i, "--r": `${TILT[i]}deg` } as React.CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s} alt="" />
            </div>
          ))}
          <span className="cnt">PANEL 0{frame}/06</span>
        </div>
        <div className="flash" />
      </div>
      <div className="wipe" ref={wipe} />
      <SoundControls onReplay={() => boot(true)} />
    </main>
  );
}
