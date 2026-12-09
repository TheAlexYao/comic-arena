"use client";

import dynamic from "next/dynamic";

// The live broadcast polls the shared match and keeps the server's clock, so it renders only in the browser.
const Watch = dynamic(() => import("@/components/arena/Watch"), { ssr: false });

export default function WatchClient() {
  return <Watch />;
}
