"use client";

import dynamic from "next/dynamic";

// The match deals random cards, so it renders only in the browser (no server/client mismatch).
const Game = dynamic(() => import("@/components/play/Game"), { ssr: false });

export default function PlayClient() {
  return <Game />;
}
