"use client";
// Live heat view from Sprout's 8x8 thermal sensor: warm blobs, not a picture. Family members only.
// Polls /api/thermal once a second while on screen and draws a smoothed heat-map on a canvas.
import { useEffect, useRef, useState } from "react";

const SIZE = 8, PX = 192; // sensor grid, canvas pixels

// cool room -> deep green-blue, warm body -> orange, hottest -> pale yellow
function colour(t: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [0, [24, 44, 66]], [0.35, [52, 96, 104]], [0.6, [201, 96, 64]], [0.82, [240, 168, 84]], [1, [255, 240, 196]],
  ];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (t - a) / (b - a);
      return [0, 1, 2].map((j) => ca[j] + (cb[j] - ca[j]) * k) as [number, number, number];
    }
  }
  return stops[stops.length - 1][1];
}

function draw(canvas: HTMLCanvasElement, grid: number[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const lo = Math.min(...grid), hi = Math.max(lo + 30, ...grid); // at least a 3 degree span, so a still room stays calm
  const img = ctx.createImageData(PX, PX);
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      // bilinear blend between the four nearest sensor pixels
      const gx = Math.min(SIZE - 1.001, Math.max(0, (x / PX) * SIZE - 0.5)), gy = Math.min(SIZE - 1.001, Math.max(0, (y / PX) * SIZE - 0.5));
      const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
      const v = grid[y0 * SIZE + x0] * (1 - fx) * (1 - fy) + grid[y0 * SIZE + x0 + 1] * fx * (1 - fy) +
        grid[(y0 + 1) * SIZE + x0] * (1 - fx) * fy + grid[(y0 + 1) * SIZE + x0 + 1] * fx * fy;
      const [r, g, b] = colour((v - lo) / (hi - lo));
      const i = (y * PX + x) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export default function ThermalView({ name }: { name: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<{ live: boolean; warmest?: number; room?: number; note?: string }>({ live: false });

  useEffect(() => {
    let stop = false;
    async function tick() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/thermal", { cache: "no-store" });
        const json = await res.json();
        if (stop) return;
        if (!res.ok) return setState({ live: false, note: json.error });
        if (!Array.isArray(json.grid)) return setState({ live: false, note: "Sprout isn't sending right now." });
        if (canvas.current) draw(canvas.current, json.grid);
        const sorted = [...json.grid].sort((a: number, b: number) => a - b);
        setState({ live: true, warmest: sorted[63] / 10, room: sorted[16] / 10 });
      } catch {
        if (!stop) setState({ live: false, note: "Heat view unavailable." });
      }
    }
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => { stop = true; clearTimeout(first); clearInterval(timer); };
  }, []);

  return (
    <section className="garden-panel thermal-view">
      <h2>Warmth by the windowsill <span className={state.live ? "thermal-live on" : "thermal-live"}>{state.live ? "live" : "paused"}</span></h2>
      <canvas ref={canvas} width={PX} height={PX} aria-label={`Live heat view near ${name}'s plant`} />
      <p>
        {state.live
          ? `Warmest spot ${state.warmest?.toFixed(1)}°C, room about ${state.room?.toFixed(1)}°C. A warm glow means someone is near the plant.`
          : state.note ?? "Waiting for Sprout…"}
      </p>
      <p className="thermal-note">Sprout senses warmth in an 8×8 grid: blobs of heat, never a picture. Nothing is recorded.</p>
    </section>
  );
}
