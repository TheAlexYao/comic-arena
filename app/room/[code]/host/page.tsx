import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HostStage } from "@/components/rooms/client";
import { ROOM_CODE } from "@/lib/rooms";

export const metadata: Metadata = { title: "Party Mode TV · Comic Arena" };

export default async function HostPage({ params }: PageProps<"/room/[code]/host">) {
  const { code } = await params;
  if (!ROOM_CODE.test(code)) notFound();
  return <HostStage code={code} />;
}
