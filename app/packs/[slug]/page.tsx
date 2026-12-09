import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PackDetail from "@/components/packs/PackDetail";
import { getPack } from "@/lib/server/packs";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/packs/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const pack = await getPack(slug).catch(() => null);
  if (!pack) return { title: "Pack not found · Comic Arena" };
  return { title: `${pack.title} · Comic Arena pack`, description: `A 16-card Comic Arena expansion pack: ${pack.theme}.` };
}

export default async function PackPage({ params, searchParams }: PageProps<"/packs/[slug]">) {
  const { slug } = await params;
  const pack = await getPack(slug).catch(() => null);
  if (!pack) notFound();
  return <PackDetail pack={pack} forged={"forged" in (await searchParams)} />;
}
