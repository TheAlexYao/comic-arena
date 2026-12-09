import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ComicStrip from "@/components/ComicStrip";
import { fillBlank } from "@/lib/deck";
import { getComic } from "@/lib/server/comics";

export async function generateMetadata({ params }: PageProps<"/comic/[id]">): Promise<Metadata> {
  const { id } = await params;
  const comic = await getComic(id);
  if (!comic) return { title: "Comic not found · Comic Arena" };
  if (comic.format === "strip4") {
    return {
      title: `${comic.title ?? "A 4-panel strip"} · Comic Arena`,
      description: `A 4-panel Comic Arena strip. ${comic.canon[0]?.narrator ?? ""} ${fillBlank(comic.blackCard, comic.canon[0]?.whiteCard ?? "their own drawing")}`.trim(),
    };
  }
  return {
    title: "A Comic Arena strip",
    description: `${fillBlank(comic.blackCard, comic.canon[0]?.whiteCard ?? "their own drawing")} ${fillBlank(comic.twistCard, comic.canon[1]?.whiteCard ?? "their own drawing")}`,
  };
}

export default async function ComicPage({ params }: PageProps<"/comic/[id]">) {
  const { id } = await params;
  const comic = await getComic(id);
  if (!comic) notFound();
  return <ComicStrip comic={comic} />;
}
