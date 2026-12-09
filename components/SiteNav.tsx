import Link from "next/link";

const LINKS = [
  { href: "/watch", label: "AI ARENA", short: "ARENA", key: "watch" },
  { href: "/packs", label: "PACKS", short: "PACKS", key: "packs" },
  { href: "/gallery", label: "GALLERY", short: "GALLERY", key: "gallery" },
] as const;

/** The compact mono link row (AI ARENA · PACKS · GALLERY) used in every page header. */
export default function SiteNav({ current, className = "" }: { current?: "watch" | "packs" | "gallery"; className?: string }) {
  return (
    <nav className={`sitenav ${className}`} aria-label="More of Comic Arena">
      {LINKS.map((l) => (
        <Link key={l.key} href={l.href} aria-current={current === l.key ? "page" : undefined} aria-label={l.label}>
          <span className="full">{l.label}</span>
          <span className="short" aria-hidden="true">{l.short}</span>
        </Link>
      ))}
    </nav>
  );
}
