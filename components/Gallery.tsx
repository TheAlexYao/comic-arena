import Link from "next/link";
import { fillBlank } from "@/lib/deck";
import type { GalleryComic } from "@/lib/types";
import NarratorBox from "./NarratorBox";
import SiteNav from "./SiteNav";
import { StylePill } from "./StylePicker";
import "./comic.css";
import "./gallery.css";
import "./strip.css";

const MODE = { quick: "QUICK PLAY", "1v1": "1V1", party: "PARTY", arena: "AI ARENA" } as const;

/**
 * The comic-magazine grid of recent published strips: mode badge, style pill, winner and last word, with either the
 * full 4-panel strip (square card with its title and narrator bar) or an older strip's two captioned panels.
 */
export default function Gallery({ comics }: { comics: GalleryComic[] }) {
  return (
    <main className="comic gallery">
      <div className="wrap">
        <header className="top">
          <Link href="/" className="logo" aria-label="Comic Arena title screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
          </Link>
          <h1 className="ribbon">THE COMIC GALLERY</h1>
          <nav className="gnav">
            <Link className="slabbtn" href="/play">QUICK PLAY</Link>
            <Link className="slabbtn" href="/1v1">1V1</Link>
            <Link className="slabbtn" href="/party">PARTY MODE</Link>
            <SiteNav current="gallery" />
          </nav>
        </header>
        {comics.length === 0 ? (
          <p className="empty">No strips printed yet. Play a round and yours will hang here first.</p>
        ) : (
          <div className="ggrid">
            {comics.map((c) => (
              <article key={c.id} className="gcard">
                <Link href={`/comic/${c.id}`} className="glink" aria-label={`Open the strip: ${c.stripTitle ?? fillBlank(c.blackCard, "…")}`}>
                  <div className="gtop">
                    <b className={`mode m-${c.mode}`}>{MODE[c.mode]}</b>
                    {c.format === "strip4" && <b className="mode fmt">4-PANEL</b>}
                    <StylePill styleId={c.styleId} />
                    <span className="winner">{c.winnerLabel}</span>
                  </div>
                  {c.format === "strip4" ? (
                    <figure className="g4">
                      <div className="s4title">{c.stripTitle ?? "A COMIC ARENA STRIP"}</div>
                      <NarratorBox text={c.narrator1} />
                      <div className="pic">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={c.panel1Url} alt={`${c.stripTitle ?? "A 4-panel strip"}: 4-panel comic strip`} loading="lazy" />
                      </div>
                    </figure>
                  ) : (
                  <div className="page">
                    {[
                      [c.panel1Url, c.narrator1],
                      [c.panel2Url, c.narrator2],
                    ].map(([url, narr], i) => (
                      <figure className="pn" key={i}>
                        <NarratorBox text={narr} />
                        <div className="pic">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt={`Panel ${i + 1}`} loading="lazy" />
                          <b className="n">{i + 1}</b>
                        </div>
                      </figure>
                    ))}
                  </div>
                  )}
                  <p className="lastword"><b>THE CRITIC:</b> “{c.roast}”</p>
                  <span className="cta">PLAY THE STRIP →</span>
                </Link>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
