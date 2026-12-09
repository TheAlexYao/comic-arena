"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { sfx } from "@/lib/client/audio";

export interface SketchPadHandle {
  /** The sketch as an 800x600 PNG data URL on white paper, or null if nothing was drawn. */
  exportPng: () => string | null;
}

type Stroke = { c: string; w: number; p: [number, number][] };

export const COLORS = [
  ["#1a0e2c", "Ink"],
  ["#ff4b3a", "Red"],
  ["#ff3d8b", "Pink"],
  ["#ffc62e", "Sun"],
  ["#37d6f2", "Cyan"],
  ["#2fd17c", "Green"],
] as const;
const SIZES = [
  [5, 7, "Fine"],
  [10, 13, "Medium"],
  [18, 21, "Chunky"],
] as const;

const OUT_W = 800, OUT_H = 600;

/**
 * The ring-bound warm-paper sketchpad. Strokes are stored in a fixed 800x600 space, so the drawing
 * survives resizes and exports at full size. Works with mouse, pen and touch (pointer events).
 */
const SketchPad = forwardRef<SketchPadHandle, { locked: boolean; onStroke?: (n: number) => void; hint?: string }>(function SketchPad({ locked, onStroke, hint = "Sketch the gag. Rough stick figures work great!" }, ref) {
  const cv = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const cur = useRef<Stroke | null>(null);
  const [color, setColor] = useState<string>(COLORS[0][0]);
  const [width, setWidth] = useState<number>(SIZES[1][0]);
  const [count, setCount] = useState(0);

  const paint = useCallback((g: CanvasRenderingContext2D, scale: number) => {
    for (const s of strokes.current) {
      const p = s.p;
      g.lineCap = g.lineJoin = "round";
      g.strokeStyle = s.c;
      g.lineWidth = s.w * scale;
      g.beginPath();
      g.moveTo(p[0][0] * scale, p[0][1] * scale);
      if (p.length === 1) g.lineTo(p[0][0] * scale + 0.01, p[0][1] * scale);
      for (let i = 1; i < p.length - 1; i++) {
        g.quadraticCurveTo(p[i][0] * scale, p[i][1] * scale, ((p[i][0] + p[i + 1][0]) / 2) * scale, ((p[i][1] + p[i + 1][1]) / 2) * scale);
      }
      if (p.length > 1) g.lineTo(p[p.length - 1][0] * scale, p[p.length - 1][1] * scale);
      g.stroke();
    }
  }, []);

  const draw = useCallback(() => {
    const c = cv.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    paint(g, c.width / OUT_W);
  }, [paint]);

  useEffect(() => {
    const c = cv.current!;
    const fit = () => {
      const d = devicePixelRatio || 1;
      c.width = Math.round(c.clientWidth * d);
      c.height = Math.round(c.clientHeight * d);
      draw();
    };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    fit();
    return () => ro.disconnect();
  }, [draw]);

  useImperativeHandle(ref, () => ({
    exportPng: () => {
      if (!strokes.current.length) return null;
      const o = document.createElement("canvas");
      o.width = OUT_W;
      o.height = OUT_H;
      const g = o.getContext("2d")!;
      g.fillStyle = "#fffdf5";
      g.fillRect(0, 0, OUT_W, OUT_H);
      paint(g, 1);
      return o.toDataURL("image/png");
    },
  }));

  const pos = (e: React.PointerEvent): [number, number] => {
    const r = cv.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * OUT_W, ((e.clientY - r.top) / r.height) * OUT_H];
  };
  const start = (e: React.PointerEvent) => {
    if (locked) return;
    e.preventDefault();
    cv.current!.setPointerCapture(e.pointerId);
    cur.current = { c: color, w: width * (OUT_W / Math.max(320, cv.current!.clientWidth)), p: [pos(e)] };
    strokes.current.push(cur.current);
    draw();
  };
  const move = (e: React.PointerEvent) => {
    if (!cur.current) return;
    const events = (e.nativeEvent.getCoalescedEvents?.() ?? []) as PointerEvent[];
    if (events.length) for (const ev of events) cur.current.p.push(pos(ev as unknown as React.PointerEvent));
    else cur.current.p.push(pos(e));
    draw();
  };
  const end = () => {
    if (!cur.current) return;
    cur.current = null;
    const n = strokes.current.length;
    setCount(n);
    onStroke?.(n);
  };

  const undo = () => {
    if (locked || !strokes.current.length) return;
    strokes.current.pop();
    setCount(strokes.current.length);
    draw();
    sfx("flip");
  };
  const clear = () => {
    if (locked || !strokes.current.length) return;
    strokes.current = [];
    setCount(0);
    draw();
    sfx("whoosh");
  };

  return (
    <div className="pad-work">
      <div className="paper">
        <canvas ref={cv} aria-label="Sketch pad: draw your gag" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
        {count === 0 && <span className="hint">{hint}</span>}
        <div className="lockstamp">LOCKED IN!</div>
      </div>
      <div className="tools">
        <div className="swatches" role="group" aria-label="Marker colour">
          {COLORS.map(([c, name]) => (
            <button key={c} type="button" className="sw" style={{ "--c": c } as React.CSSProperties} aria-label={name} aria-pressed={color === c} onClick={() => { setColor(c); sfx("tick"); }} />
          ))}
        </div>
        <div className="sizes" role="group" aria-label="Brush size">
          {SIZES.map(([w, d, name]) => (
            <button key={w} type="button" className="sz" style={{ "--d": `${d}px` } as React.CSSProperties} aria-label={name} aria-pressed={width === w} onClick={() => { setWidth(w); sfx("tick"); }}>
              <i />
            </button>
          ))}
        </div>
        <button type="button" className="tool" onClick={undo} disabled={!count} aria-label="Undo"><span className="tl">UNDO</span><span className="ti" aria-hidden="true">↶</span></button>
        <button type="button" className="tool" onClick={clear} disabled={!count} aria-label="Clear"><span className="tl">CLEAR</span><span className="ti" aria-hidden="true">✕</span></button>
      </div>
    </div>
  );
});

export default SketchPad;
