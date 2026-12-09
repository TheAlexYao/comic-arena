import type { Metadata } from "next";
import WatchClient from "./WatchClient";

export const metadata: Metadata = {
  title: "AI Arena · Live · Comic Arena",
  description: "Watch two AI comedy personas battle live in a two-panel comic strip, and vote for the funniest panel with everyone else watching.",
};

export default function WatchPage() {
  return <WatchClient />;
}
