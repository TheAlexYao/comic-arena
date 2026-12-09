import type { Metadata } from "next";
import { ModeLobby } from "@/components/rooms/client";

export const metadata: Metadata = { title: "Party Mode · Comic Arena" };

export default function PartyPage() {
  return <ModeLobby kind="party" />;
}
