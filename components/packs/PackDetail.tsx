"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORIES, CATEGORY_STYLE } from "@/lib/deck";
import { music, sfx } from "@/lib/client/audio";
import type { Pack } from "@/lib/packs";
import type { StyleId } from "@/lib/styles";
import BlankText from "../BlankText";
import SiteNav from "../SiteNav";
import SoundControls from "../SoundControls";
import StylePicker from "../StylePicker";
import "./packs.css";

/** /packs/<slug>: all 16 cards, a Style Cartridge, and one-tap Quick Play, Party, 1V1, upvote and share. */
export default function PackDetail({ pack, forged }: { pack: Pack; forged: boolean }) {
  const [style, setStyle] = useState<StyleId>("modern");
  const [upvotes, setUpvotes] = useState(pack.upvotes);
  const [voted, setVoted] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    music.use("sketch");
    fetch(`/api/packs/${pack.slug}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { upvoted?: boolean; pack?: Pack }) => {
        if (j.upvoted) setVoted(true);
        if (j.pack) setUpvotes(j.pack.upvotes);
      })
      .catch(() => {});
  }, [pack.slug]);

  const q = (extra = "") => `?pack=${pack.slug}${style !== "modern" ? `&style=${style}` : ""}${extra}`;

  const upvote = async () => {
    if (voted) return;
    sfx("stamp");
    setVoted(true);
    try {
      const res = await fetch(`/api/packs/${pack.slug}/upvote`, { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as { upvotes?: number; error?: string };
      if (typeof json.upvotes === "number") setUpvotes(json.upvotes);
      if (res.status === 409) setNote("You already upvoted this pack.");
      else if (!res.ok) {
        setVoted(false);
        setNote(json.error ?? "The upvote slipped. Try again.");
      }
    } catch {
      setVoted(false);
      setNote("The upvote slipped. Try again.");
    }
  };

  const copy = async () => {
    sfx("select");
    try {
      await navigator.clipboard.writeText(`${location.origin}/packs/${pack.slug}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNote(`${location.origin}/packs/${pack.slug}`);
    }
  };

  return (
    <main className="packs detail">
      <header className="pkbar">
        <Link className="home" href="/" aria-label="Back to title screen" onClick={() => sfx("select")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
        </Link>
        <Link className="back" href="/packs" onClick={() => sfx("select")}>← ALL PACKS</Link>
        <SiteNav current="packs" />
      </header>

      <section className="pkhero">
        {forged && <span className="fresh">FRESH OFF THE FORGE!</span>}
        <span className="issue">EXPANSION PACK · 16 CARDS{pack.isFeatured ? " · FEATURED" : ""}</span>
        <h1 className="inked">{pack.title}</h1>
        <p className="lede">{pack.theme}</p>
        <p className="meta">FORGED BY {pack.creatorName.toUpperCase()} · ▲ {upvotes} UPVOTES · ▶ {pack.playCount} PLAYED</p>
        <StylePicker value={style} onChange={setStyle} className="pkstyle" />
        <div className="launch">
          <Link className="gold big" href={`/play${q()}`} onClick={() => sfx("select")}>QUICK PLAY</Link>
          <Link className="slabbtn dark tall" href={`/party${q()}`} onClick={() => sfx("select")}>HOST PARTY</Link>
          <Link className="slabbtn dark tall" href={`/1v1${q()}`} onClick={() => sfx("select")}>1V1 DUEL</Link>
          <button type="button" className={`slabbtn dark tall upvote${voted ? " on" : ""}`} onClick={upvote} aria-pressed={voted}>{voted ? `UPVOTED ▲ ${upvotes}` : `UPVOTE ▲ ${upvotes}`}</button>
          <button type="button" className="slabbtn dark tall" onClick={copy}>{copied ? "LINK COPIED!" : "COPY LINK"}</button>
        </div>
        {note && <p className="err" role="status">{note}</p>}
      </section>

      <section className="pkcards" aria-label="The cards in this pack">
        <h2 className="inked">4 BLACK CARDS</h2>
        <div className="blacks">
          {pack.blackCards.map((c, i) => (
            <div key={c.id} className="bk" style={{ "--r": `${i % 2 ? 1.2 : -1.2}deg` } as React.CSSProperties}>
              <span className="k">ROUND 1 · NO. {String(i + 1).padStart(2, "0")}</span>
              <p><BlankText text={c.text} /></p>
            </div>
          ))}
        </div>
        <h2 className="inked">12 WHITE CARDS</h2>
        <div className="whites">
          {CATEGORIES.map((cat) => (
            <div key={cat} className="wcol">
              <span className="cat" style={{ "--band": CATEGORY_STYLE[cat].color } as React.CSSProperties}>{CATEGORY_STYLE[cat].label}</span>
              {pack.whiteCards.filter((w) => w.category === cat).map((w) => (
                <div key={w.id} className="wh" style={{ "--band": CATEGORY_STYLE[cat].color } as React.CSSProperties}>{w.text}</div>
              ))}
            </div>
          ))}
        </div>
      </section>
      <SoundControls />
    </main>
  );
}
