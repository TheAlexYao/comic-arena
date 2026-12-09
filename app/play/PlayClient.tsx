"use client";

import dynamic from "next/dynamic";

// The match deals random cards (and reads ?pack= and ?style=), so it renders only in the browser.
const QuickPlay = dynamic(() => import("@/components/play/QuickPlay"), { ssr: false });

export default function PlayClient() {
  return <QuickPlay />;
}
