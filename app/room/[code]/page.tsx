import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlayerRoom } from "@/components/rooms/client";
import { ROOM_CODE } from "@/lib/rooms";

export const metadata: Metadata = { title: "Room · Comic Arena" };

export default async function RoomPage({ params }: PageProps<"/room/[code]">) {
  const { code } = await params;
  if (!ROOM_CODE.test(code)) notFound();
  return <PlayerRoom code={code} />;
}
