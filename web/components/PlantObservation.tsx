"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import type { Today } from "@/lib/day";

type Line = { message: string; source: string; measuredAt: string; fresh: boolean };

export default function PlantObservation({day, demo}: {day:Today|null; demo:boolean}) {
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
  return <div className="garden-observation">
    <Image src="/granny-plant.webp" width={48} height={48} alt="" />
    <div><p aria-live="polite">{demo ? sampleLine : observation?.message || fallback}</p>
      <small>{demo ? "Demo reading" : [observation?.source, timestamp].filter(Boolean).join(" · ")}</small>
    </div>
  </div>;
}
