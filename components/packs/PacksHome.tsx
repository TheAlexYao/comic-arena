"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { music, sfx } from "@/lib/client/audio";
import { THEME_MAX, type PackSort, type PackSummary } from "@/lib/packs";
import { NAME_MAX } from "@/lib/rooms";
import SiteNav from "../SiteNav";
import SoundControls from "../SoundControls";
import "./packs.css";

const SPARKS = ["Cloud Conference", "Roommate Drama", "Space Pirates", "Wedding Disasters", "Medieval IT Help Desk", "Dentist Waiting Room"];
/** The comic name this device used last in 1V1 or Party Mode, if any. */
const savedName = () => {
  try {
    return localStorage.getItem("ca:name") ?? "";
  } catch {
    return "";
  }
};

const SORTS: { id: PackSort; label: string }[] = [
  { id: "featured", label: "FEATURED" },
  { id: "popular", label: "POPULAR" },
  { id: "new", label: "NEW" },
];

/** /packs: the Deck Forge hero (one-line theme -> a 16-card pack) and the Community Packs grid. */
export default function PacksHome({ initial }: { initial: PackSummary[] }) {
  const router = useRouter();
  const [theme, setTheme] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<PackSort>("featured");
  const [packs, setPacks] = useState(initial);
  const first = useRef(true);

  useEffect(() => {
    music.use("sketch");
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    let stop = false;
    fetch(`/api/packs?sort=${sort}`)
      .then((r) => r.json())
      .then((j: { packs?: PackSummary[] }) => !stop && j.packs && setPacks(j.packs))
      .catch(() => {});
    return () => {
      stop = true;
    };
  }, [sort]);

  const forge = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    if (theme.trim().length < 3) return setError("Give the forge a theme of at least 3 characters.");
    setBusy(true);
    setError(null);
    sfx("select");
    sfx("whoosh");
    try {
      const res = await fetch("/api/packs/forge", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ theme, creatorName: name || savedName() }) });
      const json = (await res.json().catch(() => ({}))) as { slug?: string; error?: string };
      // The forge streams back as 200 and reports a late failure as `{ error }`, so check both.
      if (!res.ok || json.error || !json.slug) throw new Error(json.error || "The forge sputtered. Hit FORGE again.");
      sfx("knockout");
      router.push(`/packs/${json.slug}?forged=1`);
    } catch (err) {
      sfx("flip");
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="packs">
      <header className="pkbar">
        <Link className="home" href="/" aria-label="Back to title screen" onClick={() => sfx("select")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/brand/logo-comic-arena.png" alt="Comic Arena" />
        </Link>
        <SiteNav current="packs" />
      </header>

      <section className={`forge${busy ? " busy" : ""}`} aria-label="Deck Forge">
        <div className="forgehead">
          <span className="issue">SPECIAL ISSUE · DECK FORGE</span>
          <h1 className="inked">FORGE A PACK</h1>
          <p className="lede">One line in. A playable 16-card expansion pack out: 4 Black Cards and 12 White Cards, ready for Quick Play, 1V1 or Party Mode.</p>
        </div>
        <form className="forgeform" onSubmit={forge}>
          <label className="themebox">
            <span>YOUR THEME</span>
            <input value={theme} maxLength={THEME_MAX} onChange={(e) => setTheme(e.target.value)} placeholder="Haunted Office Potluck" aria-label="Pack theme" disabled={busy} autoComplete="off" />
          </label>
          <div className="sparks" role="group" aria-label="Theme ideas">
            {SPARKS.map((t) => (
              <button key={t} type="button" className="spark" disabled={busy} onClick={() => { sfx("pick"); setTheme(t); }}>{t}</button>
            ))}
          </div>
          <div className="forgerow">
            <label className="byline">
              <span>FORGED BY</span>
              <input value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value.toUpperCase())} placeholder="ANONYMOUS" aria-label="Your comic name" disabled={busy} />
            </label>
            <button type="submit" className="gold forgebtn" disabled={busy}>{busy ? "FORGING…" : "FORGE PACK"}</button>
          </div>
          {error && <p className="err" role="alert">{error}</p>}
        </form>
        {busy && (
          <div className="anvil" aria-live="polite">
            <i /><i /><i /><i /><i />
            <b>THE COMEDY BRAIN IS HAMMERING OUT 16 CARDS…</b>
          </div>
        )}
      </section>

      <section className="community" aria-label="Community Packs">
        <div className="comhead">
          <h2 className="inked">COMMUNITY PACKS</h2>
          <div className="tabs" role="tablist">
            {SORTS.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={sort === s.id} onClick={() => { sfx("flip"); setSort(s.id); }}>{s.label}</button>
            ))}
          </div>
        </div>
        {packs.length === 0 ? (
          <p className="empty">No packs on the shelf yet. Forge the first one.</p>
        ) : (
          <div className="pkgrid">
            {packs.map((p) => (
              <article key={p.slug} className={`pkcard${p.isFeatured ? " featured" : ""}`}>
                <Link href={`/packs/${p.slug}`} className="pklink" onClick={() => sfx("select")}>
                  {p.isFeatured && <span className="feat">FEATURED</span>}
                  <h3>{p.title}</h3>
                  <p className="theme">{p.theme}</p>
                  <p className="sample">{p.sample.replace("_____", "______")}</p>
                  <p className="by">BY {p.creatorName.toUpperCase()}</p>
                </Link>
                <div className="pkfoot">
                  <span className="stat" title="Upvotes">▲ {p.upvotes}</span>
                  <span className="stat" title="Matches played">▶ {p.playCount}</span>
                  <Link className="gold mini" href={`/play?pack=${p.slug}`} onClick={() => sfx("select")}>PLAY</Link>
                  <Link className="slabbtn mini" href={`/party?pack=${p.slug}`} onClick={() => sfx("select")}>PARTY</Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <SoundControls />
    </main>
  );
}
