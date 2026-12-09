import type { Metadata } from "next";
import { ModeLobby } from "@/components/rooms/client";

export const metadata: Metadata = { title: "1V1 Duel · Comic Arena" };

export default function DuelPage() {
  return <ModeLobby kind="1v1" />;
}
