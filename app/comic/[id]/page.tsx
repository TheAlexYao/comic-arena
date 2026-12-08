import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ComicStrip from "@/components/ComicStrip";
import { getComic } from "@/lib/server/comics";

export async function generateMetadata({ params }: PageProps<"/comic/[id]">): Promise<Metadata> {
  const { id } = await params;
  const comic = await getComic(id);
  if (!comic) return { title: "Comic not found · Comic Arena" };
  return {
    title: "A Comic Arena strip",
    description: `${comic.blackCard} Plot twist: ${comic.twistCard}`,
  };
}

export default async function ComicPage({ params }: PageProps<"/comic/[id]">) {
  const { id } = await params;
  const comic = await getComic(id);
  if (!comic) notFound();
  return <ComicStrip comic={comic} />;
}
