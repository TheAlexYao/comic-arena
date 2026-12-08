import type { Metadata } from "next";
import PlayClient from "./PlayClient";

export const metadata: Metadata = { title: "Quick Play · Comic Arena" };

export default function PlayPage() {
  return <PlayClient />;
}
