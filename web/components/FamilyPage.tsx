"use client";
// The family page: today's message from Sprout, a few glanceable tiles, and the day's timeline.
// Polls /api/today every 10 s so the demo updates live when someone waters the plant.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Today } from "@/lib/day";

const POLL_MS = 10_000;

const EVENT_LABEL: Record<string, (d: Record<string, unknown>) => string> = {
  watered: (d) => `Watered me${d.from != null && d.to != null ? ` (soil ${d.from}% → ${d.to}%)` : ""}`,
  overwatered: () => "Gave me a big drink, maybe too big",
  thirsty: () => "I started getting thirsty",
  visit: () => "Came to say hello",
  chat: () => "We had a chat",
  cold: (d) => `The room got chilly${d.temp_c != null ? ` (${d.temp_c}°C)` : ""}`,
  hot: (d) => `The room got warm${d.temp_c != null ? ` (${d.temp_c}°C)` : ""}`,
  quiet: (d) => `Haven't seen anyone for a while${d.hours != null ? ` (${d.hours} h)` : ""}`,
  family_message: (d) => `Message for you: “${String(d.message ?? "")}”`,
  boot: () => "I woke up (power on)",
};

const EVENT_ICON: Record<string, string> = {
  watered: "💧", overwatered: "🌊", thirsty: "🥀", visit: "👋", chat: "💬",
  cold: "🧣", hot: "☀️", quiet: "🕰️", family_message: "💌", boot: "🌱",
};

function ago(iso: string | null | undefined, now: number) {
  if (!iso) return "never";
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export default function FamilyPage() {
  const [data, setData] = useState<Today | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const [now, setNow] = useState(0); // set on each fetch, so render stays pure

  const [mode, setMode] = useState<"Activity" | "Messages" | "Stats">("Activity");
  const [bounce, setBounce] = useState(0);
  const previousWatering = useRef<string | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/today", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      const today: Today = json;
      const watered = today.events.find(event => event.kind === "watered");
      const last = watered ? String(watered.id) : "";
      if (last && previousWatering.current !== undefined && last !== previousWatering.current) {
        setBounce(count => count + 1);
      }
      previousWatering.current = last;
      setData(today);
      setNow(Date.now());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = setInterval(load, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load]);

  async function askSprout() {
    setWriting(true);
    try {
      const res = await fetch("/api/summary", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWriting(false);
    }
  }

  const { device, latest, events = [], summary, counts } = data ?? {};
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: device?.timezone, hour: "2-digit", minute: "2-digit" });
  const online = device?.last_seen_at && now - new Date(device.last_seen_at).getTime() < 5 * 60_000;
  const messages = events.filter(event => event.kind === "family_message");
  const visibleEvents = mode === "Messages" ? messages : events;
  const thirsty = latest?.moisture != null && latest.moisture < 30;

  return (
    <main className="mx-auto w-full max-w-4xl px-5 pt-6 pb-16 text-[#263e35]">
      <header className="mb-5 flex items-center justify-between border-b border-[#d6d9c8] pb-4">
        <span className="text-3xl font-black tracking-tighter">GoGo Granny<span className="text-[#c96c46]">.</span></span>
        <span className="text-sm font-semibold">{online ? "● Plant online" : device ? `Last seen: ${ago(device.last_seen_at, now)}` : "Family windowsill"}</span>
      </header>
      <section className="may-window">
        <div>
          <p className="mb-2 text-sm font-semibold text-[#e4edce]">{device ? `${device.owner_name}’s windowsill` : "Family windowsill"}</p>
          <h1 className="mb-4 text-5xl font-black tracking-tighter sm:text-7xl">{device?.plant_name ?? "Sprout"}</h1>
          <p className="max-w-lg leading-relaxed">{summary?.message ?? (data ? "Ask Sprout how the day is going." : error ? "Waiting for the plant’s connection." : "Checking on Sprout…")}</p>
          {data && <button className="may-ask" onClick={askSprout} disabled={writing}>{writing ? "Asking…" : summary ? "Refresh update" : "Ask Sprout"}</button>}
          {summary && <small className="mt-2 block">Updated {ago(summary.created_at, now)}</small>}
        </div>
        <div className="may-scene" aria-hidden="true"><div key={bounce} className={bounce ? "may-plant perk" : "may-plant"}>
          <div className={thirsty ? "may-stem droop" : "may-stem"}><i/><i/></div><div className="may-pot"><i/><i/></div>
        </div></div>
      </section>
      {error && <div role="status" className="my-4 rounded-xl bg-[#ffe4d5] p-4">Couldn’t update Sprout. <button className="font-bold underline" onClick={load}>Try again</button></div>}
      <nav aria-label="Family dashboard modes" className="my-6 grid grid-cols-3 gap-2">
        {(["Activity", "Messages", "Stats"] as const).map(name => <button key={name} aria-pressed={mode === name} onClick={() => setMode(name)} className="may-mode" data-mode={name}>{name}{name === "Messages" && messages.length > 0 ? ` (${messages.length})` : ""}</button>)}
      </nav>
      <h2 className="mb-3 text-2xl font-bold tracking-tight">{mode === "Activity" ? "Today on the windowsill" : mode === "Messages" ? "Messages for the family" : "Today’s stats"}</h2>
      {!data ? <p>Readings and updates will appear when the plant connects.</p> : mode === "Stats" && counts ? (
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Tile label="Watered" value={String(counts.watered)} hint="today" />
        <Tile label="Visits" value={String(counts.visits)} hint="today" />
        <Tile label="Presence" value={latest?.presence == null ? "–" : latest.presence ? "Nearby" : "None recorded"} hint="At last reading · motion or proximity" />
        <Tile label="Distance" value={latest?.distance_cm == null ? "–" : `${Math.round(latest.distance_cm)} cm`} hint="Ultrasonic reading" />
        <Tile label="Chats" value={String(counts.chats)} hint="today" />
        <Tile
          label="Room"
          value={latest?.temp_c != null ? `${Math.round(latest.temp_c)}°C` : "–"}
          hint={latest?.humidity != null ? `${Math.round(latest.humidity)}% humid` : ""}
        />
        <Tile
          label="Soil"
          value={latest?.moisture != null ? `${Math.round(latest.moisture)}%` : "–"}
          hint={latest?.moisture != null ? (latest.moisture < 30 ? "thirsty" : latest.moisture > 75 ? "soaked" : "happy") : ""}
        />
      </section>

      ) : visibleEvents.length ? (
        <ol className="grid gap-2">
          {visibleEvents.map(event => <li key={event.id} className="flex items-start gap-3 rounded-2xl border border-[#dadccf] bg-[#fffef8] p-4">
            <span aria-hidden>{EVENT_ICON[event.kind] ?? "•"}</span>
            <span className="min-w-0 flex-1 wrap-break-word">{(EVENT_LABEL[event.kind] ?? (() => event.kind))(event.detail ?? {})}</span>
            <time className="text-sm tabular-nums">{time(event.created_at)}</time>
          </li>)}
        </ol>
      ) : <p>{mode === "Messages" ? "No family messages yet today." : "Nothing on the timeline yet today."}</p>}
      <footer className="mt-8 text-sm text-stone-600">Sprout shares what it notices around the plant. It is not a medical or emergency device.</footer>
    </main>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-stone-100">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="text-2xl font-semibold tabular-nums text-stone-900">{value}</p>
      {hint ? <p className="text-xs text-stone-400">{hint}</p> : null}
    </div>
  );
}
