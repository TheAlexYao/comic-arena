import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import ComicStrip from "@/components/ComicStrip";
import { fillBlank } from "@/lib/deck";
import { getComic as readComic } from "@/lib/server/comics";

// generateMetadata and the page share one read of the stored comic per request.
const getComic = cache(readComic);

/** Only images this site serves (or a full https URL) can be a share preview; a local data: URL cannot. */
const shareImage = (url: string | undefined) => (url && (url.startsWith("/api/media/") || url.startsWith("https://")) ? url : undefined);

export async function generateMetadata({ params }: PageProps<"/comic/[id]">): Promise<Metadata> {
  const { id } = await params;
  const comic = await getComic(id);
  if (!comic) return { title: "Comic not found · Comic Arena" };
  const fill = (card: string, i: number) => fillBlank(card, comic.canon[i]?.whiteCard ?? "their own drawing");
  const strip4 = comic.format === "strip4";
  const title = strip4 ? `${comic.title ?? comic.canon[0]?.script?.title ?? "A 4-panel comic"} · Comic Arena` : `${fill(comic.blackCard, 0)} · Comic Arena`;
  const description = strip4 ? `A 4-panel Comic Arena comic. ${fill(comic.blackCard, 0)}` : `${fill(comic.blackCard, 0)} ${fill(comic.twistCard, 1)}`;
  // The 1024px JPEG preview (~200KB) when there is one, so Messages, Slack and X fetch it fast; else the 2K comic
  // itself (a 2-panel comic: its first panel). Both are served publicly from /api/media.
  const image = shareImage(comic.canon[0]?.thumbUrl) ?? shareImage(comic.canon[0]?.imageUrl);
  const images = image ? [{ url: image, alt: title }] : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/comic/${id}` },
    openGraph: { type: "article", siteName: "Comic Arena", title, description, url: `/comic/${id}`, ...(images && { images }) },
    twitter: { card: "summary_large_image", title, description, ...(images && { images }) },
  };
}

export default async function ComicPage({ params }: PageProps<"/comic/[id]">) {
  const { id } = await params;
  const comic = await getComic(id);
  if (!comic) notFound();
  return <ComicStrip comic={comic} />;
}
