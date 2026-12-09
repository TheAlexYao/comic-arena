import type { Metadata, Viewport } from "next";
import { Fredoka, JetBrains_Mono, Lilita_One } from "next/font/google";
import "./globals.css";

const display = Lilita_One({ variable: "--font-display", weight: "400", subsets: ["latin"] });
const sans = Fredoka({ variable: "--font-sans", weight: ["500", "600", "700"], subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", weight: ["500", "700"], subsets: ["latin"] });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://comic-arena.amplify.app";
const TAGLINE = "Draw the punchline. AI draws the 4-panel comic.";
const COVER = { url: "/og-cover.png", width: 1200, height: 630, alt: "Comic Arena: draw the punchline, AI draws the 4-panel comic" };

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Comic Arena",
  description: "Draw a gag, pick a wildcard, and battle an AI Rival in a full 4-panel comic showdown. Every comic is rendered live and judged by the Comic Critic.",
  openGraph: {
    type: "website",
    siteName: "Comic Arena",
    title: "Comic Arena",
    description: `${TAGLINE} A live comic showdown judged by the Comic Critic.`,
    images: [COVER],
  },
  twitter: { card: "summary_large_image", title: "Comic Arena", description: `${TAGLINE} A live comic showdown judged by the Comic Critic.`, images: [COVER] },
};

export const viewport: Viewport = { themeColor: "#1a0e2c", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
