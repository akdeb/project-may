"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import type { Today } from "@/lib/day";

type Line = { message: string; source: string; measuredAt: string; fresh: boolean };

export default function PlantHome({ day, demo, name, checkIn }: {
  day: Today | null; demo: boolean; name: string; checkIn: () => void;
}) {
  const r = day?.latest;
  const measuredAt = r?.created_at;
  const fresh = demo || !!day?.readingFresh;
  const [line, setLine] = useState<Line | null>(null);
  const hasReading = !!r && [r.moisture, r.temp_c, r.humidity, r.light].some(v => v != null);
  useEffect(() => {
    if (demo || !hasReading || !measuredAt) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch("/api/plant-update", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const next: Line = await response.json();
        if (controller.signal.aborted) return;
        setLine(next);
        if (next.source === "Claude") return;
      } catch { if (controller.signal.aborted) return; }
      timer = setTimeout(read, 65_000);
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [demo, hasReading, measuredAt, fresh]);
  const observation = line?.measuredAt === measuredAt && line?.fresh === fresh ? line : null;
  const soil = r?.moisture == null ? null : r.moisture < 30 ? "Soil dry" : r.moisture > 75 ? "Soil wet" : "Soil moist";
  const timestamp = r && day && new Intl.DateTimeFormat("en-GB", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit", timeZone:day.device.timezone }).format(new Date(r.created_at));
  const sampleLine = r?.temp_c != null && r.temp_c < 16 ? "It feels a little chilly by my leaves today." : soil === "Soil dry" ? "My soil feels dry. Could you check my pot?" : "My windowsill feels cosy today.";
  const fallback = !day ? "Opening the windowsill…" : !hasReading ? "I’m waiting for a reading from my windowsill." : fresh ? "Here’s the latest from my windowsill." : "These were the last readings from my windowsill.";
  return <section className="plant-home">
    <h1><span className="granny-avatar" aria-hidden="true" style={day?.profile?.photo_url?.startsWith("https://") ? {backgroundImage:`url(${JSON.stringify(day.profile.photo_url)})`} : undefined}>{!day?.profile?.photo_url?.startsWith("https://") && "👵🏻"}</span>{name}’s plant</h1>
    <Image className="plant-portrait" src="/granny-plant.webp" width={900} height={900} priority alt="Sprout, a smiling terracotta pot with bright green leaves"/>
    {hasReading && <div className="plant-readings">
      {soil && <span><i aria-hidden>💧</i>{soil}</span>}
      {r?.temp_c != null && <span><i aria-hidden>🌡️</i>{Number(r.temp_c.toFixed(1))}°C</span>}
      {!soil && r?.humidity != null && <span><i aria-hidden>💧</i>{Math.round(r.humidity)}% humidity</span>}
      {!soil && r?.temp_c == null && r?.humidity == null && r?.light != null && <span>Light {Math.round(r.light)}%</span>}
    </div>}
    <p className="plant-caption" aria-live="polite">{demo ? sampleLine : observation?.message || fallback}</p>
    <small className="plant-credit">{demo ? "Demo readings" : [observation?.source, timestamp && (fresh ? `Read at ${timestamp}` : `Last reading · ${timestamp}`)].filter(Boolean).join(" · ")}</small>
    <button className="plant-check" onClick={checkIn}>Check in with {name}</button>
  </section>;
}
