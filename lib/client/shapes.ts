// Comic shapes as CSS clip-path polygons: the starburst behind a knockout and the Critic badge.
export const burst = (n: number, inner: number, alt = 50) =>
  "polygon(" +
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i * Math.PI) / n - Math.PI / 2;
    const r = i % 2 ? inner : i % 4 ? alt : 50;
    return `${(50 + r * Math.cos(a)).toFixed(2)}% ${(50 + r * Math.sin(a)).toFixed(2)}%`;
  }).join(",") +
  ")";

export const BADGE = burst(10, 37, 46);
export const BURST = burst(16, 31, 43);

export const reducedMotion = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
