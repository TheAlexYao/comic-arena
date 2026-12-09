"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** A real, scannable QR code drawn as inline SVG (qrcode, pure JS, nothing leaves the page). */
export default function QrCode({ text, label, className = "qr" }: { text: string; label: string; className?: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1a0e2c", light: "#fffdf5" } })
      .then((s) => live && setSvg(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [text]);
  // The SVG comes from the qrcode library for a URL this page built, never from user or server text.
  return <div className={className} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />;
}
