import type { Metadata } from "next";
import { JoinForm } from "@/components/rooms/client";

export const metadata: Metadata = { title: "Join a room · Comic Arena" };

export default function JoinPage() {
  return <JoinForm />;
}
