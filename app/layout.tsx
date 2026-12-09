import type { Metadata, Viewport } from "next";
import { Fredoka, JetBrains_Mono, Lilita_One } from "next/font/google";
import "./globals.css";

const display = Lilita_One({ variable: "--font-display", weight: "400", subsets: ["latin"] });
const sans = Fredoka({ variable: "--font-sans", weight: ["500", "600", "700"], subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", weight: ["500", "700"], subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Comic Arena",
  description: "Draw a gag, pick a wildcard, and battle an AI Rival in a full 4-panel comic strip showdown. Every strip is rendered live and judged by the Comic Critic.",
  openGraph: { title: "Comic Arena", description: "A two-round comic battle you draw yourself." },
};

export const viewport: Viewport = { themeColor: "#1a0e2c", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
