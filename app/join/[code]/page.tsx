import type { Metadata } from "next";
import { JoinForm } from "@/components/rooms/client";

export const metadata: Metadata = { title: "Join a room · Comic Arena" };

export default async function JoinCodePage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  return <JoinForm initialCode={code} />;
}
