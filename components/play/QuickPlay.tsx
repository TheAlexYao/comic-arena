"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PACK_SLUG, type Pack } from "@/lib/packs";
import { cleanStyle } from "@/lib/styles";
import Game from "./Game";
import "./play.css";

/** Reads ?pack=<slug>&style=<id>, loads the pack's cards, then deals the match from them. */
export default function QuickPlay() {
  const [params] = useState(() => new URLSearchParams(window.location.search));
  const slug = params.get("pack");
  const style = cleanStyle(params.get("style"));
  const wantsPack = Boolean(slug && PACK_SLUG.test(slug));
  const [pack, setPack] = useState<Pack | null | "missing">(null);

  useEffect(() => {
    if (!wantsPack) return;
    let stop = false;
    fetch(`/api/packs/${slug}`)
      .then(async (res) => (res.ok ? ((await res.json()) as { pack: Pack }).pack : "missing"))
      .catch(() => "missing" as const)
      .then((p) => !stop && setPack(p));
    return () => {
      stop = true;
    };
  }, [slug, wantsPack]);

  if (!wantsPack) return <Game pack={null} initialStyle={style} />;
  if (pack === "missing") {
    return (
      <main className="play packgate">
        <div className="phonewait">
          <h1 className="inked">PACK NOT FOUND</h1>
          <p>That expansion pack is not on the shelf. Play the core deck, or pick another pack.</p>
          <div className="row">
            <Link className="gold" href={`/play${style !== "modern" ? `?style=${style}` : ""}`}>CORE DECK</Link>
            <Link className="slabbtn dark" href="/packs">PACKS</Link>
          </div>
        </div>
      </main>
    );
  }
  if (!pack) return <main className="play packgate"><div className="phonewait"><h1 className="inked">SHUFFLING THE PACK…</h1></div></main>;
  return <Game pack={pack} initialStyle={style} />;
}
