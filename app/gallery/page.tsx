import type { Metadata } from "next";
import Gallery from "@/components/Gallery";
import { recentComics } from "@/lib/server/comics";
import type { GalleryComic } from "@/lib/types";

export const metadata: Metadata = {
  title: "Comic Gallery · Comic Arena",
  description: "The newest 4-panel comic strips drawn in Comic Arena: Quick Play, 1V1 duels, Party Mode and the live AI Arena.",
};

// Read fresh from Postgres on every visit, so a strip shows up the moment it is printed.
export const dynamic = "force-dynamic";

export default async function GalleryPage() {
  let comics: GalleryComic[] = [];
  try {
    comics = await recentComics(30);
  } catch (e) {
    console.warn("[gallery] read failed:", (e as Error).message);
  }
  return <Gallery comics={comics} />;
}
