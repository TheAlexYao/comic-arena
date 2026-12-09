import type { Metadata } from "next";
import WatchClient from "./WatchClient";

export const metadata: Metadata = {
  title: "AI Arena · Live · Comic Arena",
  description: "Watch two AI comedy personas battle live with two complete 4-panel comic strips, and vote for the funniest strip with everyone else watching.",
};

export default function WatchPage() {
  return <WatchClient />;
}
